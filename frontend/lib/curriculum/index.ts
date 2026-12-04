import { PLAYLISTS } from '@/lib/academy/playlists'
import { initArm, initBandit, predictAll, update } from '@/lib/rl/bandit'
import { vectorize, FEATURE_DIM } from '@/lib/rl/state-builder'
import { TOPICS, type BanditState, type Topic, type UserState } from '@/lib/rl/types'
import { EVENT_PRIORITY, type MonitorEventKind } from '@/lib/monitor/thresholds'
import { PATTERN_LABELS } from '@/lib/monitor/templates'

// ============================================================================
// Curriculum agent (ADR-017, "Way 7"): after a session, pick what to do next:
// drills (Academy mini-games), a lesson (an Academy playlist) and a scenario,
// aimed at the patterns Monitor flagged most in the player's recent sessions.
//
// PUBLIC INTERFACE (another developer builds the dashboard against it; do not change):
//   recommendNext({ sessions, completedDrills }) → { kind, id, title, href, reason }[]
// Ids: drill = the mini-game slug (what the tracer records as `gameSlug` in
// game_completed, e.g. 'risk-management'); lesson = 'playlist:<slug>';
// scenario = the scenario id ('COV-20').
//
// How it decides (pure and deterministic: same input → same list):
//   1. Weakness: each pattern's flags per session, weighted toward recent sessions
//      (×0.7 per session back), so an old habit that stopped counts less.
//   2. Scoring: the existing LinUCB bandit (lib/rl/bandit.ts), ranked by expected reward. The player's context
//      vector is the bandit's own 24 features (lib/rl/state-builder.ts), with Monitor's
//      flags mapped onto its mistake features and completed drills raising topic skill.
//      Each arm is warm-started with one update on the "prototype" context of the
//      patterns it targets, so θ·x is high when the player looks like that pattern.
//      This is an EXPERT PRIOR, not learned from outcomes: nothing here observes whether
//      a drill helped. (The Academy's useRecommender does learn online in the browser;
//      its state is local and not an input to this pure function.)
//   3. Selection: top 2 drills not yet completed, top lesson, top scenario not played
//      most recently. Ties break by id. Every reason quotes the counts it used.
// Written by Claude (2026-12-04).
// ============================================================================

export interface CurriculumSession { scenarioId: string; endedAt: string; returnPct: number; flags: Record<string, number> }
export interface CurriculumInput { sessions: CurriculumSession[]; completedDrills: string[] }
export interface Recommendation { kind: 'drill' | 'lesson' | 'scenario'; id: string; title: string; href: string; reason: string }

/** Which Academy topics address each Monitor pattern (behavioural-finance mapping, see BIAS_TAXONOMY in coach/history.ts). */
export const PATTERN_TOPICS: Record<MonitorEventKind, Topic[]> = {
  panic_sell: ['psychology', 'risk'],
  revenge_trade: ['psychology', 'plan'],
  averaging_down: ['risk', 'trends'],
  news_reflex: ['plan', 'volume'],
  oversized_position: ['risk', 'plan'],
  overtrading: ['plan', 'backtest'],
}

/** Scenarios that put each pattern under pressure (what the day's tape does). */
export const PATTERN_SCENARIOS: Record<MonitorEventKind, string[]> = {
  panic_sell: ['ELEC-24', 'COV-20'],       // crash days: red screens all session
  averaging_down: ['COV-20', 'ELEC-24'],   // falling all day: "cheaper now" temptation
  revenge_trade: ['GME-21', 'ELEC-24'],    // violent swings produce quick losses
  overtrading: ['GME-21', 'TAX-19'],       // fast tape invites constant clicking
  news_reflex: ['TAX-19', 'ELEC-24'],      // headline-driven days
  oversized_position: ['TAX-19', 'GME-21'], // rallies tempt big bets
}

const SCENARIO_TITLES: Record<string, string> = {
  'COV-20': 'Covid Day Zero (9 Mar 2020, NSE)',
  'TAX-19': 'The Tax-Cut Rally (20 Sep 2019, NSE)',
  'ELEC-24': 'Election Shock (4 Jun 2024, NSE)',
  'GME-21': 'The GameStop Squeeze (27 Jan 2021, NYSE)',
}

/** Monitor's patterns onto the bandit's mistake features (state-builder.ts vectorize). */
const PATTERN_FEATURE: Record<MonitorEventKind, string> = {
  panic_sell: 'PANIC_SELL',
  revenge_trade: 'REVENGE_TRADE',
  oversized_position: 'OVERSIZED_POSITION',
  averaging_down: 'DISPOSITION_EFFECT',   // holding/adding to losers (Shefrin & Statman)
  news_reflex: 'NO_THESIS',               // acting before forming a reason
  overtrading: 'NO_THESIS',
}

const SLUG_BY_TOPIC: Record<Topic, string> = {
  psychology: 'market-psychology', technicals: 'technical-analysis', risk: 'risk-management', swing: 'swing-trading',
  candles: 'candlestick-patterns', trends: 'moving-averages', volume: 'volume-structure', plan: 'trading-plan',
  momentum: 'momentum-volatility', backtest: 'backtesting',
}
const TOPIC_BY_SLUG = Object.fromEntries(Object.entries(SLUG_BY_TOPIC).map(([t, s]) => [s, t])) as Record<string, Topic>

const DECAY = 0.7

export interface Weakness { kind: MonitorEventKind; weighted: number; total: number; sessions: number }

/** Recency-weighted flags per pattern, strongest first (ties: Monitor's priority order). */
export function weaknesses(sessions: readonly CurriculumSession[]): Weakness[] {
  const ordered = [...sessions].sort((a, b) => a.endedAt.localeCompare(b.endedAt))
  return EVENT_PRIORITY.map(kind => {
    let weighted = 0
    let total = 0
    let inSessions = 0
    ordered.forEach((s, i) => {
      const n = Math.max(0, Math.floor(s.flags[kind] ?? 0))
      weighted += n * DECAY ** (ordered.length - 1 - i)
      total += n
      if (n > 0) inSessions++
    })
    return { kind, weighted, total, sessions: inSessions }
  })
    .filter(w => w.total > 0)
    .sort((a, b) => b.weighted - a.weighted || EVENT_PRIORITY.indexOf(a.kind) - EVENT_PRIORITY.indexOf(b.kind))
}

function contextVector(ws: readonly Weakness[], completedDrills: readonly string[], sessionCount: number): number[] {
  const skill = Object.fromEntries(TOPICS.map(t => [t, 0.3])) as Record<Topic, number>
  for (const id of completedDrills) { const t = TOPIC_BY_SLUG[id]; if (t) skill[t] = 0.8 }
  const recentMistakes: Record<string, number> = {}
  for (const w of ws) {
    const f = PATTERN_FEATURE[w.kind]
    // vectorize() divides by 3 (or 5 for NO_THESIS): ~3 weighted flags saturates the feature.
    recentMistakes[f] = (recentMistakes[f] ?? 0) + w.weighted
  }
  const state: UserState = {
    skill,
    traits: { discipline: 0.5, composure: 0.5, patience: 0.5, informedness: 0.5 },
    recentMistakes,
    engagement: { completionRate: 0.5, avgSessionMinutes: 30, streak: Math.min(7, sessionCount) },
  }
  return vectorize(state)
}

/** The context of a player who shows only `kinds`: the prior each arm is warm-started on. */
function prototype(kinds: readonly MonitorEventKind[]): number[] {
  return contextVector(kinds.map(kind => ({ kind, weighted: 3, total: 3, sessions: 1 })), [], 1)
}

interface Arm { id: string; kind: Recommendation['kind']; targets: MonitorEventKind[]; slugOrId: string }

function arms(): Arm[] {
  const targetsOf = (t: Topic) => EVENT_PRIORITY.filter(k => PATTERN_TOPICS[k].includes(t))
  const out: Arm[] = []
  for (const t of TOPICS) {
    const slug = SLUG_BY_TOPIC[t]
    out.push({ id: slug, kind: 'drill', targets: targetsOf(t), slugOrId: slug })
    out.push({ id: `playlist:${slug}`, kind: 'lesson', targets: targetsOf(t), slugOrId: slug })
  }
  for (const sc of Object.keys(SCENARIO_TITLES)) {
    out.push({
      id: sc, kind: 'scenario',
      targets: EVENT_PRIORITY.filter(k => PATTERN_SCENARIOS[k].includes(sc)), slugOrId: sc,
    })
  }
  return out
}

/** LinUCB scores per arm id, after the deterministic expert-prior warm start. */
export function scoreArms(x: number[]): Map<string, number> {
  const all = arms()
  // One LinUCB arm per recommendation (keyed by our ids, so each scenario is its own arm).
  let bandit: BanditState = { ...initBandit(FEATURE_DIM, []), arms: Object.fromEntries(all.map(a => [a.id, initArm(FEATURE_DIM, a.id)])) }
  for (const a of all) {
    if (a.targets.length) bandit = update(bandit, a.id, prototype(a.targets), 1)
    bandit = update(bandit, a.id, prototype([]), 0.1)   // a small baseline for a clean record
  }
  // Rank by the expected reward θ·x, not the UCB: the exploration bonus only means something
  // once real outcomes update the arms, and here it would favour arms unlike the player.
  return new Map(predictAll(bandit, x).map(p => [p.actionId, p.expected]))
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function reasonFor(arm: Arm, ws: readonly Weakness[], sessions: number): string {
  const hit = ws.find(w => arm.targets.includes(w.kind))
  if (!hit) return sessions === 0 ? 'No finished sessions yet: a solid starting point.' : 'No pattern stands out in your recent sessions: this keeps the basics sharp.'
  const label = (PATTERN_LABELS[hit.kind] ?? hit.kind).toLowerCase()
  const what = arm.kind === 'scenario' ? 'This day puts that habit under pressure.' : arm.kind === 'drill' ? 'This drill practises the alternative.' : 'This lesson explains what drives it.'
  return `Monitor flagged ${label} ${plural(hit.total, 'time')} across ${plural(hit.sessions, 'session')} (of your last ${plural(sessions, 'session')}). ${what}`
}

/** The curriculum agent. Pure and deterministic. */
export function recommendNext(input: CurriculumInput): Recommendation[] {
  const sessions = input.sessions.filter(s => s && typeof s.endedAt === 'string' && s.flags && typeof s.flags === 'object')
  const completed = new Set(input.completedDrills)
  const ws = weaknesses(sessions)
  const scores = scoreArms(contextVector(ws, [...completed], sessions.length))
  const lastPlayed = [...sessions].sort((a, b) => a.endedAt.localeCompare(b.endedAt)).at(-1)?.scenarioId

  const ranked = arms()
    .map(a => ({ a, score: scores.get(a.id) ?? 0 }))
    .sort((p, q) => q.score - p.score || p.a.id.localeCompare(q.a.id))
  const pick = (kind: Recommendation['kind'], n: number, ok: (a: Arm) => boolean) => ranked.filter(r => r.a.kind === kind && ok(r.a)).slice(0, n).map(r => r.a)

  const drills = pick('drill', 2, a => !completed.has(a.id))
  const lesson = pick('lesson', 1, () => true)
  const scenario = pick('scenario', 1, a => a.id !== lastPlayed)

  return [...drills, ...lesson, ...scenario].map(a => toRecommendation(a, ws, sessions.length))
}

function toRecommendation(a: Arm, ws: readonly Weakness[], sessions: number): Recommendation {
  const playlist = PLAYLISTS.find(p => p.slug === a.slugOrId)
  if (a.kind === 'scenario') {
    return { kind: 'scenario', id: a.id, title: SCENARIO_TITLES[a.id] ?? a.id, href: `/sim/${a.id}/live`, reason: reasonFor(a, ws, sessions) }
  }
  if (a.kind === 'drill') {
    return { kind: 'drill', id: a.id, title: `${playlist?.gameTitle ?? a.id} (drill)`, href: `/academy/${a.slugOrId}?drill=1`, reason: reasonFor(a, ws, sessions) }
  }
  return { kind: 'lesson', id: a.id, title: playlist?.title ?? a.slugOrId, href: `/academy/${a.slugOrId}`, reason: reasonFor(a, ws, sessions) }
}
