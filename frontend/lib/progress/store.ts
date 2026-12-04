// ============================================================================
// The player's progress record. Before this, the Ledger showed hard-coded stats
// (₹47,820, 78.2% win rate, a 7-day streak) to every user, and nothing recorded
// finished sessions outside Supabase. This store is the single local source for
// the dashboard, profile, achievements, streaks, daily challenge, Ledger cover
// and (in demo mode) /progress. Signed-in users also get their server sessions
// merged in (use-progress.tsx). Pure functions over a Storage-like object.
// Written by Claude (2026-12-04).
// ============================================================================

import type { Scorecard } from '@/lib/scoring/scorecard'
import { isScorecard } from '@/lib/scoring/progression'

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Same shape as a `sessions` row, so lib/scoring/progression works on both. */
export interface SessionRecord {
  id: string
  ended_at: string
  result: Scorecard
  /** 'local' = scored in this browser; 'server' = from Supabase */
  source: 'local' | 'server'
}

export interface Settings {
  displayName: string
  /** show my best results on the public leaderboard (signed-in only) */
  showOnLeaderboard: boolean
  defaultSpeed: 1 | 5 | 10
  /** let the Director agent add targeted pressure moments */
  directorEnabled: boolean
  reduceMotion: boolean
}

export interface ProgressData {
  v: 1
  sessions: SessionRecord[]
  casesRead: string[]
  lessonsDone: string[]
  drillsDone: string[]
  /** local calendar days (YYYY-MM-DD) with any learning activity */
  activityDays: string[]
  settings: Settings
}

export const PROGRESS_KEY = 'zdm-progress-v1'
export const MAX_SESSIONS = 500

export const DEFAULT_SETTINGS: Settings = {
  displayName: '', showOnLeaderboard: false, defaultSpeed: 5, directorEnabled: true, reduceMotion: false,
}

export function emptyProgress(): ProgressData {
  return { v: 1, sessions: [], casesRead: [], lessonsDone: [], drillsDone: [], activityDays: [], settings: { ...DEFAULT_SETTINGS } }
}

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [])

function isSessionRecord(x: unknown): x is SessionRecord {
  if (!x || typeof x !== 'object') return false
  const r = x as Partial<SessionRecord>
  return typeof r.id === 'string' && typeof r.ended_at === 'string' && !Number.isNaN(Date.parse(r.ended_at))
    && isScorecard(r.result) && (r.source === 'local' || r.source === 'server')
}

function sanitizeSettings(x: unknown): Settings {
  const s = (x && typeof x === 'object' ? x : {}) as Partial<Settings>
  return {
    displayName: typeof s.displayName === 'string' ? s.displayName.slice(0, 40) : DEFAULT_SETTINGS.displayName,
    showOnLeaderboard: typeof s.showOnLeaderboard === 'boolean' ? s.showOnLeaderboard : DEFAULT_SETTINGS.showOnLeaderboard,
    defaultSpeed: s.defaultSpeed === 1 || s.defaultSpeed === 5 || s.defaultSpeed === 10 ? s.defaultSpeed : DEFAULT_SETTINGS.defaultSpeed,
    directorEnabled: typeof s.directorEnabled === 'boolean' ? s.directorEnabled : DEFAULT_SETTINGS.directorEnabled,
    reduceMotion: typeof s.reduceMotion === 'boolean' ? s.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
  }
}

/** Reads the record; anything malformed is dropped field by field rather than wiping it all. */
export function loadProgress(store: KeyValueStore): ProgressData {
  let raw: string | null = null
  try { raw = store.getItem(PROGRESS_KEY) } catch { return emptyProgress() }
  if (!raw) return emptyProgress()
  let p: Partial<ProgressData>
  try { p = JSON.parse(raw) } catch { return emptyProgress() }
  if (!p || typeof p !== 'object' || p.v !== 1) return emptyProgress()
  return {
    v: 1,
    sessions: Array.isArray(p.sessions) ? p.sessions.filter(isSessionRecord) : [],
    casesRead: strings(p.casesRead),
    lessonsDone: strings(p.lessonsDone),
    drillsDone: strings(p.drillsDone),
    activityDays: strings(p.activityDays).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    settings: sanitizeSettings(p.settings),
  }
}

export function saveProgress(store: KeyValueStore, p: ProgressData): boolean {
  try { store.setItem(PROGRESS_KEY, JSON.stringify(p)); return true } catch { return false }
}

/** Local calendar day, YYYY-MM-DD. */
export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const addUnique = (xs: string[], x: string) => (xs.includes(x) ? xs : [...xs, x])

export function withActivity(p: ProgressData, now: Date): ProgressData {
  return { ...p, activityDays: addUnique(p.activityDays, dayOf(now)) }
}

/** Adds a scored session (idempotent by id) and marks today active. */
export function recordSession(p: ProgressData, rec: SessionRecord, now: Date): ProgressData {
  if (!isSessionRecord(rec)) throw new Error('recordSession: not a valid scored session')
  const sessions = [...p.sessions.filter(s => s.id !== rec.id), rec]
    .sort((a, b) => a.ended_at.localeCompare(b.ended_at))
    .slice(-MAX_SESSIONS)
  return withActivity({ ...p, sessions }, now)
}

/** Marks today active without recording anything else (e.g. a finished portfolio run). */
export function recordActivity(p: ProgressData, now: Date): ProgressData {
  return withActivity(p, now)
}

export function markCaseRead(p: ProgressData, id: string, now: Date): ProgressData {
  return withActivity({ ...p, casesRead: addUnique(p.casesRead, id) }, now)
}
export function markLessonDone(p: ProgressData, id: string, now: Date): ProgressData {
  return withActivity({ ...p, lessonsDone: addUnique(p.lessonsDone, id) }, now)
}
export function markDrillDone(p: ProgressData, id: string, now: Date): ProgressData {
  return withActivity({ ...p, drillsDone: addUnique(p.drillsDone, id) }, now)
}
export function updateSettings(p: ProgressData, patch: Partial<Settings>): ProgressData {
  return { ...p, settings: sanitizeSettings({ ...p.settings, ...patch }) }
}

/** Local sessions plus server sessions; a server copy wins over a local one with the same id. */
export function mergeServerSessions(p: ProgressData, server: SessionRecord[]): SessionRecord[] {
  const byId = new Map<string, SessionRecord>()
  for (const s of p.sessions) byId.set(s.id, s)
  for (const s of server.filter(isSessionRecord)) byId.set(s.id, s)
  return [...byId.values()].sort((a, b) => a.ended_at.localeCompare(b.ended_at))
}
