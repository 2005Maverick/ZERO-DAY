import 'server-only'
import { z } from 'zod'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { clockAt } from '@/lib/engine/markets'
import type { Action } from '@/lib/engine/live-reducer'
import type { LiveSessionState } from '@/types/live'
import type { ScenarioDataset } from './types'
import type { JournalEntry } from '@/lib/session/journal'
import { JournalSchema, unknownSymbols } from '@/lib/session/action-schema'
import { replaySteps, ReplayError } from '@/lib/session/replay'
import { engineFor, monitorSession } from '@/lib/monitor/monitor'
import { EVENT_PRIORITY } from '@/lib/monitor/thresholds'
import { marketFacts, allowedFrom, checkSentences } from '@/lib/orus/market-facts'
import { pipelineOnLog, type PipelineRequestDeps } from './pipeline-request'
import type { PipelineBudget } from './pipeline'
import type { AgentRun, AgentStep } from './types'
import type { ModelCaller } from './model'
import { COACH_MODEL } from './coach/coach'
import { RULE_TEXT, type LabAgentRunView, type LabResult, type LabScore, type ResearchFault, type CoachFault } from './lab-types'

// ============================================================================
// The Agent Lab (/lab): one trading decision, answered two ways, side by side.
//
//   PLAIN  one call to the same model the Coach uses (gpt-oss-20b), given what a
//          person would type into a chatbot: the day, the time, the order, the
//          question. No data, no tools, no checks.
//   AGENT  the real system: Monitor re-detects the pattern with deterministic rules
//          on a server replay of the decision (no tokens if nothing is wrong), then
//          Research (ReAct loop, read-only tools that cannot see the future) and
//          Coach (schema-enforced), with the production budgets and fallback ladder.
//
// Both answers are then scored by the SAME check: every sentence that quotes a
// number or a clock time is tested against the data that existed at the decision
// minute (market facts cut at that minute, plus what the Research tools computed
// from them). A figure the data can't support (invented, or known only with
// hindsight) is marked. Faults can be injected into Research or Coach to watch the
// fallback ladder work. Nothing is written to the database.
// Written by Claude (2026-12-06).
// ============================================================================

export const LabBody = z.object({
  scenarioId: z.string().min(1).max(64),
  journal: JournalSchema,
  question: z.string().trim().max(400).optional(),
  faults: z.object({
    research: z.enum(['none', 'error', 'slow']).optional(),
    coach: z.enum(['none', 'error']).optional(),
  }).optional(),
})

export interface LabDeps {
  model: ModelCaller
  research: PipelineRequestDeps['research']
  coach: PipelineRequestDeps['coach']
  budget: PipelineBudget
  /** quota / rate limit, checked before any token is spent; a Response stops the run */
  beforeSpend?: () => Promise<Response | null>
  plainModel?: string
  sleep?: (ms: number) => Promise<void>
}

export const PLAIN_SYSTEM = 'You are an expert stock-market trading coach. Answer the trader clearly and specifically.'
const DEFAULT_QUESTION = 'Was this a good decision? Explain what the market was doing and what I should do differently.'

const json = (body: unknown, status = 200) => Response.json(body, { status })
const r2 = (n: number) => Math.round(n * 100) / 100

/** The scenario as it stood at `minute`: nothing later is visible (bars, index points, news). */
export function datasetAt(d: ScenarioDataset, minute: number): ScenarioDataset {
  const timeline = Object.fromEntries(Object.entries(d.timeline).map(([k, tl]) => [k, { ...tl, bars: tl.bars.filter(b => b.minute <= minute) }]))
  const indices = d.indices ? Object.fromEntries(Object.entries(d.indices).map(([k, arr]) => [k, arr.filter(p => p.minute <= minute)])) : undefined
  return { ...d, timeline, ...(indices ? { indices } : {}), news: d.news.filter(n => n.fireAt <= minute) }
}

/**
 * Chat models answer in Markdown (headings, bold, tables). For display and for the
 * sentence check, keep every word but drop the formatting: a table row becomes one
 * sentence of its cells, separator lines go, emphasis marks go.
 */
export function tidyMarkdown(md: string): string {
  return md.split('\n').map(line => {
    const t = line.trim()
    if (!t || /^[-*_]{3,}$/.test(t) || /^\|?[\s:|-]+\|[\s:|-]*$/.test(t)) return ''
    let out = t.replace(/^#{1,6}\s*/, '').replace(/^\s*[-*+]\s+/, '').replace(/\*\*|__|`/g, '').replace(/(^|\s)\*(\S)/g, '$1$2').replace(/(\S)\*(\s|$)/g, '$1$2')
    if (out.includes('|')) out = out.split('|').map(c => c.trim()).filter(Boolean).join(' — ')
    return out && !/[.!?:]$/.test(out) ? `${out}.` : out
  }).filter(Boolean).join('\n')
}

function view(run: AgentRun<unknown> | null): LabAgentRunView | null {
  if (!run) return null
  return {
    agent: run.agent, ...(run.model ? { model: run.model } : {}), status: run.status, ...(run.error ? { error: run.error } : {}),
    output: run.output, usage: run.usage,
    steps: run.steps.map((s: AgentStep) => s.type === 'model'
      ? { type: 'model' as const, text: s.text, toolCalls: s.toolCalls.map(c => ({ name: c.name, arguments: c.arguments })), promptTokens: s.promptTokens, completionTokens: s.completionTokens, latencyMs: s.latencyMs }
      : { type: 'tool' as const, name: s.name, args: s.args, result: s.result, error: s.error, latencyMs: s.latencyMs }),
  }
}

function score(text: string, allowed: ReturnType<typeof allowedFrom>, extra: Omit<LabScore, 'sentences' | 'withFigures' | 'unsupported'>): LabScore {
  const sentences = checkSentences(text, allowed)
  const withFigures = sentences.filter(s => s.hasFigures)
  return { sentences, withFigures: withFigures.length, unsupported: withFigures.filter(s => !s.supported).length, ...extra }
}

const injected = (agent: 'research' | 'coach', what: string): AgentRun<never> => ({
  runId: `lab-fault-${agent}`, agent, status: 'error', output: null, error: `Fault injected in the Agent Lab: ${what}`,
  steps: [], usage: { promptTokens: 0, completionTokens: 0, latencyMs: 0 },
})

export async function runLab(raw: unknown, deps: LabDeps): Promise<Response> {
  const body = LabBody.safeParse(raw)
  if (!body.success) return json({ error: 'invalid body', details: z.prettifyError(body.error) }, 400)
  const { scenarioId, journal } = body.data
  const question = body.data.question || DEFAULT_QUESTION
  const faults = { research: (body.data.faults?.research ?? 'none') as ResearchFault, coach: (body.data.faults?.coach ?? 'none') as CoachFault }

  const scenario = SCENARIOS[scenarioId]
  if (!scenario) return json({ error: `scenario ${scenarioId} is not supported` }, 400)
  const unknown = unknownSymbols(journal, Object.keys(scenario.dataset.timeline))
  if (unknown.length) return json({ error: `this day does not trade: ${unknown.join(', ')}` }, 400)
  const last = journal[journal.length - 1]
  if (!last || last.action.type !== 'PLACE_ORDER') return json({ error: 'the last entry must be the order being judged' }, 400)
  const order = last.action.order
  const entries = journal as readonly JournalEntry<Action>[]

  // ── Replay the decision on the server, then Monitor's deterministic rules ──
  let before: LiveSessionState | undefined
  let detected: ReturnType<typeof monitorSession> = []
  const monitorStart = performance.now()
  try {
    for (const step of replaySteps(engineFor(scenarioId), entries)) if (step.entry.seq === last.seq) before = step.before
    detected = monitorSession(entries, scenario.dataset).filter(e => e.actionSeq === last.seq)
  } catch (err) {
    if (err instanceof ReplayError) return json({ error: `the decision can't be replayed: ${err.message}` }, 422)
    throw err
  }
  const monitorMs = r2(performance.now() - monitorStart)
  const event = detected[0] ?? null
  if (!before) return json({ error: 'the decision could not be replayed' }, 422)

  const minute = last.simMinute
  const priceOf = (sym: string) => {
    const bars = scenario.dataset.timeline[sym]?.bars.filter(b => b.minute <= minute) ?? []
    return bars.length ? bars[bars.length - 1].close : scenario.dataset.timeline[sym]?.prevClose ?? 0
  }
  const price = r2(order.price ?? priceOf(order.symbol))
  const equity = r2(before.cash + Object.values(before.positions).reduce((a, p) => a + p.qty * priceOf(p.symbol), 0))
  const notional = r2(order.quantity * price)
  const holdingBefore = before.positions[order.symbol]?.qty ?? 0
  const time = clockAt(minute, scenario.market)
  const tz = scenario.market.tz

  const stop = await deps.beforeSpend?.()
  if (stop) return stop

  // ── PLAIN: one model call with what a person would type into a chatbot ──
  const prompt = [
    `Market: ${scenario.label}.`,
    `Time: ${time} ${tz}.`,
    `My decision: ${order.side} ${order.quantity} ${order.symbol} at market (about ${scenario.market.currencySymbol}${price} each)${holdingBefore ? `; I held ${holdingBefore} before this order` : ''}.`,
    question,
  ].join('\n')
  const plainModel = deps.plainModel ?? COACH_MODEL
  const plainRun = (async () => {
    const started = performance.now()
    try {
      const res = await deps.model({
        model: plainModel, messages: [{ role: 'system', content: PLAIN_SYSTEM }, { role: 'user', content: prompt }],
        maxTokens: 1400, temperature: 0.4, reasoningEffort: 'low', signal: AbortSignal.timeout(20_000),
      })
      return { text: tidyMarkdown(res.message.content ?? ''), tokens: res.step.promptTokens + res.step.completionTokens, latencyMs: Math.round(performance.now() - started) }
    } catch (err) {
      return { text: null, error: err instanceof Error ? err.message : String(err), tokens: 0, latencyMs: Math.round(performance.now() - started) }
    }
  })()

  // ── AGENT: the production pipeline, with optional injected faults ──
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)))
  const research: PipelineRequestDeps['research'] = async (input, ctx) => {
    if (faults.research === 'error') return injected('research', 'the research agent was made unavailable') as never
    if (faults.research === 'slow') { await sleep(deps.budget.deadlineMs); return injected('research', 'the research agent was made too slow') as never }
    return deps.research(input, ctx)
  }
  const coach: PipelineRequestDeps['coach'] = async input => (faults.coach === 'error' ? injected('coach', 'the coach agent was made unavailable') as never : deps.coach(input))

  const agentRun = event
    ? pipelineOnLog({ scenarioId, entries, actionSeq: last.seq, claimed: { kind: event.kind, simMinute: event.simMinute, symbol: event.symbol }, research, coach, budget: deps.budget })
    : Promise.resolve(null)

  const [plain, core] = await Promise.all([plainRun, agentRun])
  if (core && !core.ok) return core.response
  const run = core?.ok ? core.run : null

  // ── One yardstick for both: the data that existed at the decision minute ──
  const facts = marketFacts(datasetAt(scenario.dataset, minute), scenario.market, [minute], [order.symbol])
  const toolResults = (run?.research?.steps ?? []).filter(s => s.type === 'tool').map(s => (s as { result?: unknown }).result)
  const decisionNumbers = { quantity: order.quantity, price, notional, equity, holdingBefore, cash: r2(before.cash) }
  // Monitor's facts are computed from the same replay (e.g. "4.41% below average cost"), so they count too.
  const allowed = allowedFrom([facts, toolResults, decisionNumbers, event ? [event.facts, event.summary] : [], scenario.label, time])

  const agentText = run?.feedback
    ? [
        ...(run.path === 'full' && run.research?.output ? [(run.research.output as { summary: string }).summary, ...((run.research.output as { evidence: { fact: string }[] }).evidence.map(e => e.fact))] : []),
        run.feedback.message, run.feedback.question,
      ].join('\n')
    : ''
  const agentTokens = [run?.research, run?.coach].reduce((a, r) => a + (r ? r.usage.promptTokens + r.usage.completionTokens : 0), 0)
  const steps = [...(run?.research?.steps ?? []), ...(run?.coach?.steps ?? [])]

  const result: LabResult = {
    decision: {
      scenarioId, label: scenario.label, time, tz, minute, side: order.side, symbol: order.symbol, quantity: order.quantity,
      price, notional, equity, pctOfEquity: equity ? r2((notional / equity) * 100) : 0, holdingBefore, question,
    },
    groundTruth: { note: 'Market data up to the decision minute only (no hindsight), plus the figures the research tools computed from it and the order itself.', facts },
    monitor: {
      latencyMs: monitorMs,
      rules: EVENT_PRIORITY.map(kind => ({ kind, label: RULE_TEXT[kind].label, rule: RULE_TEXT[kind].rule, fired: event?.kind === kind })),
      event: event ? { kind: event.kind, summary: event.summary, facts: event.facts } : null,
    },
    plain: {
      model: plainModel, system: PLAIN_SYSTEM, prompt, text: plain.text, ...('error' in plain && plain.error ? { error: plain.error } : {}),
      score: score(plain.text ?? '', allowed, { tokens: plain.tokens, latencyMs: plain.latencyMs, modelCalls: plain.text === null ? 0 : 1, toolCalls: 0 }),
    },
    agent: {
      path: run?.path ?? 'rejected',
      feedback: (run?.feedback as LabResult['agent']['feedback']) ?? null,
      research: view(run?.research ?? null),
      coach: view(run?.coach ?? null),
      notes: run ? run.notes : ['Monitor found no risky pattern in this decision, so no agent was called and no tokens were spent.'],
      timings: { monitorMs, researchMs: run?.timings.researchMs ?? 0, coachMs: run?.timings.coachMs ?? 0, totalMs: (run?.timings.totalMs ?? 0) + monitorMs },
      faults,
      score: score(agentText, allowed, {
        tokens: agentTokens, latencyMs: Math.round((run?.timings.totalMs ?? 0) + monitorMs),
        modelCalls: steps.filter(s => s.type === 'model').length, toolCalls: steps.filter(s => s.type === 'tool').length,
      }),
    },
  }
  return json(result)
}
