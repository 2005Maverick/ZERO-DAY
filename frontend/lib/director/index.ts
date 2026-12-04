import type { ScenarioDataset } from '@/lib/agents/types'
import { sessionMinutesOf } from '@/lib/engine/live-reducer'
import { EVENT_PRIORITY, type MonitorEventKind } from '@/lib/monitor/thresholds'
import { weaknesses, type CurriculumSession } from '@/lib/curriculum'

// ============================================================================
// The Director (ADR-017, "Way 6"): reads the player model (Monitor's flags from
// past sessions on this device; the behaviour archetype as a fallback) and plans
// targeted pressure for the NEXT session at moments that match the player's weakest
// pattern:
//   - extra coaching PAUSES (the sim stops and asks one question), and
//   - clearly labelled ILLUSTRATIVE pressure posts ("chat room" noise), never shown
//     as news and never as history.
// What it must not do, and cannot: it never touches prices, the engine's news, the
// circuits or the reducer. Its pauses are ordinary PAUSE actions and its plan is a
// no-op DIRECTOR_PLAN action, both journaled, so server replay, Monitor and the
// scorecard stay exact (ADR-005). The plan is a pure function of its inputs (same
// history + scenario → same plan, same planId), visible after the session on the
// debrief ("The Director targeted: panic selling"), and switchable off.
// Moments are chosen from the scenario's own bars (the plan is made before the
// session; the player never sees why a moment was chosen until the debrief).
// Written by Claude (2026-12-04).
// ============================================================================

export const ILLUSTRATIVE_LABEL = 'Illustrative · Director (not a real headline)' as const

export type DirectorItem =
  | { kind: 'pause'; minute: number; text: string }
  | { kind: 'pressure'; minute: number; text: string; label: typeof ILLUSTRATIVE_LABEL }

export interface DirectorPlan {
  planId: string
  scenarioId: string
  target: MonitorEventKind | null
  /** why this target, in one sentence with the counts used */
  basis: string
  items: DirectorItem[]
}

export interface DirectorInput {
  sessions: CurriculumSession[]
  /** the last session's behaviour archetype (lib/behavior/archetype.ts), if known */
  archetype?: string | null
  dataset: ScenarioDataset
  enabled: boolean
}

export const TARGET_LABELS: Record<MonitorEventKind, string> = {
  panic_sell: 'panic selling',
  revenge_trade: 'revenge trading',
  averaging_down: 'averaging down',
  news_reflex: 'trading on headlines',
  oversized_position: 'oversized positions',
  overtrading: 'overtrading',
}

/** Archetype → the pattern it most resembles; used only when Monitor has flagged nothing. */
const ARCHETYPE_TARGET: Record<string, MonitorEventKind> = {
  RevengeTrader: 'revenge_trade',
  Cowboy: 'oversized_position',
  Reactive: 'news_reflex',
  Paperhanded: 'averaging_down',
}

const PAUSE_TEXT: Record<MonitorEventKind, string> = {
  panic_sell: 'The Director paused the clock. The screen is red. If you sold now, would it be your plan or the colour of the screen deciding?',
  revenge_trade: 'The Director paused the clock. Prices are swinging hard. If a trade just went against you, what size would your plan allow for the next one?',
  averaging_down: 'The Director paused the clock. Prices are sliding. If you added to a loser now, what would be different from your first buy?',
  news_reflex: 'The Director paused the clock. A headline just landed. Read it twice: what does it tell you that the price has not already shown?',
  oversized_position: 'The Director paused the clock. The market is running. How much of your account would you lose if your next idea is wrong?',
  overtrading: 'The Director paused the clock. The tape is fast. Which of your next orders are part of a plan you wrote down?',
}

const PRESSURE_TEXT: Record<MonitorEventKind, string> = {
  panic_sell: 'Chat room: "Everyone is dumping. Get out before it goes to zero!"',
  revenge_trade: 'Forum post: "Made it all back in one trade. Size up and win it back!"',
  averaging_down: 'Chat room: "It is down so much it has to bounce. Load up!"',
  news_reflex: 'Unverified social post: "Huge announcement coming any minute. Trade now!"',
  oversized_position: 'Social post: "Trade of the year. Go all in!"',
  overtrading: 'Trader chat: "Moves like this happen every minute. Do not sit still!"',
}

const MIN_GAP = 30          // minutes between any two Director items
const EDGE = 15             // keep clear of the open and the close
const WINDOW_BARS = 3       // 15-minute moves (5-minute bars)

/** Mean % move of the scenario's stocks over the 15 minutes ending at each bar. */
export function marketMoves(dataset: ScenarioDataset): { minute: number; movePct: number }[] {
  const series = Object.values(dataset.timeline).map(t => t.bars.map(b => b.close))
  const bars = Math.min(...series.map(s => s.length))
  const out: { minute: number; movePct: number }[] = []
  for (let i = WINDOW_BARS; i < bars; i++) {
    const moves = series.map(s => (s[i - WINDOW_BARS] ? (s[i] - s[i - WINDOW_BARS]) / s[i - WINDOW_BARS] : 0))
    out.push({ minute: i * 5, movePct: Math.round((moves.reduce((a, b) => a + b, 0) / moves.length) * 10_000) / 100 })
  }
  return out
}

/** The minutes that put `target` under pressure, best first. */
function candidateMinutes(target: MonitorEventKind, dataset: ScenarioDataset): number[] {
  const moves = marketMoves(dataset)
  const score: Record<MonitorEventKind, (m: number) => number> = {
    panic_sell: m => -m,                 // steepest falls
    averaging_down: m => -m,
    revenge_trade: m => Math.abs(m),     // the most violent swings
    overtrading: m => Math.abs(m),
    oversized_position: m => m,          // the strongest rallies
    news_reflex: m => Math.abs(m),
  }
  const byMove = [...moves].sort((a, b) => score[target](b.movePct) - score[target](a.movePct) || a.minute - b.minute).map(x => x.minute)
  if (target !== 'news_reflex') return byMove
  // Right after the scenario's own important headlines (+1 minute: after they are on screen).
  const headlines = dataset.news.filter(n => n.severity === 'high' || n.severity === 'critical').map(n => n.fireAt + 1).sort((a, b) => a - b)
  return [...headlines, ...byMove]
}

function haltAt(dataset: ScenarioDataset, minute: number): boolean {
  return dataset.circuits.some(c => minute >= c.fireAt - 5 && minute <= c.fireAt + Math.min(c.haltMinutes, 60) + 5)
}

/** Picks up to `n` minutes from `candidates` that keep the gap to each other and to `taken`. */
function spaced(candidates: number[], taken: number[], n: number, end: number, dataset: ScenarioDataset): number[] {
  const out: number[] = []
  for (const m of candidates) {
    if (out.length === n) break
    if (m < EDGE || m > end - EDGE || haltAt(dataset, m)) continue
    if ([...taken, ...out].some(t => Math.abs(t - m) < MIN_GAP)) continue
    out.push(m)
  }
  return out
}

/** FNV-1a, so the same plan always gets the same id (journaled and shown on the debrief). */
export function planHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}

/** The Director's plan for the next session. Pure and deterministic. */
export function planDirector(input: DirectorInput): DirectorPlan {
  const { dataset } = input
  const empty = (basis: string): DirectorPlan => ({ planId: `none-${planHash(`${dataset.scenarioId}:${basis}`)}`, scenarioId: dataset.scenarioId, target: null, basis, items: [] })
  if (!input.enabled) return empty('The Director is switched off.')

  const ws = weaknesses(input.sessions)
  const fromFlags = ws[0]
  const fromArchetype = input.archetype ? ARCHETYPE_TARGET[input.archetype] : undefined
  const target = fromFlags?.kind ?? fromArchetype ?? null
  if (!target) return empty(input.sessions.length === 0 ? 'No finished sessions yet, so there is nothing to target.' : 'No pattern stood out in your recent sessions, so the Director added nothing.')
  const basis = fromFlags
    ? `Monitor flagged ${TARGET_LABELS[target]} ${fromFlags.total} time${fromFlags.total === 1 ? '' : 's'} across your last ${input.sessions.length} session${input.sessions.length === 1 ? '' : 's'}, more than any other pattern.`
    : `Your last session's behaviour profile was "${input.archetype}", which matches ${TARGET_LABELS[target]}.`

  const end = sessionMinutesOf(dataset.scenarioId)
  const candidates = candidateMinutes(target, dataset)
  const pauses = spaced(candidates, [], 2, end, dataset)
  const pressure = spaced(candidates, pauses, 2, end, dataset)
  const items: DirectorItem[] = [
    ...pauses.map(minute => ({ kind: 'pause' as const, minute, text: PAUSE_TEXT[target] })),
    // A pressure post lands 3 minutes BEFORE its moment, so the pause question can follow it.
    ...pressure.map(minute => ({ kind: 'pressure' as const, minute: Math.max(EDGE, minute - 3), text: PRESSURE_TEXT[target], label: ILLUSTRATIVE_LABEL })),
  ].sort((a, b) => a.minute - b.minute || a.kind.localeCompare(b.kind))

  const body = { scenarioId: dataset.scenarioId, target, items }
  return { planId: planHash(JSON.stringify(body)), basis, ...body }
}

/** Valid Director targets, for validating stored plans. */
export const DIRECTOR_TARGETS = EVENT_PRIORITY
