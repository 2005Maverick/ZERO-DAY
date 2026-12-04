import { describe, it, expect } from 'vitest'
import type { Action } from '@/lib/engine/live-reducer'
import type { JournalEntry } from './journal'
import { describeDebate, requestDebate, type DebateClientDeps } from './debate-client'

// ADR-017: the browser side of "Challenge my position". Written by Claude (2026-12-04).

const journal: JournalEntry<Action>[] = [{ seq: 0, simMinute: 0, action: { type: 'START' } }, { seq: 1, simMinute: 80, action: { type: 'PAUSE' } }]
const debate = { debateId: 'd', path: 'full', symbol: 'TCS', simMinute: 80, rounds: 2, transcript: [], verdict: {}, verdictSource: 'agent', notes: [], usage: {}, saved: true }

function deps(responses: Response[], over: Partial<DebateClientDeps> = {}) {
  const bodies: Record<string, unknown>[] = []
  let t = 0
  const d: DebateClientDeps = {
    sync: { sent: () => 2, status: () => 'idle', sessionId: () => 'sess' },
    fetch: (async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(init.body as string)); return responses.shift() ?? Response.json({}, { status: 500 }) }) as unknown as typeof fetch,
    sleep: async ms => { t += ms },
    now: () => t,
    ...over,
  }
  return { d, bodies }
}

describe('requestDebate', () => {
  it('signed in: sends session id and the seq of the last (PAUSE) action; retries 409', async () => {
    const { d, bodies } = deps([Response.json({}, { status: 409 }), Response.json(debate)])
    const out = await requestDebate({ journal, symbol: 'TCS', rounds: 2 }, d)
    expect(out.ok).toBe(true)
    expect(bodies[1]).toEqual({ sessionId: 'sess', actionSeq: 1, symbol: 'TCS', rounds: 2 })
  })

  it('demo: sends the journal; no sync and no demo → sign-in message without a request', async () => {
    const demo = deps([Response.json({ ...debate, demo: true, saved: false })], { sync: null, demo: { scenarioId: 'COV-20' } })
    expect((await requestDebate({ journal, symbol: 'TCS', rounds: 3 }, demo.d)).ok).toBe(true)
    expect(demo.bodies[0]).toMatchObject({ demo: true, scenarioId: 'COV-20', rounds: 3, journal })
    const none = deps([], { sync: null })
    expect(await requestDebate({ journal, symbol: 'TCS', rounds: 2 }, none.d)).toEqual({ ok: false, message: 'Sign in to use "Challenge my position".' })
    expect(none.bodies).toEqual([])
  })

  it('server refusals become clear messages; a 400 passes the server reason through', async () => {
    expect(await requestDebate({ journal, symbol: 'TCS', rounds: 2 }, deps([Response.json({ error: 'You have no open position in TCS at this moment.' }, { status: 400 })]).d))
      .toEqual({ ok: false, message: 'You have no open position in TCS at this moment.' })
    expect((await requestDebate({ journal, symbol: 'TCS', rounds: 2 }, deps([Response.json({}, { status: 429 })]).d)) as { message: string }).toMatchObject({ message: expect.stringMatching(/last hour/) })
    const unsynced = deps([], { sync: { sent: () => 0, status: () => 'idle', sessionId: () => 'sess' } })
    expect((await requestDebate({ journal, symbol: 'TCS', rounds: 2 }, unsynced.d)).ok).toBe(false)
  })

  it('labels', () => {
    expect(describeDebate({ path: 'full', verdictSource: 'agent', saved: false, demo: true })).toBe('AI debate · every number checked against the market data · demo mode, not saved')
    expect(describeDebate({ path: 'template', verdictSource: 'standard', saved: true })).toMatch(/^Standard text/)
  })
})
