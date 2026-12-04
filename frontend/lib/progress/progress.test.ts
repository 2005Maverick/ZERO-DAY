import { describe, it, expect } from 'vitest'
import {
  emptyProgress, loadProgress, saveProgress, recordSession, markCaseRead, markDrillDone, updateSettings,
  mergeServerSessions, dayOf, PROGRESS_KEY, type KeyValueStore, type SessionRecord,
} from './store'
import { playerStats, totalXp, levelOf, streak, recentDays, sessionXp } from './derive'
import { achievements, challengeFor, dailyChallenge, ALL_CHALLENGE_IDS } from './goals'
import { scorecard } from '@/lib/scoring/scorecard'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { withJournal, emptyJournal } from '@/lib/session/journal'
import { reducer, initialState, getPriceAtMinute, type Action } from '@/lib/engine/live-reducer'

const mem = (): KeyValueStore => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) } }
const jr = withJournal(reducer)
const order = (symbol: string, side: 'BUY' | 'SELL', quantity: number): Action =>
  ({ type: 'PLACE_ORDER', order: { symbol, side, type: 'MARKET', validity: 'DAY', quantity } as never })

/** Plays a real session through the engine and scores it like the server does. */
function played(id: string, endedAt: string, script: (Action | number)[], scenario = 'COV-20'): SessionRecord {
  let j = emptyJournal<ReturnType<typeof initialState>, Action>(initialState(scenario))
  for (const a of [{ type: 'START' } as Action, ...script]) {
    if (typeof a === 'number') for (let i = 0; i < a; i++) j = jr(j, { type: 'TICK' })
    else j = jr(j, a)
  }
  return { id, ended_at: endedAt, result: scorecard(j.entries, SCENARIOS[scenario].dataset), source: 'local' }
}

const idle = (id: string, at: string) => played(id, at, [5])                      // no orders → to the bell
const trader = (id: string, at: string) => played(id, at, [5, order('TCS', 'BUY', 5), 10, order('TCS', 'SELL', 5), 10, order('TITAN', 'BUY', 2)])

describe('progress store', () => {
  it('round-trips and survives corrupt or partial data', () => {
    const s = mem()
    let p = recordSession(emptyProgress(), idle('a', '2026-12-01T10:00:00Z'), new Date(2026, 11, 1))
    p = markCaseRead(p, 'case-1', new Date(2026, 11, 2))
    expect(saveProgress(s, p)).toBe(true)
    expect(loadProgress(s)).toEqual(p)

    s.setItem(PROGRESS_KEY, '{broken')
    expect(loadProgress(s)).toEqual(emptyProgress())
    s.setItem(PROGRESS_KEY, JSON.stringify({ v: 1, sessions: [{ id: 1 }, p.sessions[0]], casesRead: ['x', 3], settings: { defaultSpeed: 7, displayName: 'A'.repeat(99) } }))
    const q = loadProgress(s)
    expect(q.sessions).toHaveLength(1)
    expect(q.casesRead).toEqual(['x'])
    expect(q.settings.defaultSpeed).toBe(5)
    expect(q.settings.displayName).toHaveLength(40)
  })

  it('recordSession is idempotent and rejects junk', () => {
    const r = idle('a', '2026-12-01T10:00:00Z')
    let p = recordSession(emptyProgress(), r, new Date())
    p = recordSession(p, r, new Date())
    expect(p.sessions).toHaveLength(1)
    expect(() => recordSession(p, { ...r, result: {} } as never, new Date())).toThrow()
  })

  it('server sessions are merged in, the server copy winning', () => {
    const local = idle('same', '2026-12-01T10:00:00Z')
    const p = recordSession(emptyProgress(), local, new Date())
    const server = { ...trader('same', '2026-12-01T10:00:00Z'), source: 'server' as const }
    const merged = mergeServerSessions(p, [server, idle('other', '2026-11-30T10:00:00Z')])
    expect(merged.map(s => s.id)).toEqual(['other', 'same'])
    expect(merged[1].source).toBe('server')
  })

  it('settings are validated', () => {
    const p = updateSettings(emptyProgress(), { defaultSpeed: 10, showOnLeaderboard: true, displayName: 'Ana' })
    expect(p.settings).toMatchObject({ defaultSpeed: 10, showOnLeaderboard: true, displayName: 'Ana' })
    expect(updateSettings(p, { defaultSpeed: 3 as never }).settings.defaultSpeed).toBe(5)
  })
})

describe('derived stats come from real scored sessions (no invented numbers)', () => {
  const a = trader('a', '2026-12-01T10:00:00Z'), b = idle('b', '2026-12-02T10:00:00Z')
  it('stats', () => {
    const st = playerStats([a, b])
    expect(st.sessions).toBe(2)
    expect(st.totalReturnPct).toBeCloseTo(a.result.financial.returnPct + b.result.financial.returnPct, 1)
    expect(st.avgDiscipline).toBe(a.result.behaviour.disciplineScore)     // b has no orders, so it isn't judged
    expect(st.scenariosPlayed).toEqual(['COV-20'])
    expect(playerStats([])).toMatchObject({ sessions: 0, bestReturnPct: null, profitableSessionPct: null, avgDiscipline: null })
  })
  it('xp and levels', () => {
    let p = recordSession(emptyProgress(), a, new Date())
    p = markDrillDone(markCaseRead(p, 'c', new Date()), 'd', new Date())
    expect(totalXp(p, p.sessions)).toBe(sessionXp(a) + 20 + 30)
    expect(levelOf(0)).toEqual({ level: 1, current: 0, next: 250 })
    expect(levelOf(250).level).toBe(2)
    expect(levelOf(749).level).toBe(2)
    expect(levelOf(750).level).toBe(3)
  })
})

describe('streak', () => {
  const today = new Date(2026, 11, 4)
  it('counts consecutive days ending today or yesterday', () => {
    expect(streak(['2026-12-04', '2026-12-03', '2026-12-02', '2026-11-30'], today)).toBe(3)
    expect(streak(['2026-12-03', '2026-12-02'], today)).toBe(2)
    expect(streak(['2026-12-02'], today)).toBe(0)
    expect(streak([], today)).toBe(0)
  })
  it('crosses month boundaries', () => {
    expect(streak(['2026-12-01', '2026-11-30', '2026-11-29'], new Date(2026, 11, 1))).toBe(3)
  })
  it('calendar', () => {
    const cal = recentDays(['2026-12-04', '2026-12-01'], today, 5)
    expect(cal.map(d => d.day)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
    expect(cal.map(d => d.active)).toEqual([false, true, false, false, true])
  })
})

describe('achievements and daily challenge', () => {
  it('nothing is unlocked for a new player', () => {
    expect(achievements(emptyProgress(), [], new Date()).every(a => !a.unlocked && a.progress === 0)).toBe(true)
  })
  it('first bell unlocks after a full session; scholar tracks reading', () => {
    let p = recordSession(emptyProgress(), idle('a', '2026-12-01T10:00:00Z'), new Date())
    for (const c of ['1', '2', '3']) p = markCaseRead(p, c, new Date())
    const got = Object.fromEntries(achievements(p, p.sessions, new Date()).map(a => [a.id, a]))
    expect(got['first-bell'].unlocked).toBe(true)
    expect(got['scholar'].progress).toBeCloseTo(0.6)
    expect(got['globe-trotter'].progress).toBeCloseTo(0.5)
  })
  it('the challenge is the same for everyone on a day and covers all kinds over time', () => {
    expect(challengeFor('2026-12-04').id).toBe(challengeFor('2026-12-04').id)
    const seen = new Set<string>()
    for (let d = 1; d <= 120; d++) seen.add(challengeFor(dayOf(new Date(2026, 0, d))).id)
    expect([...seen].sort()).toEqual([...ALL_CHALLENGE_IDS].sort())
  })
  it('a challenge is judged on today only', () => {
    const today = new Date(2026, 11, 4, 12)
    const p = markCaseRead(markCaseRead(emptyProgress(), 'x', today), 'y', today)
    const c = dailyChallenge(p, [], today, { casesRead: 0, drillsDone: 0 })
    if (c.id === 'read-two') expect(c.done).toBe(true)
    const yesterdayOnly = dailyChallenge(p, [], today, { casesRead: 2, drillsDone: 0 })
    if (yesterdayOnly.id === 'read-two') expect(yesterdayOnly.done).toBe(false)
  })
})

it('fixture sanity: the trader session really traded', () => {
  const t = trader('t', '2026-12-01T10:00:00Z')
  expect(t.result.behaviour.acceptedOrders).toBe(3)
  expect(getPriceAtMinute('TCS', 5, 'COV-20')).toBeGreaterThan(0)
})
