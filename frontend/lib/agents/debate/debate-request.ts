import 'server-only'
import { z } from 'zod'
import type { Action } from '@/lib/engine/live-reducer'
import { SCENARIOS } from '@/lib/engine/scenarios'
import type { JournalEntry } from '@/lib/session/journal'
import { replay, ReplayError } from '@/lib/session/replay'
import { JournalSchema, unknownSymbols } from '@/lib/session/action-schema'
import { engineFor } from '@/lib/monitor/monitor'
import type { MemoryLimiter } from '../memory-limiter'
import type { ToolContext } from '../types'
import { debateFacts, type DebateInput, type DebateRun } from './debate'

// ============================================================================
// POST /api/debate (ADR-017): "Challenge my position". The server trusts only
// what it rebuilds: the journal (from the database when signed in, from the
// request in local demo mode) is replayed, the decision minute is the minute of
// the last action (the browser journals a PAUSE before asking), and the position
// must really be open in the replayed state. Quota before tokens (ADR-012:
// consume_quota bucket 'debate'; demo: in-memory per client). Signed in: the full
// trace is stored in debate_runs (server-written, immutable). Demo: nothing stored.
// Written by Claude (2026-12-04).
// ============================================================================

const Rounds = z.union([z.literal(2), z.literal(3)]).default(2)
const Symbol = z.string().min(1).max(20)

export const DebateBody = z.object({ sessionId: z.uuid(), actionSeq: z.number().int().min(0), symbol: Symbol, rounds: Rounds })
export const DemoDebateBody = z.object({ demo: z.literal(true), scenarioId: z.string().min(1).max(64), journal: JournalSchema, symbol: Symbol, rounds: Rounds })

export type RunDebateFn = (input: DebateInput, ctx: Omit<ToolContext, 'signal'>) => Promise<DebateRun>

export interface DebateResponse {
  debateId: string
  path: DebateRun['path']
  symbol: string
  simMinute: number
  rounds: number
  transcript: DebateRun['transcript']
  verdict: DebateRun['verdict']
  verdictSource: DebateRun['verdictSource']
  notes: string[]
  usage: { promptTokens: number; completionTokens: number; latencyMs: number }
  saved: boolean
  demo?: true
}

const json = (body: unknown, status = 200) => Response.json(body, { status })

export function debateUsage(run: DebateRun) {
  return {
    promptTokens: run.runs.reduce((n, r) => n + r.usage.promptTokens, 0),
    completionTokens: run.runs.reduce((n, r) => n + r.usage.completionTokens, 0),
    latencyMs: run.timings.totalMs,
  }
}

/** Replay → open position check → facts → debate. A Response on any refusal. */
export async function debateOnLog(a: {
  scenarioId: string
  entries: readonly JournalEntry<Action>[]
  symbol: string
  rounds: 2 | 3
  run: RunDebateFn
  beforeSpend?: () => Promise<Response | null>
}): Promise<{ ok: true; run: DebateRun } | { ok: false; response: Response }> {
  const scenario = SCENARIOS[a.scenarioId]
  if (!scenario) return { ok: false, response: json({ error: `scenario ${a.scenarioId} is not supported yet` }, 400) }
  if (!(a.symbol in scenario.dataset.timeline)) return { ok: false, response: json({ error: `${a.symbol} is not traded in ${a.scenarioId}` }, 400) }
  if (a.entries.length === 0) return { ok: false, response: json({ error: 'the session has no actions yet' }, 400) }

  let state
  try {
    state = replay(engineFor(a.scenarioId), a.entries)
  } catch (err) {
    if (err instanceof ReplayError) return { ok: false, response: json({ error: `session log is inconsistent: ${err.message}` }, 422) }
    throw err
  }
  if (!(state.positions[a.symbol]?.qty > 0)) {
    return { ok: false, response: json({ error: `You have no open position in ${a.symbol} at this moment.` }, 400) }
  }
  const simMinute = a.entries.at(-1)!.simMinute
  const ctx: Omit<ToolContext, 'signal'> = {
    session: { source: 'server_replay', scenarioId: a.scenarioId, simMinute, state },
    scenario: scenario.dataset,
  }
  const stop = await a.beforeSpend?.()
  if (stop) return { ok: false, response: stop }
  const facts = await debateFacts(a.symbol, ctx)
  const run = await a.run({ setup: { symbol: a.symbol, scenarioLabel: scenario.label, market: scenario.market, simMinute, facts }, rounds: a.rounds }, ctx)
  return { ok: true, run }
}

export function toDebateResponse(run: DebateRun, saved: boolean, demo = false): DebateResponse {
  return {
    debateId: run.debateId, path: run.path, symbol: run.symbol, simMinute: run.simMinute, rounds: run.rounds,
    transcript: run.transcript, verdict: run.verdict, verdictSource: run.verdictSource, notes: run.notes,
    usage: debateUsage(run), saved, ...(demo ? { demo: true as const } : {}),
  }
}

// ─── Signed in ──────────────────────────────────────────────

export interface DebateRequestDeps {
  userId(): Promise<string | null>
  loadSession(sessionId: string): Promise<{ scenarioId: string } | null>
  loadActions(sessionId: string, uptoSeq: number): Promise<JournalEntry<Action>[] | { error: string }>
  quota?(): Promise<'ok' | 'exceeded' | 'unavailable'>
  run: RunDebateFn
  record(input: { userId: string; sessionId: string; actionSeq: number; scenarioId: string; run: DebateRun }): Promise<{ ok: true } | { ok: false; error: string }>
}

export async function handleDebateRequest(req: Request, deps: DebateRequestDeps): Promise<Response> {
  const userId = await deps.userId()
  if (!userId) return json({ error: 'not signed in' }, 401)
  let raw: unknown
  try { raw = await req.json() } catch { raw = null }
  const body = DebateBody.safeParse(raw)
  if (!body.success) return json({ error: 'invalid body', details: z.prettifyError(body.error) }, 400)
  const { sessionId, actionSeq, symbol, rounds } = body.data

  const session = await deps.loadSession(sessionId)
  if (!session) return json({ error: 'no such session' }, 404)
  const entries = await deps.loadActions(sessionId, actionSeq)
  if ('error' in entries) return json({ error: 'could not load the session log' }, 500)
  if (entries.length <= actionSeq) return json({ error: 'not_synced', stored: entries.length }, 409)

  const core = await debateOnLog({
    scenarioId: session.scenarioId, entries, symbol, rounds: rounds as 2 | 3, run: deps.run,
    beforeSpend: async () => ((await deps.quota?.()) === 'exceeded' ? json({ error: 'rate_limited' }, 429) : null),
  })
  if (!core.ok) return core.response
  const saved = await deps.record({ userId, sessionId, actionSeq, scenarioId: session.scenarioId, run: core.run })
  if (!saved.ok) console.error('[debate] trace write failed:', saved.error)
  return json(toDebateResponse(core.run, saved.ok))
}

// ─── Local demo mode (never production: demoAgentsEnabled) ──

export async function handleDemoDebateRequest(raw: unknown, deps: { run: RunDebateFn; limiter: MemoryLimiter; clientKey: string }): Promise<Response> {
  const body = DemoDebateBody.safeParse(raw)
  if (!body.success) return json({ error: 'invalid body', details: z.prettifyError(body.error) }, 400)
  const { scenarioId, journal, symbol, rounds } = body.data
  const scenario = SCENARIOS[scenarioId]
  if (scenario) {
    const unknown = unknownSymbols(journal, Object.keys(scenario.dataset.timeline))
    if (unknown.length) return json({ error: `the journal uses symbols this scenario does not trade: ${unknown.join(', ')}` }, 400)
  }
  const core = await debateOnLog({
    scenarioId, entries: journal, symbol, rounds: rounds as 2 | 3, run: deps.run,
    beforeSpend: async () => (deps.limiter.take(deps.clientKey) ? null : json({ error: 'rate_limited' }, 429)),
  })
  if (!core.ok) return core.response
  return json(toDebateResponse(core.run, false, true))
}

// ─── Storage (service role) ─────────────────────────────────

export interface InsertClient {
  from(table: 'debate_runs'): { insert(row: Record<string, unknown>): PromiseLike<{ error: { message: string } | null }> }
}

/** The debate_runs row for one debate (snake_case, like the table). */
export function toDebateRow(i: Parameters<DebateRequestDeps['record']>[0]): Record<string, unknown> {
  const usage = debateUsage(i.run)
  return {
    id: i.run.debateId, user_id: i.userId, session_id: i.sessionId, action_seq: i.actionSeq, scenario_id: i.scenarioId,
    symbol: i.run.symbol, sim_minute: i.run.simMinute, rounds: i.run.rounds, path: i.run.path, verdict: i.run.verdict,
    trace: { transcript: i.run.transcript, verdictSource: i.run.verdictSource, notes: i.run.notes, runs: i.run.runs },
    prompt_tokens: usage.promptTokens, completion_tokens: usage.completionTokens, latency_ms: usage.latencyMs,
  }
}

export async function recordDebate(client: InsertClient, i: Parameters<DebateRequestDeps['record']>[0]): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { error } = await client.from('debate_runs').insert(toDebateRow(i))
    return error ? { ok: false, error: error.message } : { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
