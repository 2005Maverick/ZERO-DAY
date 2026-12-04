import 'server-only'
import { z } from 'zod'
import type { MarketSpec } from '@/lib/engine/markets'
import type { AgentRun, AgentSpec, AgentStep, ToolContext, ToolStep } from '../types'
import { ModelCallError, type ModelCaller } from '../model'
import { runSingleShot } from '../single-shot'
import { createRegistry, executeTool } from '../registry'
import { toGroqTool, type GroqTool } from '../groq-tools'
import { describeError } from '../run-support'
import { groundingSources, ungroundedNumbers } from '../research/grounding'
import { comparisonProblem } from '../research/comparisons'
import { RESEARCH_TOOLS, clock, getPosition, getPriceWindow } from '../research/tools'
import { RESEARCH_MODEL } from '../research/research'
import { COACH_MODEL } from '../coach/coach'

// ============================================================================
// "Challenge my position" (ADR-017, "Way 3"): an adversarial debate about ONE open
// position, at the decision minute.
//   Round 1  Bull and Bear each (a) pick 1-2 of the Research agent's tools in ONE
//            tool-calling turn (lookback-only, market view capped at the decision
//            minute: ADR-007), which our code runs, then (b) write the opening in one
//            strict-JSON call from those results.
//            Revised after the live runs of 2026-12-04 (fix commit): the first version
//            ran a full ReAct loop ending in a forced submit_findings call, and failed
//            end to end in the real app: Groq rejected (400 tool_use_failed) a symbol
//            outside the enum and gpt-oss calling another tool on the forced-submit step;
//            each extra loop turn re-sent the conversation into qwen's 7k input-tokens/min.
//            Now no call is forced, the wire schema is loosened (Zod still validates),
//            and a failed tool turn still leaves the starting facts to argue from.
//   Round 2+ each side rebuts the other in one strict-JSON call, using only the
//            evidence already gathered (cheaper: no tools, no re-sent tool loop).
//   Judge    one strict-JSON call that weighs the arguments. It does not tell the
//            player to buy or sell; it says which case was better supported and why.
// Grounding: every number any agent writes must appear in a tool result or in the
// starting facts (which are themselves tool outputs computed by our code). A
// violation is rejected with one repair, like Research and Coach.
// Fallback ladder: a failed opening becomes a standard case built from the facts;
// a failed rebuttal is skipped (noted); a failed judge becomes a template verdict.
// path = 'full' | 'degraded' (something fell back) | 'template' (no agent succeeded).
// Model split (ADR-008): tool turns on qwen, writing and rebuttals on gpt-oss-20b, the judge
// on gpt-oss-120b, so each draws on its own per-model token limit. Strict-JSON calls fall
// back to plain JSON mode + Zod after a provider decoding failure (single-shot.ts).
// Written by Claude (2026-12-04).
// ============================================================================

export type Side = 'bull' | 'bear'
const TOOL_NAMES = RESEARCH_TOOLS.map(t => t.name) as [string, ...string[]]

export const Opening = z.object({
  argument: z.string().min(20).max(600).describe('Your case in 2-4 sentences. Every number must come from a tool result.'),
  evidence: z.array(z.object({
    fact: z.string().min(1).max(200).describe('One fact, numbers copied exactly from a tool result'),
    tool: z.enum([...TOOL_NAMES, 'starting_facts']).describe('The tool the fact came from, or starting_facts'),
  })).min(1).max(8).describe('2-4 facts'),   // live 2026-12-04: gpt-oss sent 6 against max 4 and failed decoding; the UI shows the first 4
})
export type Opening = z.infer<typeof Opening>

// Length caps are loose on purpose: live 2026-12-04, gpt-oss strict decoding failed (json_validate_failed)
// on every rebuttal with tighter caps; the prompt asks for 2-3 sentences.
// `stance` (2026-12-05): the speaker states its side, and the check rejects a mismatch. Seen live
// (debate 8f6de16b): the Bear's rebuttal argued the Bull's case, copied almost word for word.
export const Rebuttal = z.object({
  stance: z.enum(['bull', 'bear']).describe('Your own side in this debate'),
  rebuttal: z.string().min(20).max(900).describe('2-3 sentences answering the other side\'s strongest point, using only the evidence given'),
  concession: z.string().max(400).describe('One thing the other side got right, or an empty string'),
})
export type Rebuttal = z.infer<typeof Rebuttal>

export const Verdict = z.object({
  verdict: z.enum(['bull_stronger', 'bear_stronger', 'balanced']).describe('Which case the evidence supported better. Not a prediction.'),
  summary: z.string().min(20).max(1000).describe('3-4 sentences weighing both cases'),
  strongestBull: z.string().min(5).max(400),
  strongestBear: z.string().min(5).max(400),
  watch: z.string().min(5).max(400).describe('What, in data available now, would tip the balance'),
  question: z.string().min(5).max(300).describe('One reflective question for the player'),
})
export type Verdict = z.infer<typeof Verdict>

export interface DebateSetup {
  symbol: string
  scenarioLabel: string
  market?: MarketSpec
  simMinute: number
  /** starting facts: tool outputs computed by our code at the decision minute */
  facts: { position: unknown; window: unknown }
}

export interface DebateInput { setup: DebateSetup; rounds: 2 | 3 }

export interface DebateTurn { round: number; side: Side; kind: 'opening' | 'rebuttal'; text: string; source: 'agent' | 'standard'; evidence?: Opening['evidence']; concession?: string }

export type DebatePath = 'full' | 'degraded' | 'template'

export interface DebateRun {
  debateId: string
  symbol: string
  simMinute: number
  rounds: number
  path: DebatePath
  transcript: DebateTurn[]
  verdict: Verdict
  verdictSource: 'agent' | 'standard'
  /** every agent run in order: the full trace (model turns, tool calls, results, tokens) */
  runs: AgentRun<unknown>[]
  notes: string[]
  timings: { totalMs: number }
}

export interface DebateDeps {
  model: ModelCaller
  ctx: Omit<ToolContext, 'signal'>
  newId?: () => string
  /** total wall-clock budget; later steps are skipped (and noted) once it is spent */
  deadlineMs?: number
}

// ─── Text the agents see ────────────────────────────────────

export function describeSetup(s: DebateSetup): string {
  return [
    `Scenario: ${s.scenarioLabel}. It is now ${clock(s.simMinute, s.market)} ${s.market?.tz ?? 'IST'} (session minute ${s.simMinute}).`,
    `The player holds an open position in ${s.symbol}. Starting facts (computed by the simulator, safe to quote):`,
    `position: ${JSON.stringify(s.facts.position)}`,
    `last 30 minutes: ${JSON.stringify(s.facts.window)}`,
  ].join('\n')
}

const SIDE_BRIEF: Record<Side, string> = {
  bull: 'You argue the BULL case: why holding (or adding to) this position is reasonable right now.',
  bear: 'You argue the BEAR case: why exiting (or reducing) this position is reasonable right now.',
}

const transcriptText = (turns: readonly DebateTurn[]) =>
  turns.map(t => `${t.side.toUpperCase()} (${t.kind}, round ${t.round}): ${t.text}${t.evidence ? ` Evidence: ${t.evidence.map(e => e.fact).join('; ')}` : ''}`).join('\n')

/** Every number an agent may use: starting facts + all tool outputs gathered so far + the transcript (already checked). */
export function evidencePool(setup: DebateSetup, runs: readonly AgentRun<unknown>[], turns: readonly DebateTurn[]): string {
  const steps: AgentStep[] = runs.flatMap(r => r.steps)
  return `${groundingSources(steps, describeSetup(setup))} ${transcriptText(turns)}`
}

// ─── Agent specs ────────────────────────────────────────────

export const EVIDENCE_MODEL = RESEARCH_MODEL
export const WRITER_MODEL = COACH_MODEL
export const JUDGE_MODEL = 'openai/gpt-oss-120b'

const NO_NEW_NUMBERS = 'Copy numbers exactly as given. Do not calculate new numbers (no differences, sums or percentages of your own): they are rejected.'

/** Drops value constraints from a JSON Schema sent to the provider. Zod still validates every argument. */
export function loosenSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(loosenSchema)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node)) {
    if (['enum', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'additionalProperties', 'pattern'].includes(k)) continue
    out[k] = loosenSchema(v)
  }
  return out
}

/**
 * The Research tools as the debate sends them. Live 2026-12-04: with the symbol as an enum, Groq
 * rejected a whole call (400 tool_use_failed, "/symbol: value must be one of …") before our code saw
 * it, killing the run. Loosened, a bad argument reaches executeTool, whose Zod check and tool errors
 * are recorded instead.
 */
export function debateTools(): GroqTool[] {
  return RESEARCH_TOOLS.map(t => {
    const g = toGroqTool(t)
    return { ...g, function: { ...g.function, parameters: loosenSchema(g.function.parameters) as Record<string, unknown> } }
  })
}

/**
 * One tool-selection turn: the model picks 1-2 tools, our code runs them. Nothing is forced, so
 * there is no "call this tool now" for a model to violate. Never throws. Output: null (the
 * evidence is in the steps).
 */
export async function gatherEvidence(side: Side, setup: DebateSetup, deps: Pick<DebateDeps, 'model' | 'ctx'>, timeoutMs = 10_000): Promise<AgentRun<null>> {
  const started = Date.now()
  const steps: AgentStep[] = []
  const signal = AbortSignal.timeout(timeoutMs)
  const finish = (status: AgentRun<null>['status'], error?: string): AgentRun<null> => ({
    runId: crypto.randomUUID(), agent: side, model: EVIDENCE_MODEL, status, output: null, ...(error ? { error } : {}), steps,
    usage: { promptTokens: steps.reduce((n, s) => n + (s.type === 'model' ? s.promptTokens : 0), 0), completionTokens: steps.reduce((n, s) => n + (s.type === 'model' ? s.completionTokens : 0), 0), latencyMs: Date.now() - started },
  })
  try {
    const symbols = Object.keys(deps.ctx.scenario.timeline)
    const ask = () => deps.model({
      model: EVIDENCE_MODEL,
      messages: [
        { role: 'system', content: [
          'You are one side of a debate in a trading simulator that replays a historical market day for learners.',
          SIDE_BRIEF[side],
          'Call one or two tools now to find the evidence that best supports your side. The tools show the market only up to now.',
          `Valid symbols: ${symbols.join(', ')}.`,
        ].join('\n') },
        { role: 'user', content: describeSetup(setup) },
      ],
      tools: debateTools(),
      toolChoice: 'required',
      maxTokens: 300,
      signal,
    })
    let response
    try {
      response = await ask()
    } catch (err) {
      // Live 2026-12-04: qwen sometimes emits a malformed call (400 tool_use_failed, "Failed to call a
      // function"). One retry, like the ReAct loop's; a second failure falls back to the starting facts.
      if (!(err instanceof ModelCallError && err.kind === 'tool_use_failed')) throw err
      steps.push({ type: 'tool', callId: 'retry', name: 'tool_turn', args: null, error: describeError(err).slice(0, 300), errorKind: 'bad_json', latencyMs: 0 })
      response = await ask()
    }
    steps.push(response.step)
    const calls = response.step.toolCalls.slice(0, 2)
    if (calls.length === 0) return finish('error', 'the model called no tool')
    const registry = createRegistry(RESEARCH_TOOLS)
    for (const call of calls) steps.push(await executeTool(registry, call, { ...deps.ctx, signal }, 1_000))
    const ok = steps.some(s => s.type === 'tool' && !s.errorKind)
    return ok ? finish('ok') : finish('error', 'every tool call failed')
  } catch (err) {
    if (err instanceof ModelCallError && err.kind === 'aborted') return finish('timeout', err.message)
    return finish('error', describeError(err))
  }
}

/** The tool results a side gathered, as text for its writer. */
export function describeEvidence(run: AgentRun<null> | null): string {
  const results = (run?.steps ?? []).filter((s): s is ToolStep => s.type === 'tool' && !s.errorKind)
  return results.length
    ? results.map(s => `${s.name}(${JSON.stringify(s.args)}): ${JSON.stringify(s.result)}`).join('\n')
    : '(no tool results: argue from the starting facts)'
}

interface OpeningInput { setup: DebateSetup; side: Side; evidence: string }

export function openingSpec(side: Side, model = WRITER_MODEL): AgentSpec<OpeningInput, Opening> {
  return {
    name: side,
    kind: 'single_shot',
    model,
    systemPrompt: [
      'You are one side of a debate in a trading simulator that replays a historical market day for learners.',
      SIDE_BRIEF[side],
      'Write your opening argument from the starting facts and the tool results you gathered.',
      'Rules:',
      `- ${NO_NEW_NUMBERS}`,
      '- Never claim to know what happens later.',
      '- Argue your side as strongly as the evidence allows; do not argue the other side.',
    ].join('\n'),
    buildUserMessage: i => `${describeSetup(i.setup)}\n\nTool results you gathered:\n${i.evidence}`,
    tools: [],
    output: Opening,
    limits: { maxSteps: 4, maxTokens: 1_200, timeoutMs: 10_000, toolTimeoutMs: 0 },   // 4: a decoding failure + two repairs
    check: (out, _s, i) => {
      const text = [out.argument, ...out.evidence.map(e => e.fact)].join(' ')
      const bad = ungroundedNumbers(text, `${describeSetup(i.setup)} ${i.evidence}`)
      const problems = [bad.length ? `These numbers appear in no tool result or starting fact: ${bad.join(', ')}. ${NO_NEW_NUMBERS}` : null, comparisonProblem(text)].filter(Boolean)
      return problems.length ? problems.join(' ') : null
    },
    reasoningEffort: 'low',
    jsonObjectFallback: true,
  }
}

interface RebuttalInput {
  setup: DebateSetup; side: Side; round: number; pool: string; transcript: string
  /** what the other side has said so far (openings and rebuttals), newest last */
  opponentTexts: string[]
  /** concessions already made in this debate, by either side */
  concessionsSoFar: string[]
}

const other = (side: Side): Side => (side === 'bull' ? 'bear' : 'bull')
const SIDE_NAME: Record<Side, string> = { bull: 'BULL', bear: 'BEAR' }
const SIDE_GOAL: Record<Side, string> = {
  bull: 'holding or adding to the position',
  bear: 'reducing or exiting the position',
}

/** Word 3-grams of a text (lower case, punctuation dropped). */
function shingles(text: string): Set<string> {
  const words = text.toLowerCase().replace(/\(concedes:[^)]*\)/g, ' ').match(/[a-z0-9.%]+/g) ?? []
  const out = new Set<string>()
  for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`)
  return out
}

/** Share of `text`'s 3-grams that also appear in `source` (0 to 1). */
export function copiedShare(text: string, source: string): number {
  const a = shingles(text)
  if (a.size === 0) return 0
  const b = shingles(source)
  let hit = 0
  for (const g of a) if (b.has(g)) hit++
  return hit / a.size
}

/** Above this share of the opponent's 3-grams, a rebuttal is a restatement, not a rebuttal. */
export const COPY_LIMIT = 0.5

/**
 * The deterministic guard (2026-12-05): wrong stance, a restatement of the opponent, or a concession
 * already made → a message the model can act on (one repair), else null.
 */
export function checkRebuttal(out: Rebuttal, i: RebuttalInput): string | null {
  const problems: string[] = []
  if (out.stance !== i.side) {
    problems.push(`You are the ${SIDE_NAME[i.side]}: set "stance" to "${i.side}" and argue for ${SIDE_GOAL[i.side]}, not for ${SIDE_GOAL[other(i.side)]}.`)
  }
  const copied = Math.max(0, ...i.opponentTexts.map(t => copiedShare(out.rebuttal, t)))
  if (copied >= COPY_LIMIT) {
    problems.push(`Your rebuttal repeats the ${SIDE_NAME[other(i.side)]}'s own words (${Math.round(copied * 100)}% of its phrases). Answer their point from the ${SIDE_NAME[i.side]}'s side in your own words; do not restate it.`)
  }
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9.%]+/g, ' ').trim()
  if (out.concession && i.concessionsSoFar.some(c => norm(c) === norm(out.concession) || copiedShare(out.concession, c) >= 0.8)) {
    problems.push('Your concession repeats one already made in this debate. Concede something different, or leave it empty.')
  }
  const bad = ungroundedNumbers(`${out.rebuttal} ${out.concession}`, i.pool)
  if (bad.length) problems.push(`These numbers are not in the facts or the debate: ${bad.join(', ')}. ${NO_NEW_NUMBERS}`)
  const direction = comparisonProblem(`${out.rebuttal} ${out.concession}`)
  if (direction) problems.push(direction)
  return problems.length ? problems.join(' ') : null
}

export function rebuttalSpec(side: Side, model = COACH_MODEL): AgentSpec<RebuttalInput, Rebuttal> {
  const opp = other(side)
  return {
    name: side,
    kind: 'single_shot',
    model,
    systemPrompt: [
      'You are one side of a debate in a trading simulator that replays a historical market day for learners.',
      `You are the ${SIDE_NAME[side]}. You argue for ${SIDE_GOAL[side]}. The other side, the ${SIDE_NAME[opp]}, argues for ${SIDE_GOAL[opp]}.`,
      `Rebut the ${SIDE_NAME[opp]}'s points: say why they are weaker than they look, from the ${SIDE_NAME[side]}'s side. Do not restate their argument and never argue their side.`,
      `Set "stance" to "${side}". The concession is one thing the ${SIDE_NAME[opp]} got right, in your own words (or empty).`,
      'Use ONLY numbers that appear in the facts and the debate so far. Never predict what happens next.',
      NO_NEW_NUMBERS,
    ].join('\n'),
    buildUserMessage: i => [
      describeSetup(i.setup),
      `\nDebate so far:\n${i.transcript}`,
      `\nThe ${SIDE_NAME[opp]}'s latest point (rebut it; do not repeat it):\n${i.opponentTexts.at(-1) ?? '(none)'}`,
      `\nWrite your round ${i.round} rebuttal as the ${SIDE_NAME[side]}.`,
    ].join('\n'),
    tools: [],
    output: Rebuttal,
    limits: { maxSteps: 3, maxTokens: 1_200, timeoutMs: 9_000, toolTimeoutMs: 0 },   // hidden reasoning counts against maxTokens
    check: (out, _s, i) => checkRebuttal(out, i),
    reasoningEffort: 'low',
    jsonObjectFallback: true,
  }
}

interface JudgeInput { setup: DebateSetup; pool: string; transcript: string }

export function judgeSpec(model = JUDGE_MODEL): AgentSpec<JudgeInput, Verdict> {
  return {
    name: 'judge',
    kind: 'single_shot',
    model,
    systemPrompt: [
      'You judge a debate between a Bull and a Bear about a learner\'s open position in a trading simulator.',
      'Weigh which case the EVIDENCE supported better. Do not tell the player to buy or sell; that is their decision.',
      'Use ONLY numbers that appear in the facts and the debate. Never predict prices or what happens later.',
      NO_NEW_NUMBERS,
      '"watch" names something in the data available now that would tip the balance. End with one reflective question.',
    ].join('\n'),
    buildUserMessage: i => `${describeSetup(i.setup)}\n\nThe debate:\n${i.transcript}`,
    tools: [],
    output: Verdict,
    limits: { maxSteps: 3, maxTokens: 1_600, timeoutMs: 10_000, toolTimeoutMs: 0 },
    check: (out, _s, i) => {
      const text = [out.summary, out.strongestBull, out.strongestBear, out.watch, out.question].join(' ')
      const bad = ungroundedNumbers(text, i.pool)
      const problems = [bad.length ? `These numbers are not in the facts or the debate: ${bad.join(', ')}. ${NO_NEW_NUMBERS}` : null, comparisonProblem(text)].filter(Boolean)
      return problems.length ? problems.join(' ') : null
    },
    reasoningEffort: 'low',
    jsonObjectFallback: true,
  }
}

// ─── Deterministic fallbacks (built from the starting facts only) ──

const STANDARD: Record<Side, string> = {
  bull: 'Standard bull case (the AI side was unavailable): the reason you bought may still hold, and selling only because the price moved locks in the move. Check whether anything in your original thesis has changed.',
  bear: 'Standard bear case (the AI side was unavailable): a position is a fresh decision every minute. If you would not buy it at this price today, holding it is the same bet. Check how much of your account it puts at risk.',
}

export function templateVerdict(): Verdict {
  return {
    verdict: 'balanced',
    summary: 'The judge was unavailable, so no side is scored. Compare the two cases above: which one rests on evidence from the market data, and which on hope or fear?',
    strongestBull: 'See the bull case above.',
    strongestBear: 'See the bear case above.',
    watch: 'Whether the reason you opened the position still holds.',
    question: 'If you had no position, would you open this one now?',
  }
}

// ─── Orchestrator ───────────────────────────────────────────

/** Starting facts via the Research tools themselves (no-lookahead by construction). */
export async function debateFacts(symbol: string, ctx: Omit<ToolContext, 'signal'>): Promise<DebateSetup['facts']> {
  const full: ToolContext = { ...ctx, signal: new AbortController().signal }
  return { position: await getPosition.run({ symbol }, full), window: await getPriceWindow.run({ symbol, lookbackMinutes: 30 }, full) }
}

/** Never throws: every failure degrades to a standard turn or verdict, and is noted. */
export async function runDebate(input: DebateInput, deps: DebateDeps): Promise<DebateRun> {
  const started = Date.now()
  const deadline = started + (deps.deadlineMs ?? 55_000)
  const { setup } = input
  const runs: AgentRun<unknown>[] = []
  const turns: DebateTurn[] = []
  const notes: string[] = []
  let agentOk = 0
  let fellBack = 0
  const timeLeft = () => deadline - Date.now()

  // Round 1: openings = a tool turn (qwen) + a writing call (gpt-oss-20b) per side.
  for (const side of ['bull', 'bear'] as const) {
    if (timeLeft() < 3_000) {
      notes.push(`${side} opening skipped: time budget spent`)
      fellBack++
      turns.push({ round: 1, side, kind: 'opening', text: STANDARD[side], source: 'standard' })
      continue
    }
    const evidence = await gatherEvidence(side, setup, deps, Math.min(10_000, timeLeft() - 2_000))
    runs.push(evidence as AgentRun<unknown>)
    if (evidence.status !== 'ok') {
      fellBack++
      notes.push(`${side} tool turn failed (${evidence.status}${evidence.error ? `: ${evidence.error.slice(0, 200)}` : ''}); arguing from the starting facts`)
    }
    const run = await runSingleShot(openingSpec(side), { setup, side, evidence: describeEvidence(evidence) }, { model: deps.model })
    runs.push(run as AgentRun<unknown>)
    if (run.status === 'ok' && run.output) {
      agentOk++
      turns.push({ round: 1, side, kind: 'opening', text: run.output.argument, evidence: run.output.evidence.slice(0, 4), source: 'agent' })
    } else {
      fellBack++
      notes.push(`${side} opening failed (${run.status}${run.error ? `: ${run.error.slice(0, 200)}` : ''}); standard case used`)
      turns.push({ round: 1, side, kind: 'opening', text: STANDARD[side], source: 'standard' })
    }
  }

  // Rounds 2..N: rebuttals from the gathered evidence.
  for (let round = 2; round <= input.rounds; round++) {
    for (const side of ['bull', 'bear'] as const) {
      if (timeLeft() < 2_000) { notes.push(`round ${round} ${side} rebuttal skipped: time budget spent`); fellBack++; continue }
      const run = await runSingleShot(rebuttalSpec(side), {
        setup, side, round, pool: evidencePool(setup, runs, turns), transcript: transcriptText(turns),
        opponentTexts: turns.filter(t => t.side !== side).map(t => t.text),
        concessionsSoFar: turns.flatMap(t => (t.concession ? [t.concession] : [])),
      }, { model: deps.model })
      runs.push(run as AgentRun<unknown>)
      if (run.status === 'ok' && run.output) {
        agentOk++
        const { rebuttal, concession } = run.output
        turns.push({ round, side, kind: 'rebuttal', text: concession ? `${rebuttal} (Concedes: ${concession})` : rebuttal, source: 'agent', ...(concession ? { concession } : {}) })
      } else {
        fellBack++
        notes.push(`round ${round} ${side} rebuttal failed (${run.status}${run.error ? `: ${run.error.slice(0, 200)}` : ''}); skipped`)
      }
    }
  }

  // Judge.
  let verdict = templateVerdict()
  let verdictSource: DebateRun['verdictSource'] = 'standard'
  if (timeLeft() > 2_000) {
    const run = await runSingleShot(judgeSpec(), { setup, pool: evidencePool(setup, runs, turns), transcript: transcriptText(turns) }, { model: deps.model })
    runs.push(run as AgentRun<unknown>)
    if (run.status === 'ok' && run.output) { verdict = run.output; verdictSource = 'agent'; agentOk++ }
    else { fellBack++; notes.push(`judge failed (${run.status}${run.error ? `: ${run.error.slice(0, 200)}` : ''}); template verdict used`) }
  } else { fellBack++; notes.push('judge skipped: time budget spent') }

  return {
    debateId: deps.newId?.() ?? crypto.randomUUID(),
    symbol: setup.symbol,
    simMinute: setup.simMinute,
    rounds: input.rounds,
    path: agentOk === 0 ? 'template' : fellBack === 0 ? 'full' : 'degraded',
    transcript: turns,
    verdict,
    verdictSource,
    runs,
    notes,
    timings: { totalMs: Date.now() - started },
  }
}
