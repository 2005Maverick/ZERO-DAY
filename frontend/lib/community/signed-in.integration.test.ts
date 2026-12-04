// Signed-in server path, end to end without Supabase's HTTP layer: the real route
// handlers (lib/community/leaderboard.ts, lib/study/consent.ts) call the real SQL
// functions from supabase/migrations through an rpc adapter over PGlite, acting as
// real users (auth.uid() set like Supabase does). Covers what can't be checked on the
// deployed site without the owner's sign-in. Written by Claude (2026-12-05).
import { describe, it, expect, beforeAll } from 'vitest'
import { createTestDb, USER_A as A, USER_B as B } from '@/test/pglite'
import { getLeaderboard, getOutcomes, setOptIn, percentileBand, type Rpc, type LeaderboardRow, type Outcomes } from './leaderboard'
import { consentBody, CONSENT_VERSION } from '@/lib/study/consent'
import { scorecard } from '@/lib/scoring/scorecard'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { withJournal, emptyJournal } from '@/lib/session/journal'
import { reducer, initialState, type Action } from '@/lib/engine/live-reducer'
import type { LiveSessionState } from '@/types/live'

let t: Awaited<ReturnType<typeof createTestDb>>
const MORE = ['c', 'd', 'e', 'f'].map(x => `00000000-0000-4000-8000-00000000000${x}`)
type Who = typeof A | typeof B

/** supabase.rpc(name, args) over PGlite, as user `who`. */
const rpcAs = (who: Who): Rpc => async (fn, args) => {
  const names = Object.keys(args)
  const sql = `select * from public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`
  try {
    const rows = await t.as(who, () => t.rows(sql, names.map(n => args[n])))
    // Scalar-returning functions come back as one row with one column named after the function.
    return { data: rows.length === 1 && fn in (rows[0] as object) ? (rows[0] as Record<string, unknown>)[fn] : rows, error: null }
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }
  }
}

/** A real scored session: played through the engine, scored like /api/sessions/end. */
function realResult(buyQty: number): unknown {
  const jr = withJournal(reducer)
  let j = emptyJournal<LiveSessionState, Action>(initialState('COV-20'))
  j = jr(j, { type: 'START' })
  for (let i = 0; i < 10; i++) j = jr(j, { type: 'TICK' })
  if (buyQty) j = jr(j, { type: 'PLACE_ORDER', order: { symbol: 'SUNPHARMA', side: 'BUY', type: 'MARKET', validity: 'DAY', quantity: buyQty } as never })
  return scorecard(j.entries, SCENARIOS['COV-20'].dataset)
}

async function storeSession(user: string, result: unknown) {
  await t.rows(`insert into public.sessions (user_id, scenario_id, engine_version, status, ended_at, result) values ($1, 'COV-20', 'v2.4', 'completed', now(), $2::jsonb)`, [user, JSON.stringify(result)])
}

beforeAll(async () => {
  t = await createTestDb()
  for (const u of MORE) await t.rows(`insert into auth.users (id) values ('${u}')`)
  // Six players' real full-day COV-20 sessions with different trades.
  const users = [A, B, ...MORE]
  for (const [i, u] of users.entries()) await storeSession(u, realResult(i * 20))
})

describe('signed-in leaderboard and how-others-did (real handlers + real SQL)', () => {
  it('a new user sees an empty board until someone opts in, then only opted-in players', async () => {
    const before = await getLeaderboard(rpcAs(A), new URLSearchParams('scenario=COV-20'))
    expect(before).toEqual({ status: 200, body: { success: true, data: [] } })

    expect((await setOptIn(rpcAs(A), { show: true, displayName: 'Ana' })).status).toBe(200)
    expect((await setOptIn(rpcAs(B), { show: true })).status).toBe(200)

    const r = await getLeaderboard(rpcAs(A), new URLSearchParams('scenario=COV-20'))
    const rows = (r.body as { data: LeaderboardRow[] }).data
    expect(rows).toHaveLength(2)
    expect(rows.filter(x => x.isMe).map(x => x.displayName)).toEqual(['Ana'])
    expect(rows.map(x => x.rank)).toEqual([...rows.map(x => x.rank)].sort((a, b) => a - b))
    for (const x of rows) expect(Number.isFinite(x.bestVsHoldPts)).toBe(true)
  })

  it('how-others-did returns percentiles over all six real sessions, and a band for my return', async () => {
    const r = await getOutcomes(rpcAs(A), new URLSearchParams('scenario=COV-20'))
    const o = (r.body as { data: Outcomes }).data
    expect(o.n).toBe(6)
    expect(o.p10! <= o.p50! && o.p50! <= o.p90!).toBe(true)
    const mine = (realResult(0) as { financial: { returnPct: number } }).financial.returnPct
    expect(percentileBand(mine, o)).toMatch(/top|median|bottom/)
  })

  it('opting out removes me for everyone', async () => {
    await setOptIn(rpcAs(A), { show: false })
    const r = await getLeaderboard(rpcAs(B), new URLSearchParams(''))
    expect((r.body as { data: LeaderboardRow[] }).data.map(x => x.isMe)).toEqual([true])
  })
})

describe('signed-in study consent (route body validation + real SQL)', () => {
  it('consent then withdraw-and-delete removes only my sessions', async () => {
    const body = consentBody.parse({ action: 'consent', version: CONSENT_VERSION, confirmations: [true, true, true, true] })
    expect(body.action).toBe('consent')
    const give = await rpcAs(B)('give_study_consent', { p_version: CONSENT_VERSION })
    expect(give.error).toBeNull()
    const [p] = await t.as(B, () => t.rows('select consent_version from public.profiles')) as { consent_version: string }[]
    expect(p.consent_version).toBe(CONSENT_VERSION)

    const w = await rpcAs(B)('withdraw_from_study', { p_delete_data: true })
    expect(w).toEqual({ data: 1, error: null })
    expect(await t.rows(`select count(*)::int as n from public.sessions where user_id = $1`, [B])).toEqual([{ n: 0 }])
    expect(await t.rows(`select count(*)::int as n from public.sessions`)).toEqual([{ n: 5 }])
  })
})
