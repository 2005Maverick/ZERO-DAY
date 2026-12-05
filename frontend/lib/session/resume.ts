// ============================================================================
// Resume after refresh (roadmap 3.3 "deferred", viva Q39). A refresh used to
// lose the session. The journal is the source of truth (ADR-005), so saving it
// locally is enough: on reload the engine replays it to the saved minute and the
// session continues paused. The server copy is unaffected: sync resumes the same
// server session from its last confirmed seq (sync.ts `resumeSessionId`).
// Pure functions over a Storage-like object, unit-tested in resume.test.ts.
// Written by Claude (2026-12-04).
// ============================================================================

import type { JournalEntry } from './journal'
import { replay } from './replay'
import { reducer, initialState, type Action } from '@/lib/engine/live-reducer'
import type { LiveSessionState } from '@/types/live'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ResumeSnapshot {
  v: 1
  scenarioId: string
  /** engine minute when saved (TICKs after the last action are regenerated up to here) */
  minute: number
  entries: JournalEntry<Action>[]
  savedAt: number
  /** server session id, when the session was being synced */
  sessionId?: string | null
}

/** A saved session older than this is not offered back. */
export const RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000

export const resumeKey = (scenarioId: string) => `zdm-live-resume:${scenarioId}`

export function saveResume(store: KeyValueStore, snap: Omit<ResumeSnapshot, 'v'>): void {
  try {
    store.setItem(resumeKey(snap.scenarioId), JSON.stringify({ v: 1, ...snap }))
  } catch {
    // Storage full or blocked: resume is a convenience, the session itself is unaffected.
  }
}

export function clearResume(store: KeyValueStore, scenarioId: string): void {
  try { store.removeItem(resumeKey(scenarioId)) } catch { /* see saveResume */ }
}

function isSnapshot(x: unknown, scenarioId: string): x is ResumeSnapshot {
  if (!x || typeof x !== 'object') return false
  const s = x as Partial<ResumeSnapshot>
  return s.v === 1 && s.scenarioId === scenarioId && typeof s.minute === 'number' && Number.isFinite(s.minute)
    && typeof s.savedAt === 'number' && Array.isArray(s.entries)
    && s.entries.every((e, i) => e && e.seq === i && typeof e.simMinute === 'number' && e.action && typeof e.action.type === 'string')
}

/** The saved session for this scenario, if it is valid, recent and unfinished. Bad data is cleared. */
export function loadResume(store: KeyValueStore, scenarioId: string, now: number): ResumeSnapshot | null {
  let raw: string | null = null
  try { raw = store.getItem(resumeKey(scenarioId)) } catch { return null }
  if (!raw) return null
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { clearResume(store, scenarioId); return null }
  if (!isSnapshot(parsed, scenarioId) || now - parsed.savedAt > RESUME_MAX_AGE_MS || parsed.entries.length === 0) {
    clearResume(store, scenarioId)
    return null
  }
  return parsed
}

export interface Restored {
  state: LiveSessionState
  entries: JournalEntry<Action>[]
}

/**
 * Rebuilds the session from a snapshot, paused. Returns null if the log does not
 * replay (e.g. saved by an older engine) or the session had already ended.
 */
export function restoreSession(snap: ResumeSnapshot): Restored | null {
  try {
    const engine = { reducer, initialState: () => initialState(snap.scenarioId), tick: { type: 'TICK' } as Action }
    const state = replay(engine, snap.entries, { untilMinute: snap.minute })
    if (state.status === 'CLOSED' || snap.entries.some(e => e.action.type === 'END')) return null
    if (state.status !== 'LIVE') return { state, entries: snap.entries }
    const pause: JournalEntry<Action> = { seq: snap.entries.length, simMinute: state.currentMinute, action: { type: 'PAUSE' } }
    return { state: reducer(state, pause.action), entries: [...snap.entries, pause] }
  } catch {
    return null
  }
}
