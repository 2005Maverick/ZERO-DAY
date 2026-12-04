import { describe, it, expect, beforeAll } from 'vitest'
import { createTestDb, USER_A as A, USER_B as B } from '@/test/pglite'

// Migration 20261204093000_leaderboard.sql: opt-in leaderboard + anonymous outcomes.
let t: Awaited<ReturnType<typeof createTestDb>>
const EXTRA = ['c', 'd', 'e', 'f'].map(x => `00000000-0000-4000-8000-00000000000${x}`)

const result = (scenarioId: string, ret: number, vsHold: number, discipline: number | null, reachedClose = true) =>
  JSON.stringify({ version: 1, scenarioId, reachedClose, financial: { returnPct: ret }, vsBuyAndHoldPts: vsHold, behaviour: { disciplineScore: discipline } })

async function addSession(user: string, scenario: string, ret: number, vsHold: number, discipline: number | null, reachedClose = true) {
  await t.rows(`insert into public.sessions (user_id, scenario_id, engine_version, status, ended_at, result)
    values ($1, $2, 'v2.4', 'completed', now(), $3::jsonb)`, [user, scenario, result(scenario, ret, vsHold, discipline, reachedClose)])
}

beforeAll(async () => {
  t = await createTestDb()
  for (const u of EXTRA) await t.rows(`insert into auth.users (id) values ('${u}')`)
  await addSession(A, 'COV-20', 2.5, 4.0, 90)
  await addSession(A, 'COV-20', -1, 0.5, 60)
  await addSession(B, 'COV-20', 6, 8.5, 40)
  await addSession(B, 'COV-20', 50, 60, 100, false)        // ended early: must not count
  await addSession(EXTRA[0], 'COV-20', 1, 3, 70)
  await addSession(EXTRA[1], 'COV-20', -3, -1, 50)
  await addSession(EXTRA[2], 'GME-21', 10, 2, 80)
})

const board = (who: typeof A | typeof B, scenario: string | null = null) =>
  t.as(who, () => t.rows('select * from public.leaderboard($1, 50)', [scenario])) as Promise<Record<string, unknown>[]>

describe('leaderboard (opt-in only)', () => {
  it('is empty until someone opts in', async () => {
    expect(await board(A)).toEqual([])
  })

  it('shows only opted-in users, ranked by best gap to buy-and-hold, and marks me', async () => {
    await t.as(A, () => t.rows(`select public.set_leaderboard_opt_in(true, 'Ana')`))
    await t.as(B, () => t.rows(`select public.set_leaderboard_opt_in(true, null)`))
    const rows = await board(A, 'COV-20')
    expect(rows.map(r => [Number(r.rank), r.display_name, r.is_me])).toEqual([[1, expect.stringMatching(/^Trader [0-9a-f]{4}$/), false], [2, 'Ana', true]])
    const ana = rows.find(r => r.display_name === 'Ana')!
    expect(Number(ana.best_vs_hold_pts)).toBe(4)
    expect(Number(ana.sessions)).toBe(2)
    expect(Number(ana.avg_discipline)).toBe(75)
    const b = rows.find(r => !r.is_me)!
    expect(Number(b.best_vs_hold_pts)).toBe(8.5)             // the 60-pt early-ended session is ignored
  })

  it('opting out removes you; names are validated; anonymous callers are refused', async () => {
    await t.as(B, () => t.rows(`select public.set_leaderboard_opt_in(false, null)`))
    expect((await board(A, 'COV-20')).map(r => r.display_name)).toEqual(['Ana'])
    await expect(t.as(A, () => t.rows(`select public.set_leaderboard_opt_in(true, $1)`, ['x'.repeat(41)]))).rejects.toThrow(/too long/)
    await expect(t.as('anon', () => t.rows('select * from public.leaderboard(null, 10)'))).rejects.toThrow(/permission denied/)
    await expect(t.as('anon', () => t.rows(`select public.set_leaderboard_opt_in(true, 'x')`))).rejects.toThrow(/permission denied/)
  })

  it('the helper view is not readable directly', async () => {
    await expect(t.as(A, () => t.rows('select * from public.scored_sessions_v'))).rejects.toThrow(/permission denied/)
  })
})

describe('scenario_outcomes (anonymous, k ≥ 5)', () => {
  const outcomes = (s: string) => t.as(A, () => t.rows('select * from public.scenario_outcomes($1)', [s])).then(r => r[0] as Record<string, unknown>)

  it('returns only the count below 5 full-day sessions', async () => {
    const o = await outcomes('GME-21')
    expect(Number(o.n)).toBe(1)
    expect(o.p50).toBeNull()
  })

  it('returns percentiles over everyone once there are 5', async () => {
    const o = await outcomes('COV-20')                       // A×2, B×1 (one early), C, D = 5 full-day
    expect(Number(o.n)).toBe(5)
    expect(Number(o.p50)).toBe(1)                             // returns: -3, -1, 1, 2.5, 6
    expect(Number(o.beat_hold_pct)).toBe(80)
    expect(Number(o.avg_discipline)).toBe(62)                 // (90+60+40+70+50)/5
  })
})
