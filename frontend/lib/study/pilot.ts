// ============================================================================
// SIMULATED pilot of the 5.4 study. NOT evidence about people.
//
// What it is: bots with behavioural tendencies (oversizing, panic selling,
// averaging down, reacting to news, overtrading) play the real scenarios through
// the real engine; the real Monitor and scorecard judge them; between sessions
// each bot's tendencies shrink by a practice rate, and coached bots also shrink
// the tendencies the coach flagged. The coaching effect is an ASSUMPTION fed in
// (`coachEffect`), so the pilot can only show:
//   1. the whole pipeline works end to end (sessions → scorecards → per-person
//      slopes → Mann–Whitney → verdict), on data shaped like the real thing;
//   2. a simulation-based power estimate: how many people per arm the study
//      needs IF the coach has an effect of a given size.
// Deterministic (seeded). Written by Claude (2026-12-04).
// ============================================================================

import { reducer, initialState, getPriceAtMinute, sessionMinutesOf, symbolsOf, type Action } from '@/lib/engine/live-reducer'
import { withJournal, emptyJournal } from '@/lib/session/journal'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { behaviourMetrics } from '@/lib/scoring/scorecard'
import { monitorSession } from '@/lib/monitor/monitor'
import type { LiveSessionState } from '@/types/live'
import type { StudyCondition } from './condition'
import { participantSlopes, compareArms, type StudyRow, type ArmComparison } from './analysis'

export type Tendency = 'oversize' | 'panic' | 'averageDown' | 'newsReflex' | 'overtrade'
export type Tendencies = Record<Tendency, number>

const KIND_TO_TENDENCY: Record<string, Tendency> = {
  oversized_position: 'oversize', panic_sell: 'panic', averaging_down: 'averageDown', news_reflex: 'newsReflex', overtrading: 'overtrade',
}

export interface PilotConfig {
  perArm: number
  sessionsEach: number
  arms: StudyCondition[]
  /** fraction by which a flagged tendency shrinks after a COACHED session (assumption) */
  coachEffect: number
  /** pause-only arm: fraction of the coach effect from thinking time alone (assumption) */
  pauseShare: number
  /** fraction every tendency shrinks per session from practice alone (both arms) */
  practiceRate: number
  scenarios: string[]
  seed: number
}

export const DEFAULT_PILOT: PilotConfig = {
  perArm: 12, sessionsEach: 4, arms: ['coached', 'control'], coachEffect: 0.35, pauseShare: 0.4, practiceRate: 0.05,
  scenarios: ['COV-20', 'TAX-19', 'ELEC-24', 'GME-21'], seed: 20261204,
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}

const jr = withJournal(reducer)

/** One bot session through the real engine. Returns the journal. */
export function botSession(scenarioId: string, t: Tendencies, rand: () => number) {
  let j = jr(emptyJournal<LiveSessionState, Action>(initialState(scenarioId)), { type: 'START' })
  const syms = symbolsOf(scenarioId)
  const news = SCENARIOS[scenarioId].dataset.news
  const end = sessionMinutesOf(scenarioId) - 1
  const order = (symbol: string, side: 'BUY' | 'SELL', quantity: number) => {
    if (quantity > 0) j = jr(j, { type: 'PLACE_ORDER', order: { symbol, side, type: 'MARKET', validity: 'DAY', quantity } as never })
  }
  const equity = () => j.live.cash + Object.values(j.live.positions).reduce((a, p) => a + p.qty * getPriceAtMinute(p.symbol, j.live.currentMinute, scenarioId), 0)
  let burst = 0
  while (j.live.currentMinute < end && j.live.status !== 'CLOSED') {
    j = jr(j, { type: 'TICK' })
    const m = j.live.currentMinute
    const sym = syms[Math.floor(rand() * syms.length)]
    const px = getPriceAtMinute(sym, m, scenarioId)
    if (px <= 0) continue
    const headline = news.some(n => n.fireAt === m)
    const held = j.live.positions[sym]
    const underwater = held && px <= held.avgPrice * 0.98
    const red = px <= SCENARIOS[scenarioId].dataset.timeline[sym].prevClose * 0.95
    let act = rand() < 0.012
    if (headline && rand() < t.newsReflex) act = true
    if (burst > 0) { act = true; burst-- } else if (rand() < t.overtrade * 0.02) burst = 5
    if (!act) continue
    if (held && underwater && red && rand() < t.panic) { order(sym, 'SELL', held.qty); continue }
    if (held && underwater && rand() < t.averageDown) { order(sym, 'BUY', Math.floor((0.08 * equity()) / px)); continue }
    if (held && rand() < 0.35) { order(sym, 'SELL', Math.max(1, Math.floor(held.qty / 2))); continue }
    const share = rand() < t.oversize ? 0.33 : 0.08
    const qty = Math.floor(Math.min(share * equity(), j.live.cash * 0.95) / px)
    order(sym, 'BUY', qty)
  }
  return j
}

export interface PilotResult {
  config: PilotConfig
  rows: StudyRow[]
  comparisons: ArmComparison[]
}

export function runPilot(cfg: PilotConfig = DEFAULT_PILOT): PilotResult {
  const rand = rng(cfg.seed)
  const rows: StudyRow[] = []
  for (const arm of cfg.arms) {
    for (let p = 0; p < cfg.perArm; p++) {
      const userId = `sim-${arm}-${String(p).padStart(3, '0')}`
      const t: Tendencies = { oversize: 0.2 + 0.5 * rand(), panic: 0.2 + 0.6 * rand(), averageDown: 0.2 + 0.5 * rand(), newsReflex: 0.2 + 0.6 * rand(), overtrade: 0.1 + 0.4 * rand() }
      for (let k = 0; k < cfg.sessionsEach; k++) {
        const scenarioId = cfg.scenarios[(p + k) % cfg.scenarios.length]   // rotate days so it isn't memorising one
        const j = botSession(scenarioId, t, rand)
        const dataset = SCENARIOS[scenarioId].dataset
        const events = monitorSession(j.entries, dataset)
        const b = behaviourMetrics(j.entries, j.live, dataset)
        rows.push({ userId, condition: arm, endedAt: `2026-12-${String(k + 1).padStart(2, '0')}T12:00:00Z`, flaggedPer10: b.flaggedPer10 })
        // Learning between sessions (the assumption under test).
        const flagged = new Set(events.map(e => KIND_TO_TENDENCY[e.kind]).filter(Boolean))
        const coachShrink = arm === 'coached' ? cfg.coachEffect : arm === 'pause_only' ? cfg.coachEffect * cfg.pauseShare : 0
        for (const key of Object.keys(t) as Tendency[]) {
          t[key] *= 1 - cfg.practiceRate
          if (flagged.has(key)) t[key] *= 1 - coachShrink
        }
      }
    }
  }
  const slopes = participantSlopes(rows)
  const comparisons = cfg.arms.filter(a => a !== 'coached').map(a => compareArms(slopes, a))
  return { config: cfg, rows, comparisons }
}

/** Share of simulated studies that detect the (assumed) effect at α = 0.05. */
export function simulatedPower(perArm: number, reps: number, base: Partial<PilotConfig> = {}): number {
  let hits = 0
  for (let r = 0; r < reps; r++) {
    const res = runPilot({ ...DEFAULT_PILOT, ...base, perArm, seed: 1000 + r * 7919 })
    const t = res.comparisons[0]?.test
    if (t && t.pLess < 0.05) hits++
  }
  return hits / reps
}
