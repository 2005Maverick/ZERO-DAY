'use client'

// ============================================================================
// React access to the progress record (store.ts). Every component that calls
// useProgress() sees the same data: writes go to localStorage and broadcast an
// event, so the Ledger cover, dashboard and profile update together. Signed-in
// players also get their scored server sessions merged in (RLS: own rows only).
// Written by Claude (2026-12-04).
// ============================================================================

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  loadProgress, saveProgress, emptyProgress, recordSession as rec, markCaseRead as mcr, markLessonDone as mld,
  markDrillDone as mdd, updateSettings as us, mergeServerSessions, dayOf,
  type ProgressData, type SessionRecord, type Settings,
} from './store'
import { playerStats, totalXp, levelOf, streak, recentDays } from './derive'
import { achievements, dailyChallenge } from './goals'
import { isScorecard } from '@/lib/scoring/progression'
import { DEMO_MODE } from '@/lib/auth/demo'
import { createClient } from '@/lib/supabase/client'

const EVENT = 'zdm-progress-changed'
const DAYSTART_KEY = 'zdm-progress-daystart'

function readLocal(): ProgressData {
  return typeof window === 'undefined' ? emptyProgress() : loadProgress(window.localStorage)
}

/** Counts at the start of today, so "read 2 cases today" can be judged. */
function dayStart(p: ProgressData, now: Date): { casesRead: number; drillsDone: number } {
  const day = dayOf(now)
  try {
    const saved = JSON.parse(window.localStorage.getItem(DAYSTART_KEY) ?? 'null')
    if (saved && saved.day === day && typeof saved.casesRead === 'number' && typeof saved.drillsDone === 'number') return saved
  } catch { /* rewritten below */ }
  const fresh = { day, casesRead: p.casesRead.length, drillsDone: p.drillsDone.length }
  try { window.localStorage.setItem(DAYSTART_KEY, JSON.stringify(fresh)) } catch { /* not critical */ }
  return fresh
}

/** Applies a change to the stored record and tells every mounted useProgress(). */
export function updateProgress(change: (p: ProgressData) => ProgressData): ProgressData {
  const next = change(readLocal())
  if (!saveProgress(window.localStorage, next)) console.warn('[progress] could not save to localStorage')
  window.dispatchEvent(new Event(EVENT))
  return next
}

async function fetchServerSessions(): Promise<SessionRecord[]> {
  if (DEMO_MODE) return []
  const supabase = createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth?.user) return []
  const { data, error } = await supabase.from('sessions').select('id, ended_at, result').not('result', 'is', null)
    .order('ended_at', { ascending: true }).limit(500)
  if (error) { console.warn('[progress] server sessions:', error.message); return [] }
  return ((data ?? []) as { id: string; ended_at: string | null; result: unknown }[])
    .filter(r => r.ended_at && isScorecard(r.result))
    .map(r => ({ id: r.id, ended_at: r.ended_at!, result: r.result as SessionRecord['result'], source: 'server' as const }))
}

export function useProgress() {
  const [data, setData] = useState<ProgressData>(emptyProgress)
  const [server, setServer] = useState<SessionRecord[]>([])
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const sync = () => { setData(readLocal()); setNow(new Date()) }
    sync()
    setLoaded(true)
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    let cancelled = false
    fetchServerSessions().then(s => { if (!cancelled) setServer(s) }).catch(e => console.warn('[progress]', e))
    return () => { cancelled = true; window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])

  const sessions = useMemo(() => mergeServerSessions(data, server), [data, server])
  const derived = useMemo(() => {
    const xp = totalXp(data, sessions)
    return {
      stats: playerStats(sessions),
      xp, level: levelOf(xp),
      streak: streak(data.activityDays, now),
      calendar: recentDays(data.activityDays, now, 14),
      achievements: achievements(data, sessions, now),
      challenge: loaded ? dailyChallenge(data, sessions, now, dayStart(data, now)) : null,
    }
  }, [data, sessions, now, loaded])

  const recordSession = useCallback((r: SessionRecord) => updateProgress(p => rec(p, r, new Date())), [])
  const markCaseRead = useCallback((id: string) => updateProgress(p => mcr(p, id, new Date())), [])
  const markLessonDone = useCallback((id: string) => updateProgress(p => mld(p, id, new Date())), [])
  const markDrillDone = useCallback((id: string) => updateProgress(p => mdd(p, id, new Date())), [])
  const setSettings = useCallback((patch: Partial<Settings>) => updateProgress(p => us(p, patch)), [])
  const resetAll = useCallback(() => updateProgress(() => emptyProgress()), [])

  return { loaded, data, sessions, settings: data.settings, ...derived, recordSession, markCaseRead, markLessonDone, markDrillDone, setSettings, resetAll }
}
