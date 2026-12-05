// ============================================================================
// Everything the UI shows about a player, DERIVED from the progress record
// (store.ts): stats, XP/level, streak, achievements and the daily challenge.
// Nothing here is stored, so it can't drift from the sessions it summarises.
// Pure and deterministic; unit-tested in progress.test.ts.
// Written by Claude (2026-12-04).
// ============================================================================

import type { ProgressData, SessionRecord } from './store'
import { dayOf } from './store'

export interface PlayerStats {
  sessions: number
  /** sum of session P&L in % points (each session starts from the same 1,00,000 / 100,000) */
  totalReturnPct: number
  bestReturnPct: number | null
  /** % of sessions that ended above their starting cash; null with no sessions */
  profitableSessionPct: number | null
  /** % of sessions that beat buy-and-hold; null with no sessions */
  beatMarketPct: number | null
  /** mean discipline score over sessions with orders; null if none */
  avgDiscipline: number | null
  flags: Record<string, number>
  scenariosPlayed: string[]
}

const r1 = (n: number) => Math.round(n * 10) / 10
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export function playerStats(sessions: readonly SessionRecord[]): PlayerStats {
  const rets = sessions.map(s => s.result.financial.returnPct)
  const disc = sessions.map(s => s.result.behaviour.disciplineScore).filter((d): d is number => d !== null)
  const flags: Record<string, number> = {}
  for (const s of sessions) for (const [k, n] of Object.entries(s.result.behaviour.events)) flags[k] = (flags[k] ?? 0) + n
  const pct = (n: number) => (sessions.length ? r1((100 * n) / sessions.length) : null)
  const avg = mean(disc)
  return {
    sessions: sessions.length,
    totalReturnPct: r1(rets.reduce((a, b) => a + b, 0)),
    bestReturnPct: rets.length ? r1(Math.max(...rets)) : null,
    profitableSessionPct: pct(rets.filter(r => r > 0).length),
    beatMarketPct: pct(sessions.filter(s => s.result.vsBuyAndHoldPts > 0).length),
    avgDiscipline: avg === null ? null : Math.round(avg),
    flags,
    scenariosPlayed: [...new Set(sessions.map(s => s.result.scenarioId))].sort(),
  }
}

// ─── XP and level ───────────────────────────────────────────
// Points reward learning behaviour, not just profit: finishing a session, trading
// with discipline and beating buy-and-hold all count; so do reading and drills.
export const XP = { session: 100, reachedClose: 50, perDisciplinePoint: 1, beatMarket: 75, caseRead: 20, lesson: 40, drill: 30 } as const

export function sessionXp(s: SessionRecord): number {
  const r = s.result
  return XP.session + (r.reachedClose ? XP.reachedClose : 0)
    + Math.round((r.behaviour.disciplineScore ?? 0) * XP.perDisciplinePoint)
    + (r.vsBuyAndHoldPts > 0 ? XP.beatMarket : 0)
}

export function totalXp(p: ProgressData, sessions: readonly SessionRecord[]): number {
  return sessions.reduce((a, s) => a + sessionXp(s), 0)
    + p.casesRead.length * XP.caseRead + p.lessonsDone.length * XP.lesson + p.drillsDone.length * XP.drill
}

/** Level n needs 250·n(n−1)/2 XP: 0, 250, 750, 1500, … (each level a little further). */
export function levelOf(xp: number): { level: number; current: number; next: number } {
  let level = 1
  while (250 * (level * (level + 1)) / 2 <= xp) level++
  return { level, current: 250 * ((level - 1) * level) / 2, next: 250 * (level * (level + 1)) / 2 }
}

// ─── Streak ─────────────────────────────────────────────────

/** Consecutive active days ending today (or yesterday, so a streak isn't lost before today's practice). */
export function streak(activityDays: readonly string[], today: Date): number {
  const days = new Set(activityDays)
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (!days.has(dayOf(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(dayOf(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

/** The last `n` days (oldest first) with whether each was active: the streak calendar. */
export function recentDays(activityDays: readonly string[], today: Date, n = 14): { day: string; active: boolean }[] {
  const days = new Set(activityDays)
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (n - 1 - i))
    return { day: dayOf(d), active: days.has(dayOf(d)) }
  })
}
