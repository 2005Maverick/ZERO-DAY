import type { Action } from '@/lib/engine/live-reducer'
import type { DebateResponse } from '@/lib/agents/debate/debate-request'
import type { JournalEntry } from './journal'
import type { ActionSync } from './sync'

// Browser side of "Challenge my position" (ADR-017), as a plain function so it is
// tested without React. Signed in: wait until the triggering PAUSE is synced, then
// ask with the session id (the server reads the stored log). Local demo mode: send
// the journal itself (the server accepts it only in a non-production build).
// Written by Claude (2026-12-04).

export type DebateOutcome = { ok: true; debate: DebateResponse } | { ok: false; message: string }

export interface DebateClientDeps {
  sync: Pick<ActionSync, 'sent' | 'status' | 'sessionId'> | null
  demo?: { scenarioId: string } | null
  fetch: typeof fetch
  sleep: (ms: number) => Promise<void>
  now: () => number
}

const MESSAGES: Record<number, string> = {
  400: 'This position cannot be debated right now.',
  401: 'Sign in to use "Challenge my position".',
  429: 'You have used the debate a lot in the last hour. Try again later.',
}

async function failure(res: Response): Promise<DebateOutcome> {
  const body = await res.json().catch(() => ({})) as { error?: string }
  return { ok: false, message: res.status === 400 && body.error ? body.error : MESSAGES[res.status] ?? 'The debate is unavailable right now.' }
}

export async function requestDebate(
  args: { journal: readonly JournalEntry<Action>[]; symbol: string; rounds: 2 | 3 },
  deps: DebateClientDeps,
): Promise<DebateOutcome> {
  const last = args.journal.at(-1)
  if (!last) return { ok: false, message: 'Start trading first.' }
  const post = (body: unknown) => deps.fetch('/api/debate', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(70_000), body: JSON.stringify(body),
  })

  try {
    if (!deps.sync) {
      if (!deps.demo) return { ok: false, message: MESSAGES[401] }
      const res = await post({ demo: true, scenarioId: deps.demo.scenarioId, journal: args.journal, symbol: args.symbol, rounds: args.rounds })
      return res.ok ? { ok: true, debate: await res.json() as DebateResponse } : failure(res)
    }
    const deadline = deps.now() + 8_000
    while (deps.sync.sent() <= last.seq) {
      if (deps.sync.status() === 'failed' || deps.now() >= deadline) return { ok: false, message: 'Your session has not reached the server yet. Try again in a moment.' }
      await deps.sleep(200)
    }
    const sessionId = deps.sync.sessionId()
    if (!sessionId) return { ok: false, message: 'Your session has not reached the server yet. Try again in a moment.' }
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await post({ sessionId, actionSeq: last.seq, symbol: args.symbol, rounds: args.rounds })
      if (res.status === 409) { await deps.sleep(500); continue }
      return res.ok ? { ok: true, debate: await res.json() as DebateResponse } : failure(res)
    }
    return { ok: false, message: 'Your session has not reached the server yet. Try again in a moment.' }
  } catch {
    return { ok: false, message: 'Could not reach the server.' }
  }
}

/** What the panel says about how the debate was produced. */
export function describeDebate(d: Pick<DebateResponse, 'path' | 'verdictSource' | 'saved' | 'demo'>): string {
  const how = d.path === 'full' ? 'AI debate · every number checked against the market data'
    : d.path === 'degraded' ? 'AI debate · some steps fell back to standard text'
    : 'Standard text · the AI agents were unavailable'
  return `${how}${d.demo ? ' · demo mode, not saved' : d.saved ? ' · saved to your history' : ''}`
}
