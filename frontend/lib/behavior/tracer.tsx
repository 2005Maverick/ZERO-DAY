'use client'

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import type { TraceEvent, EventKind } from './types'

const STORAGE_KEY = 'zdm-trace'

interface TraceState {
  sessionId: string
  startedAt: number
  events: TraceEvent[]
}

interface TracerContextValue {
  sessionId: string
  events: TraceEvent[]
  track: (kind: EventKind, simMinute: number, data?: Record<string, unknown>) => void
  reset: () => void
  load: () => TraceState | null
}

const TracerContext = createContext<TracerContextValue | null>(null)

function readPersisted(): TraceState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as TraceState
    if (!parsed.sessionId || !Array.isArray(parsed.events)) return null
    return parsed
  } catch {
    return null
  }
}

function persist(state: TraceState): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage full or disabled — silently degrade
  }
}

export function TracerProvider({ children }: { children: ReactNode }) {
  // Always start a fresh session on provider mount; previous session can be
  // recovered via load() (used by the debrief page).
  const [sessionId] = useState(() => `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`)
  const startedAtRef = useRef(Date.now())
  const [events, setEvents] = useState<TraceEvent[]>([])

  // Events live in a ref and are written to localStorage INSIDE track(), not in an
  // effect after the next render. The effect version raced the session end: the
  // per-day copy for the debrief was taken before 'session_end' reached storage, so
  // the debrief fell back to the starting cash and said "+₹0" (live test 2026-12-05).
  // An empty fresh session is never written (it would overwrite the previous trace).
  const eventsRef = useRef<TraceEvent[]>([])

  const track = useCallback((kind: EventKind, simMinute: number, data?: Record<string, unknown>) => {
    const event: TraceEvent = {
      t: Date.now(),
      simMinute,
      kind,
      ...(data ? { data } : {}),
    }
    const next = [...eventsRef.current, event]
    eventsRef.current = next
    recordTrace({ sessionId, startedAt: startedAtRef.current, events: next })
    setEvents(next)
  }, [sessionId])
  const reset = useCallback(() => {
    eventsRef.current = []
    setEvents([])
    if (typeof window !== 'undefined') {
      try { localStorage.removeItem(STORAGE_KEY) } catch {}
    }
  }, [])

  const load = useCallback(() => readPersisted(), [])

  return (
    <TracerContext.Provider value={{ sessionId, events, track, reset, load }}>
      {children}
    </TracerContext.Provider>
  )
}

export function useTracer(): TracerContextValue {
  const ctx = useContext(TracerContext)
  if (!ctx) throw new Error('useTracer must be used inside TracerProvider')
  return ctx
}

const scenarioKey = (scenarioId: string) => `${STORAGE_KEY}:${scenarioId}`

/** Writes the shared trace now; when the session has just ended, also keeps that day's copy. */
export function recordTrace(state: TraceState): void {
  persist(state)
  const last = state.events[state.events.length - 1]
  if (last?.kind !== 'session_end') return
  const scenarioId = state.events.find(e => e.kind === 'session_start')?.data?.scenarioId
  if (typeof scenarioId === 'string') saveTraceFor(scenarioId)
}

/** Keeps a copy of the current trace for one scenario (called when its live session ends),
 *  so later activity (another session, an Academy drill) can't replace that day's debrief. */
export function saveTraceFor(scenarioId: string): void {
  if (typeof window === 'undefined') return
  const current = readPersisted()
  if (!current || current.events.length === 0) return
  try { localStorage.setItem(scenarioKey(scenarioId), JSON.stringify(current)) } catch { /* storage full: debrief falls back to the shared trace */ }
}

// Standalone reader (works even without provider — used by debrief page on mount).
// With a scenario id: that day's saved trace first, else the latest shared one.
export function readTrace(scenarioId?: string): TraceState | null {
  if (scenarioId && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(scenarioKey(scenarioId))
      const parsed = raw ? (JSON.parse(raw) as TraceState) : null
      if (parsed?.sessionId && Array.isArray(parsed.events) && parsed.events.length) return parsed
    } catch { /* fall through */ }
  }
  // The shared trace belongs to the most recent live session; use it only if that was this
  // scenario (older traces without the tag are accepted, as before).
  const shared = readPersisted()
  const tagged = shared?.events.find(e => e.kind === 'session_start')?.data?.scenarioId
  return scenarioId && typeof tagged === 'string' && tagged !== scenarioId ? null : shared
}
