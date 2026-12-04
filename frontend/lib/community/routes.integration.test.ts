// The real Next route files (app/api/leaderboard, scenario-outcomes, leaderboard/opt-in,
// study/consent) with ONLY the Supabase server client swapped for one backed by PGlite
// running the real migrations. Checks sign-in gating, status codes and payload shapes
// as a signed-in browser would see them. Written by Claude (2026-12-05).
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { createTestDb, USER_A as A } from '@/test/pglite'

let t: Awaited<ReturnType<typeof createTestDb>>
let currentUser: string | null = null

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null } }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const names = Object.keys(args)
      try {
        const rows = await t.as(currentUser as typeof A, () => t.rows(`select * from public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`, names.map(n => args[n])))
        return { data: rows.length === 1 && fn in (rows[0] as object) ? (rows[0] as Record<string, unknown>)[fn] : rows, error: null }
      } catch (e) { return { data: null, error: { message: String(e) } } }
    },
    from: (table: string) => ({
      select: (cols: string) => ({
        maybeSingle: async () => {
          const rows = await t.as(currentUser as typeof A, () => t.rows(`select ${cols} from public.${table} limit 1`))
          return { data: rows[0] ?? null, error: null }
        },
      }),
    }),
  }),
}))

const { GET: leaderboardGET } = await import('@/app/api/leaderboard/route')
const { GET: outcomesGET } = await import('@/app/api/scenario-outcomes/route')
const { POST: optInPOST } = await import('@/app/api/leaderboard/opt-in/route')
const consent = await import('@/app/api/study/consent/route')

const req = (path: string, body?: unknown) => new Request(`http://localhost${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) })

beforeAll(async () => {
  t = await createTestDb()
  await t.rows(`insert into public.sessions (user_id, scenario_id, engine_version, status, ended_at, result) values ($1, 'COV-20', 'v2.4', 'completed', now(), $2::jsonb)`,
    [A, JSON.stringify({ version: 1, scenarioId: 'COV-20', reachedClose: true, financial: { returnPct: 1.2 }, vsBuyAndHoldPts: 3.8, behaviour: { disciplineScore: 90 } })])
})

describe('API routes as a browser sees them', () => {
  it('signed out: every route answers 401', async () => {
    currentUser = null
    for (const res of [await leaderboardGET(req('/api/leaderboard')), await outcomesGET(req('/api/scenario-outcomes?scenario=COV-20')),
      await optInPOST(req('/api/leaderboard/opt-in', { show: true })), await consent.GET(), await consent.POST(req('/api/study/consent', { action: 'withdraw', deleteData: false }))]) {
      expect(res.status).toBe(401)
    }
  })

  it('signed in: opt in, see myself ranked, see the aggregate held back below 5 sessions', async () => {
    currentUser = A
    expect((await optInPOST(req('/api/leaderboard/opt-in', { show: true, displayName: 'Ana' }))).status).toBe(200)
    const lb = await (await leaderboardGET(req('/api/leaderboard?scenario=COV-20'))).json()
    expect(lb).toMatchObject({ success: true, data: [{ rank: 1, displayName: 'Ana', isMe: true, sessions: 1, bestVsHoldPts: 3.8 }] })
    const out = await (await outcomesGET(req('/api/scenario-outcomes?scenario=COV-20'))).json()
    expect(out).toMatchObject({ success: true, data: { n: 1, p50: null } })
  })

  it('signed in: bad input is a 400, never a 500', async () => {
    currentUser = A
    expect((await leaderboardGET(req('/api/leaderboard?scenario=NOPE'))).status).toBe(400)
    expect((await optInPOST(req('/api/leaderboard/opt-in', 'not json'))).status).toBe(400)
    expect((await consent.POST(req('/api/study/consent', { action: 'consent', version: 'old', confirmations: [true, true, true, true] }))).status).toBe(400)
  })

  it('signed in: consent round trip through the route', async () => {
    currentUser = A
    const { CONSENT_VERSION } = await import('@/lib/study/consent')
    expect((await consent.POST(req('/api/study/consent', { action: 'consent', version: CONSENT_VERSION, confirmations: [true, true, true, true] }))).status).toBe(200)
    expect(await (await consent.GET()).json()).toMatchObject({ success: true, data: { version: CONSENT_VERSION, current: CONSENT_VERSION } })
    const w = await (await consent.POST(req('/api/study/consent', { action: 'withdraw', deleteData: true }))).json()
    expect(w).toEqual({ success: true, data: { deletedSessions: 1 } })
  })
})
