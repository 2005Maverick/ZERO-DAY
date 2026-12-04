import { describe, it, expect, beforeAll, vi } from 'vitest'
import { buy, drive, findMoment, px, qtyFor, sell } from '@/lib/monitor/test-helpers'
import { createMemoryLimiter } from '../memory-limiter'
import { createTestDb, USER_A, USER_B } from '@/test/pglite'
import { handleDebateRequest, handleDemoDebateRequest, recordDebate, toDebateRow, type DebateRequestDeps, type RunDebateFn, type InsertClient } from './debate-request'
import { templateVerdict, type DebateRun } from './debate'

// ADR-017: POST /api/debate (signed-in and demo) and the debate_runs table.
// Written by Claude (2026-12-04).

const m = findMoment('a held stock', (s, min) => min > 60 && min < 120 && px(s, min) > 0)
const q = qtyFor(m.symbol, m.minute, 20_000)
const holding = drive([m.minute, buy(m.symbol, q), 10, { type: 'PAUSE' }])
const closed = drive([m.minute, buy(m.symbol, q), 5, sell(m.symbol, q), 5, { type: 'PAUSE' }])
const SID = '33333333-3333-4333-8333-333333333333'

const fakeRun = (calls: { n: number; minute?: number }, id = '44444444-4444-4444-8444-444444444444'): RunDebateFn => async (input, ctx) => {
  calls.n++
  calls.minute = ctx.session.simMinute
  const run: DebateRun = {
    debateId: id, symbol: input.setup.symbol, simMinute: input.setup.simMinute, rounds: input.rounds,
    path: 'full', transcript: [{ round: 1, side: 'bull', kind: 'opening', text: 'x', source: 'agent' }], verdict: templateVerdict(), verdictSource: 'agent',
    runs: [{ runId: 'r', agent: 'bull', status: 'ok', output: null, steps: [], usage: { promptTokens: 100, completionTokens: 20, latencyMs: 5 } }],
    notes: [], timings: { totalMs: 9 },
  }
  return run
}

function deps(entries = holding.entries, over: Partial<DebateRequestDeps> = {}) {
  const calls = { n: 0 } as { n: number; minute?: number }
  const records: unknown[] = []
  const d: DebateRequestDeps = {
    userId: async () => USER_A,
    loadSession: async id => (id === SID ? { scenarioId: 'COV-20' } : null),
    loadActions: async (_id, upto) => JSON.parse(JSON.stringify(entries.filter(e => e.seq <= upto))),
    run: fakeRun(calls),
    record: async i => { records.push(i); return { ok: true } },
    ...over,
  }
  return { d, calls, records }
}
const post = (b: unknown) => new Request('http://x/api/debate', { method: 'POST', body: JSON.stringify(b) })
const body = (entries = holding.entries, over: Record<string, unknown> = {}) => ({ sessionId: SID, actionSeq: entries.at(-1)!.seq, symbol: m.symbol, rounds: 2, ...over })

describe('handleDebateRequest (signed in)', () => {
  it('debates an open position at the minute of the last action, and stores the trace', async () => {
    const { d, calls, records } = deps()
    const res = await handleDebateRequest(post(body()), d)
    expect(res.status).toBe(200)
    const out = await res.json()
    expect(out).toMatchObject({ path: 'full', symbol: m.symbol, saved: true, usage: { promptTokens: 100, completionTokens: 20 } })
    expect(calls.minute).toBe(holding.entries.at(-1)!.simMinute)
    expect(records).toHaveLength(1)
  })

  it('no open position → 400 with a clear message, no tokens', async () => {
    const { d, calls } = deps(closed.entries)
    const res = await handleDebateRequest(post(body(closed.entries)), d)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/no open position/)
    expect(calls.n).toBe(0)
  })

  it('quota exceeded → 429 before any agent runs', async () => {
    const { d, calls } = deps(undefined, { quota: async () => 'exceeded' })
    expect((await handleDebateRequest(post(body()), d)).status).toBe(429)
    expect(calls.n).toBe(0)
  })

  it('401 signed out; 404 not yours; 409 not synced; 400 bad body; a failed trace write still answers (saved: false)', async () => {
    expect((await handleDebateRequest(post(body()), deps(undefined, { userId: async () => null }).d)).status).toBe(401)
    expect((await handleDebateRequest(post(body(undefined, { sessionId: '55555555-5555-4555-8555-555555555555' })), deps().d)).status).toBe(404)
    expect((await handleDebateRequest(post(body(undefined, { actionSeq: 999 })), deps().d)).status).toBe(409)
    for (const bad of [{}, body(undefined, { rounds: 5 }), body(undefined, { symbol: '' }), body(undefined, { sessionId: 'x' })]) {
      expect((await handleDebateRequest(post(bad), deps().d)).status).toBe(400)
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failing = deps(undefined, { record: async () => ({ ok: false, error: 'db down' }) })
    expect((await (await handleDebateRequest(post(body()), failing.d)).json()).saved).toBe(false)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('handleDemoDebateRequest', () => {
  const demoBody = (over: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({ demo: true, scenarioId: 'COV-20', journal: holding.entries, symbol: m.symbol, rounds: 2, ...over }))

  it('runs from the request journal; nothing saved; per-client limit', async () => {
    const calls = { n: 0 }
    const limiter = createMemoryLimiter({ max: 1, windowMs: 60_000 })
    const res = await handleDemoDebateRequest(demoBody(), { run: fakeRun(calls), limiter, clientKey: 'a' })
    expect(await res.json()).toMatchObject({ saved: false, demo: true })
    expect((await handleDemoDebateRequest(demoBody(), { run: fakeRun(calls), limiter, clientKey: 'a' })).status).toBe(429)
    expect(calls.n).toBe(1)
  })

  it('validates the journal, the symbol and the position', async () => {
    const run = fakeRun({ n: 0 })
    const limiter = createMemoryLimiter({ max: 9, windowMs: 60_000 })
    expect((await handleDemoDebateRequest(demoBody({ journal: [{ seq: 0, simMinute: 0, action: { type: 'NOPE' } }] }), { run, limiter, clientKey: 'b' })).status).toBe(400)
    expect((await handleDemoDebateRequest(demoBody({ symbol: 'ZZZ' }), { run, limiter, clientKey: 'b' })).status).toBe(400)
    expect((await handleDemoDebateRequest(demoBody({ journal: closed.entries }), { run, limiter, clientKey: 'b' })).status).toBe(400)
  })
})

describe('debate_runs table (migration 20261204090000)', () => {
  let t: Awaited<ReturnType<typeof createTestDb>>
  let sessionId: string
  beforeAll(async () => {
    t = await createTestDb()
    const [row] = await t.as(USER_A, () => t.rows(`insert into sessions (scenario_id, engine_version) values ('COV-20', 'v2.4') returning id`))
    sessionId = (row as { id: string }).id
  }, 30_000)

  const serviceClient = (): InsertClient => ({
    from: () => ({
      insert: async row => {
        try {
          const cols = Object.keys(row)
          await t.as('service', () => t.rows(`insert into debate_runs (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
            cols.map(c => (typeof row[c] === 'object' && row[c] !== null ? JSON.stringify(row[c]) : row[c]))))
          return { error: null }
        } catch (err) { return { error: { message: (err as Error).message } } }
      },
    }),
  })
  const makeRun = (id: string) => fakeRun({ n: 0 }, id)({ rounds: 2, setup: { symbol: 'TCS', scenarioLabel: 'x', simMinute: 70, facts: { position: {}, window: {} } } }, { session: { simMinute: 70 } } as never)

  it('the server writes a debate; only its owner can read it; nobody can update it; users cannot insert', async () => {
    const run = await makeRun('88888888-8888-4888-8888-888888888888')
    const input = { userId: USER_A, sessionId, actionSeq: 3, scenarioId: 'COV-20', run }
    expect(await recordDebate(serviceClient(), input)).toEqual({ ok: true })
    expect(await t.as(USER_A, () => t.rows('select symbol, path from debate_runs'))).toEqual([{ symbol: 'TCS', path: 'full' }])
    expect(await t.as(USER_B, () => t.rows('select * from debate_runs'))).toEqual([])
    await expect(t.as('anon', () => t.rows('select * from debate_runs'))).rejects.toThrow()
    await expect(t.as('service', () => t.rows(`update debate_runs set path = 'template'`))).rejects.toThrow(/append-only/)
    const row = toDebateRow({ ...input, run: { ...run, debateId: '66666666-6666-4666-8666-666666666666' } })
    await expect(t.as(USER_A, () => t.rows(`insert into debate_runs (id, user_id, session_id, action_seq, scenario_id, symbol, sim_minute, rounds, path, verdict, trace) values ($1,$2,$3,1,'COV-20','TCS',1,2,'full','{}','{}')`, [row.id, USER_A, sessionId]))).rejects.toThrow()
  })

  it('rejects an unknown path', async () => {
    const run = { ...(await makeRun('77777777-7777-4777-8777-777777777777')), path: 'bogus' as never }
    expect((await recordDebate(serviceClient(), { userId: USER_A, sessionId, actionSeq: 1, scenarioId: 'COV-20', run })).ok).toBe(false)
  })
})
