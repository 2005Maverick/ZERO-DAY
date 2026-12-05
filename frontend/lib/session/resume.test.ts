import { describe, it, expect } from 'vitest'
import { saveResume, loadResume, clearResume, restoreSession, resumeKey, RESUME_MAX_AGE_MS, type KeyValueStore } from './resume'
import { withJournal, emptyJournal, type Journaled } from './journal'
import { reducer, initialState, type Action } from '@/lib/engine/live-reducer'
import { createActionSync } from './sync'
import type { LiveSessionState } from '@/types/live'

const mem = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: k => void data.delete(k) }
}
const jr = withJournal(reducer)
function play(actions: (Action | number)[]): Journaled<LiveSessionState, Action> {
  let j = emptyJournal<LiveSessionState, Action>(initialState('COV-20'))
  for (const a of actions) {
    if (typeof a === 'number') for (let i = 0; i < a; i++) j = jr(j, { type: 'TICK' })
    else j = jr(j, a)
  }
  return j
}
const buy = (symbol: string, quantity: number): Action =>
  ({ type: 'PLACE_ORDER', order: { symbol, side: 'BUY', type: 'MARKET', validity: 'DAY', quantity } as never })

describe('resume after refresh', () => {
  it('restores the exact state at the saved minute, paused', () => {
    const j = play([{ type: 'START' }, 12, buy('TCS', 3), 40, buy('TITAN', 2), 33])
    const store = mem()
    saveResume(store, { scenarioId: 'COV-20', minute: j.live.currentMinute, entries: j.entries, savedAt: 1000 })
    const snap = loadResume(store, 'COV-20', 2000)!
    const r = restoreSession(snap)!
    expect(r.state.currentMinute).toBe(85)
    expect(r.state.status).toBe('PAUSED')
    expect({ ...r.state, status: 'LIVE' }).toEqual(j.live)
    expect(r.entries.at(-1)).toEqual({ seq: j.entries.length, simMinute: 85, action: { type: 'PAUSE' } })
  })

  it('does not offer a finished, stale, foreign or corrupt session', () => {
    const store = mem()
    const done = play([{ type: 'START' }, 10, { type: 'END' }])
    saveResume(store, { scenarioId: 'COV-20', minute: 10, entries: done.entries, savedAt: 0 })
    expect(restoreSession(loadResume(store, 'COV-20', 1)!)).toBeNull()

    saveResume(store, { scenarioId: 'COV-20', minute: 3, entries: play([{ type: 'START' }, 3]).entries, savedAt: 0 })
    expect(loadResume(store, 'COV-20', RESUME_MAX_AGE_MS + 1)).toBeNull()
    expect(store.data.has(resumeKey('COV-20'))).toBe(false)

    store.setItem(resumeKey('COV-20'), '{not json')
    expect(loadResume(store, 'COV-20', 0)).toBeNull()
    store.setItem(resumeKey('COV-20'), JSON.stringify({ v: 1, scenarioId: 'GME-21', minute: 1, entries: [], savedAt: 0 }))
    expect(loadResume(store, 'COV-20', 0)).toBeNull()
    store.setItem(resumeKey('COV-20'), JSON.stringify({ v: 1, scenarioId: 'COV-20', minute: 1, savedAt: 0, entries: [{ seq: 5, simMinute: 0, action: { type: 'START' } }] }))
    expect(loadResume(store, 'COV-20', 0)).toBeNull()
  })

  it('rejects a tampered log that cannot replay', () => {
    const j = play([{ type: 'START' }, 5, buy('TCS', 1)])
    const bad = j.entries.map(e => e.seq === 1 ? { ...e, simMinute: 999 } : e)
    expect(restoreSession({ v: 1, scenarioId: 'COV-20', minute: 5, entries: bad, savedAt: 0 })).toBeNull()
  })

  it('clearResume removes it', () => {
    const store = mem()
    saveResume(store, { scenarioId: 'COV-20', minute: 0, entries: play([{ type: 'START' }]).entries, savedAt: 0 })
    clearResume(store, 'COV-20')
    expect(loadResume(store, 'COV-20', 0)).toBeNull()
  })

  it('sync continues the same server session from its last confirmed seq', async () => {
    const rows: { seq: number }[] = [{ seq: 0 }, { seq: 1 }, { seq: 2 }]
    let started = 0
    const sync = createActionSync<Action>({
      resumeSessionId: 'old-session',
      transport: {
        async startSession() { started++; return { id: 'new' } },
        async insert(r) { rows.push(...r.map(x => ({ seq: x.seq }))); return null },
        async lastSeq() { return rows.length - 1 },
        async endSession() { return null },
      },
    })
    const j = play([{ type: 'START' }, 2, buy('TCS', 1), 3, buy('TITAN', 1), { type: 'PAUSE' }])
    sync.update(j.entries)
    await sync.end()
    expect(started).toBe(0)
    expect(sync.sessionId()).toBe('old-session')
    expect(rows.map(r => r.seq)).toEqual([0, 1, 2, 3])
  })
})
