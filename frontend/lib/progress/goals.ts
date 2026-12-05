// ============================================================================
// Achievements and the daily challenge, both judged from the progress record.
// Each rule names a behaviour the project teaches (discipline, patience, reading
// before trading), not just profit. Pure; unit-tested in progress.test.ts.
// Written by Claude (2026-12-04).
// ============================================================================

import type { ProgressData, SessionRecord } from './store'
import { dayOf } from './store'
import { streak } from './derive'
import { SCENARIOS } from '@/lib/engine/scenarios'

export interface Achievement {
  id: string
  title: string
  description: string
  /** progress toward it, 0..1 */
  progress: (p: ProgressData, sessions: readonly SessionRecord[], today: Date) => number
}

const frac = (n: number, of: number) => Math.max(0, Math.min(1, n / of))
const ordersOf = (s: SessionRecord) => s.result.behaviour.acceptedOrders
const flagged = (s: SessionRecord, kind: string) => (s.result.behaviour.events as Record<string, number>)[kind] ?? 0
const exchangeOf = (scenarioId: string) => SCENARIOS[scenarioId]?.market.exchange

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-bell', title: 'First Bell', description: 'Trade a session all the way to the closing bell.',
    progress: (_p, s) => frac(s.filter(x => x.result.reachedClose).length, 1) },
  { id: 'clean-sheet', title: 'Clean Sheet', description: 'Finish a session with at least 3 orders and none flagged by the Monitor.',
    progress: (_p, s) => frac(s.filter(x => ordersOf(x) >= 3 && x.result.behaviour.flaggedOrders === 0).length, 1) },
  { id: 'beat-the-market', title: 'Beat the Market', description: 'Finish ahead of buy-and-hold on the same day.',
    progress: (_p, s) => frac(s.filter(x => x.result.vsBuyAndHoldPts > 0).length, 1) },
  { id: 'capital-preserved', title: 'Capital Preserved', description: 'End a crash day (COV-20) without losing money.',
    progress: (_p, s) => frac(s.filter(x => x.result.scenarioId === 'COV-20' && x.result.financial.returnPct >= 0 && x.result.reachedClose).length, 1) },
  { id: 'steady-hands', title: 'Steady Hands', description: 'Three sessions in a row with no panic sell.',
    progress: (_p, s) => {
      let best = 0, run = 0
      for (const x of s) { run = flagged(x, 'panic_sell') === 0 && ordersOf(x) > 0 ? run + 1 : 0; best = Math.max(best, run) }
      return frac(best, 3)
    } },
  { id: 'globe-trotter', title: 'Globe Trotter', description: 'Trade on two different exchanges.',
    progress: (_p, s) => frac(new Set(s.map(x => exchangeOf(x.result.scenarioId)).filter(Boolean)).size, 2) },
  { id: 'historian', title: 'Historian', description: 'Play every playable scenario at least once.',
    progress: (_p, s) => frac(new Set(s.map(x => x.result.scenarioId).filter(id => id in SCENARIOS)).size, Object.keys(SCENARIOS).length) },
  { id: 'scholar', title: 'Scholar', description: 'Read 5 Ledger cases.',
    progress: p => frac(p.casesRead.length, 5) },
  { id: 'drilled', title: 'Drilled', description: 'Complete 5 Academy drills.',
    progress: p => frac(p.drillsDone.length, 5) },
  { id: 'week-streak', title: 'Seven Days', description: 'Practise 7 days in a row.',
    progress: (p, _s, today) => frac(streak(p.activityDays, today), 7) },
]

export function achievements(p: ProgressData, sessions: readonly SessionRecord[], today: Date) {
  return ACHIEVEMENTS.map(a => {
    const progress = a.progress(p, sessions, today)
    return { id: a.id, title: a.title, description: a.description, progress, unlocked: progress >= 1 }
  })
}

// ─── Daily challenge ────────────────────────────────────────

export interface Challenge {
  id: string
  title: string
  description: string
  href: string
  /** done today? judged only from today's activity */
  done: (p: ProgressData, todaysSessions: readonly SessionRecord[], before: { casesRead: number; drillsDone: number }) => boolean
}

const CHALLENGES: Challenge[] = [
  { id: 'disciplined-day', title: 'A disciplined day', description: 'Finish a session with at least 3 orders and a discipline score of 80 or more.', href: '/scenarios',
    done: (_p, t) => t.some(s => ordersOf(s) >= 3 && (s.result.behaviour.disciplineScore ?? 0) >= 80) },
  { id: 'beat-hold', title: 'Beat buy-and-hold', description: 'Finish any session ahead of buy-and-hold.', href: '/scenarios',
    done: (_p, t) => t.some(s => s.result.vsBuyAndHoldPts > 0) },
  { id: 'to-the-bell', title: 'All the way to the bell', description: 'Play one session to the closing bell without forfeiting.', href: '/scenarios',
    done: (_p, t) => t.some(s => s.result.reachedClose) },
  { id: 'no-panic', title: 'No panic', description: 'Trade a crash day (COV-20) with no panic-sell flag.', href: '/sim/COV-20/live',
    done: (_p, t) => t.some(s => s.result.scenarioId === 'COV-20' && ordersOf(s) > 0 && flagged(s, 'panic_sell') === 0) },
  { id: 'read-two', title: 'Read the history', description: 'Read 2 Ledger cases today.', href: '/ledger',
    done: (p, _t, before) => p.casesRead.length - before.casesRead >= 2 },
  { id: 'drill', title: 'One drill', description: 'Complete an Academy drill today.', href: '/academy',
    done: (p, _t, before) => p.drillsDone.length - before.drillsDone >= 1 },
]

/** FNV-1a: a stable index for the day, the same for every player. */
function hashDay(day: string): number {
  let h = 2166136261
  for (let i = 0; i < day.length; i++) { h ^= day.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

export function challengeFor(day: string): Challenge {
  return CHALLENGES[hashDay(day) % CHALLENGES.length]
}

/** Counts at the start of `day` are stored by the caller (use-progress) so "today" can be measured. */
export function dailyChallenge(p: ProgressData, sessions: readonly SessionRecord[], today: Date, startOfDay: { casesRead: number; drillsDone: number }) {
  const day = dayOf(today)
  const c = challengeFor(day)
  const todays = sessions.filter(s => dayOf(new Date(s.ended_at)) === day)
  return { day, id: c.id, title: c.title, description: c.description, href: c.href, done: c.done(p, todays, startOfDay) }
}

export const ALL_CHALLENGE_IDS = CHALLENGES.map(c => c.id)
