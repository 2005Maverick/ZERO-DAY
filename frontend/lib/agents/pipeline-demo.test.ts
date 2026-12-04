import { describe, it, expect } from 'vitest'
import { monitorSession } from '@/lib/monitor/monitor'
import { buy, drive, findMoment, px, qtyFor, sell, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { demoAgentsEnabled, clientKey } from '@/lib/auth/demo-agents'
import { createMemoryLimiter } from './memory-limiter'
import { handleDemoPipelineRequest, routePipelineRequest, type DemoPipelineDeps } from './pipeline-demo'
import type { AgentRun } from './types'
import type { ResearchFindings } from './research/research'
import type { CoachFeedback } from './coach/coach'

// ADR-017: the full Monitor → Research → Coach pipeline in local demo mode.
// Written by Claude (2026-12-04).

const loss = findMoment('a 5-minute loss', (s, m) => m > 20 && m + 5 < 70 && px(s, m + 5) < px(s, m) * 0.998)
const q = qtyFor(loss.symbol, loss.minute, 15_000)
const session = drive([loss.minute, buy(loss.symbol, q), 5, sell(loss.symbol, q), 2, buy('TCS', qtyFor('TCS', loss.minute + 7, 30_000))])
const event = monitorSession(session.entries, COV20_DATASET).find(e => e.kind === 'revenge_trade')!

const findings: ResearchFindings = { summary: 'TCS context.', evidence: [{ fact: 'TCS fact', tool: 'get_price_window' }] }
const feedback: CoachFeedback = { message: 'You traded bigger right after a loss. Wait a few minutes next time.', severity: 'warning', question: 'Why this size?' }
const okRun = <T,>(agent: 'research' | 'coach', output: T): AgentRun<T> =>
  ({ runId: `${agent}-1`, agent, model: 'm', status: 'ok', output, steps: [], usage: { promptTokens: 1, completionTokens: 1, latencyMs: 1 } })

function makeDeps(over: Partial<DemoPipelineDeps> = {}) {
  const calls = { research: 0, coach: 0 }
  const deps: DemoPipelineDeps = {
    research: async () => { calls.research++; return okRun('research', findings) },
    coach: async () => { calls.coach++; return okRun('coach', feedback) },
    budget: { deadlineMs: 5000, coachReserveMs: 1000 },
    newId: () => 'demo-1',
    limiter: createMemoryLimiter({ max: 5, windowMs: 60_000 }),
    clientKey: '127.0.0.1',
    ...over,
  }
  return { deps, calls }
}

const body = (over: Record<string, unknown> = {}) => JSON.parse(JSON.stringify({
  demo: true, scenarioId: 'COV-20', journal: session.entries, actionSeq: event.actionSeq,
  claimed: { kind: event.kind, simMinute: event.simMinute, symbol: event.symbol }, ...over,
}))

describe('demoAgentsEnabled: impossible in production', () => {
  it('on only with the demo flag in a non-production build outside Vercel production', () => {
    expect(demoAgentsEnabled({ NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'development' })).toBe(true)
    expect(demoAgentsEnabled({ NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'test', VERCEL_ENV: 'preview' })).toBe(true)
  })
  it.each([
    ['production build (next build / next start)', { NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'production' }],
    ['Vercel production', { NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'development', VERCEL_ENV: 'production' }],
    ['both', { NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'production', VERCEL_ENV: 'production' }],
    ['flag off', { NEXT_PUBLIC_DEMO_MODE: 'false', NODE_ENV: 'development' }],
    ['flag a truthy string other than "true"', { NEXT_PUBLIC_DEMO_MODE: '1', NODE_ENV: 'development' }],
    ['flag missing', { NODE_ENV: 'development' }],
  ])('off: %s', (_label, env) => expect(demoAgentsEnabled(env)).toBe(false))

  it('client key: first forwarded address, else local', () => {
    expect(clientKey(new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } }))).toBe('1.2.3.4')
    expect(clientKey(new Request('http://x'))).toBe('local')
  })
})

describe('routePipelineRequest', () => {
  const calls: string[] = []
  const opts = (demoEnabled: boolean) => ({
    demoEnabled,
    demo: async () => { calls.push('demo'); return Response.json({}) },
    signedIn: async () => { calls.push('signedIn'); return Response.json({ error: 'not signed in' }, { status: 401 }) },
  })
  const post = (b: unknown) => new Request('http://x/api/pipeline', { method: 'POST', body: JSON.stringify(b) })

  it('production (demo disabled): a demo body goes to the signed-in handler, which answers 401', async () => {
    calls.length = 0
    const res = await routePipelineRequest(post(body()), opts(false))
    expect(res.status).toBe(401)
    expect(calls).toEqual(['signedIn'])
  })
  it('demo enabled: only a body with demo: true takes the demo path', async () => {
    calls.length = 0
    await routePipelineRequest(post(body()), opts(true))
    await routePipelineRequest(post({ sessionId: 'x' }), opts(true))
    await routePipelineRequest(new Request('http://x', { method: 'POST', body: 'not json' }), opts(true))
    expect(calls).toEqual(['demo', 'signedIn', 'signedIn'])
  })
  it('the signed-in handler can still read the body after routing', async () => {
    let read: unknown
    await routePipelineRequest(post({ sessionId: 's' }), { ...opts(true), signedIn: async r => { read = await r.json(); return Response.json({}) } })
    expect(read).toEqual({ sessionId: 's' })
  })
})

describe('handleDemoPipelineRequest', () => {
  it('fixture: the session contains a revenge_trade', () => expect(event).toBeDefined())

  it('full path from the request journal: replay, Monitor re-check, Research → Coach; nothing stored', async () => {
    const { deps, calls } = makeDeps()
    const res = await handleDemoPipelineRequest(body(), deps)
    expect(res.status).toBe(200)
    const out = await res.json()
    expect(out).toMatchObject({ pipelineId: 'demo-1', path: 'full', feedback, audited: false, demo: true, event: { kind: 'revenge_trade' } })
    expect(out.event.summary).toBe(event.summary)   // the server's event
    expect(calls).toEqual({ research: 1, coach: 1 })
  })

  it('a claim Monitor cannot reproduce is rejected before any tokens are spent', async () => {
    const { deps, calls } = makeDeps()
    const res = await handleDemoPipelineRequest(body({ claimed: { kind: 'panic_sell', simMinute: event.simMinute, symbol: event.symbol } }), deps)
    expect((await res.json()).path).toBe('rejected')
    expect(calls).toEqual({ research: 0, coach: 0 })
  })

  it('in-memory per-client limit: 429 before any agent runs; other clients unaffected', async () => {
    const limiter = createMemoryLimiter({ max: 1, windowMs: 60_000 })
    const a = makeDeps({ limiter })
    expect((await handleDemoPipelineRequest(body(), a.deps)).status).toBe(200)
    const again = makeDeps({ limiter })
    expect((await handleDemoPipelineRequest(body(), again.deps)).status).toBe(429)
    expect(again.calls).toEqual({ research: 0, coach: 0 })
    expect((await handleDemoPipelineRequest(body(), makeDeps({ limiter, clientKey: 'other' }).deps)).status).toBe(200)
  })

  it.each([
    ['not an object', null],
    ['demo flag missing', { ...body(), demo: undefined }],
    ['malformed action', body({ journal: [{ seq: 0, simMinute: 0, action: { type: 'PLACE_ORDER' } }] })],
    ['unknown action type', body({ journal: [{ seq: 0, simMinute: 0, action: { type: 'HACK' } }] })],
    ['gap in seq', body({ journal: [{ seq: 0, simMinute: 0, action: { type: 'START' } }, { seq: 2, simMinute: 0, action: { type: 'PAUSE' } }] })],
    ['time going backwards', body({ journal: [{ seq: 0, simMinute: 5, action: { type: 'START' } }, { seq: 1, simMinute: 1, action: { type: 'PAUSE' } }] })],
    ['negative actionSeq', body({ actionSeq: -1 })],
  ])('400 with a message on bad input: %s', async (_label, raw) => {
    const { deps, calls } = makeDeps()
    const res = await handleDemoPipelineRequest(raw, deps)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBeTruthy()
    expect(calls).toEqual({ research: 0, coach: 0 })
  })

  it('400 on a symbol the scenario does not trade, an unknown scenario, or an action outside the journal', async () => {
    const bad = body()
    bad.journal[1] = { ...bad.journal[1], action: { type: 'SET_ACTIVE', symbol: 'ZZZ' } }
    expect((await handleDemoPipelineRequest(bad, makeDeps().deps)).status).toBe(400)
    expect((await handleDemoPipelineRequest(body({ scenarioId: 'NOPE' }), makeDeps().deps)).status).toBe(400)
    expect((await handleDemoPipelineRequest(body({ actionSeq: 9999 }), makeDeps().deps)).status).toBe(400)
  })

  it('a journal the engine cannot replay → 422, no tokens', async () => {
    // A minute far beyond the session: replay cannot tick there.
    const bad = body()
    bad.journal = bad.journal.map((e: { simMinute: number }, i: number) => (i === bad.journal.length - 1 ? { ...e, simMinute: 999 } : e))
    const { deps, calls } = makeDeps()
    const res = await handleDemoPipelineRequest({ ...bad, actionSeq: bad.journal.length - 1 }, deps)
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/inconsistent/)
    expect(calls).toEqual({ research: 0, coach: 0 })
  })
})

describe('createMemoryLimiter', () => {
  it('sliding window per key', () => {
    let t = 0
    const l = createMemoryLimiter({ max: 2, windowMs: 1000, now: () => t })
    expect([l.take('a'), l.take('a'), l.take('a')]).toEqual([true, true, false])
    expect(l.remaining('a')).toBe(0)
    t = 1001
    expect(l.take('a')).toBe(true)
    expect(l.remaining('b')).toBe(2)
  })
  it('bounded memory: the oldest key is dropped', () => {
    const l = createMemoryLimiter({ max: 1, windowMs: 1000, now: () => 0, maxKeys: 2 })
    l.take('a'); l.take('b'); l.take('c')
    expect(l.take('a')).toBe(true)   // 'a' was evicted, so it starts fresh
  })
})
