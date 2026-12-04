'use client'

import { createContext, useContext, useEffect, useReducer, useRef, useCallback, useMemo, useState, type ReactNode } from 'react'
import type { IntradayBar, LiveSessionState, NewsEvent, OrusWhisper } from '@/types/live'
import {
  reducer, initialState, priceOf, marketModeOf, STARTING_CASH, type Action,
} from '@/lib/engine/live-reducer'
import type { MarketMode } from '@/lib/market/types'
import { SCENARIOS, DEFAULT_SCENARIO, type ScenarioInfo } from '@/lib/engine/scenarios'
import { clockAt, formatMoney, NSE, type MarketSpec } from '@/lib/engine/markets'
import { withJournal, emptyJournal, type JournalEntry, type Journaled } from '@/lib/session/journal'
import { loadResume, saveResume, clearResume, restoreSession } from '@/lib/session/resume'

// The engine itself lives in lib/engine/live-reducer.ts (no 'use client', so the server can replay it).
// Multi-scenario (M4, 2026-10-03, by Claude at Bhavya's request): all data comes from the
// session's scenario; `market`, `clock` and `money` replace the hardcoded ₹ / IST / 9:15.
export { reducer, initialState, type Action }

// ─── Context ────────────────────────────────────────────────

interface LiveSessionContextValue {
  state: LiveSessionState
  dispatch: React.Dispatch<Action>
  // selectors
  ltp: (symbol: string) => number
  prevClose: (symbol: string) => number
  pctChange: (symbol: string) => number
  totalEquity: number
  dayPnL: number
  dayPnLPct: number
  positionsValue: number
  marginUsed: number
  // helpers
  getBars: (symbol: string) => IntradayBar[]
  getIndexLatest: (key: string) => { value: number; pctChange: number }
  pendingNews: () => NewsEvent[]
  whisperForMinute: (minute: number) => OrusWhisper | undefined
  symbols: string[]
  /** Every non-TICK action with the minute it was applied at (3.3): synced to session_actions. */
  journal: JournalEntry<Action>[]
  // scenario (M4)
  scenario: ScenarioInfo
  market: MarketSpec
  /** session minute → local market time "HH:MM" */
  clock: (minute: number) => string
  /** amount → "₹1,00,000" / "$100,000" */
  money: (amount: number, decimals?: number) => string
  /** minute the session was restored at after a page refresh, else null */
  resumedAt: number | null
  /** journal entries that came back with a restored session (already coached before the refresh); 0 if none */
  restoredEntries: number
  /** forget the locally saved session (Exit / forfeit) */
  discardSaved: () => void
  /** 'reactive' = prices come from the agent crowd and react to the player's orders (ADR-015) */
  marketMode: MarketMode
  /** the mode can only change before the first tick and the first order */
  canChangeMarketMode: boolean
  setMarketMode: (mode: MarketMode) => void
}

const LiveSessionContext = createContext<LiveSessionContextValue | null>(null)

// Records each user action inside the reducer, so the logged minute is exact (ADR-005).
const journaledReducer = withJournal(reducer)

type RootAction = Action | { type: '__RESTORE'; journaled: Journaled<LiveSessionState, Action> }
function rootReducer(j: Journaled<LiveSessionState, Action>, a: RootAction): Journaled<LiveSessionState, Action> {
  return a.type === '__RESTORE' ? a.journaled : journaledReducer(j, a)
}

/** Server session id for the running session, so a restored session keeps syncing to it. */
const serverSessionIds: Record<string, string | null> = {}
export function noteServerSessionId(scenarioId: string, id: string | null) { serverSessionIds[scenarioId] = id }
export function savedServerSessionId(scenarioId: string): string | null { return serverSessionIds[scenarioId] ?? null }

export function LiveSessionProvider({ children, scenarioId = DEFAULT_SCENARIO, initialMarketMode = 'replay' }: {
  children: ReactNode; scenarioId?: string
  /** market for a NEW session (e.g. from ?mode=reactive); a restored session keeps its own */
  initialMarketMode?: MarketMode
}) {
  const scenario = SCENARIOS[scenarioId] ?? SCENARIOS[DEFAULT_SCENARIO]
  const { dataset } = scenario
  const [journaled, rootDispatch] = useReducer(rootReducer, dataset.scenarioId, id => emptyJournal<LiveSessionState, Action>(initialState(id)))
  const dispatch = rootDispatch as React.Dispatch<Action>
  const state = journaled.live
  const tickRef = useRef<NodeJS.Timeout | null>(null)
  const [ready, setReady] = useState(false)
  const [resumedAt, setResumedAt] = useState<number | null>(null)
  const [restoredEntries, setRestoredEntries] = useState(0)
  const discarded = useRef(false)

  // Resume after refresh: restore a saved, unfinished session before starting a new one.
  useEffect(() => {
    const snap = loadResume(window.localStorage, dataset.scenarioId, Date.now())
    const restored = snap && restoreSession(snap)
    if (snap && restored) {
      noteServerSessionId(dataset.scenarioId, snap.sessionId ?? null)
      rootDispatch({ type: '__RESTORE', journaled: { live: restored.state, entries: restored.entries } })
      setResumedAt(restored.state.currentMinute)
      setRestoredEntries(restored.entries.length)
    } else if (snap) {
      clearResume(window.localStorage, dataset.scenarioId)
    }
    setReady(true)
  }, [dataset.scenarioId])

  // Auto-start on mount (after the resume check)
  useEffect(() => {
    if (!ready || state.started) return
    // The mode is journaled before START, so replay rebuilds the same market (ADR-015).
    if (initialMarketMode === 'reactive') dispatch({ type: 'SET_MARKET_MODE', mode: 'reactive', seed: 0 })
    dispatch({ type: 'START' })
  }, [ready, state.started, dispatch, initialMarketMode])

  // Save the journal (and the minute) so a refresh can resume; forget it once the day is over.
  const saveBucket = Math.floor(state.currentMinute / 5)
  useEffect(() => {
    if (!ready || !state.started || discarded.current) return
    if (state.status === 'CLOSED') { clearResume(window.localStorage, dataset.scenarioId); return }
    saveResume(window.localStorage, {
      scenarioId: dataset.scenarioId, minute: state.currentMinute, entries: journaled.entries,
      savedAt: Date.now(), sessionId: savedServerSessionId(dataset.scenarioId),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, journaled.entries, saveBucket, state.status, state.started, dataset.scenarioId])

  const discardSaved = useCallback(() => {
    discarded.current = true
    clearResume(window.localStorage, dataset.scenarioId)
  }, [dataset.scenarioId])

  // Tick loop based on speed
  useEffect(() => {
    if (state.status !== 'LIVE' && state.status !== 'HALTED') {
      if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null }
      return
    }
    // 1 simulated minute every X ms based on speed
    // 1× = 1500ms (real-time-ish); 5× = 300ms; 10× = 150ms
    const ms = state.speed === 1 ? 1500 : state.speed === 5 ? 300 : 150
    tickRef.current = setInterval(() => {
      dispatch({ type: 'TICK' })
    }, ms)
    return () => {
      if (tickRef.current) clearInterval(tickRef.current)
      tickRef.current = null
    }
  }, [state.status, state.speed])

  // ─── Selectors ────────────────────────────────────────────
  const sid = state.scenarioId
  // priceOf: the scenario path in replay mode, the crowd's last trade in reactive mode.
  const ltp = useCallback((symbol: string) => priceOf(state, symbol), [state])
  const prevClose = useCallback((symbol: string) => dataset.timeline[symbol]?.prevClose ?? 0, [dataset])
  const pctChange = useCallback((symbol: string) => {
    const pc = dataset.timeline[symbol]?.prevClose ?? 0
    if (pc === 0) return 0
    return ((priceOf(state, symbol) - pc) / pc) * 100
  }, [state, dataset])

  const positionsValue = useMemo(() => {
    let v = 0
    for (const sym in state.positions) {
      v += Math.abs(state.positions[sym].qty) * ltp(sym)
    }
    return v
  }, [state.positions, ltp])

  const marginUsed = useMemo(() => {
    // Simple model: 25% margin used = position value × 0.25
    return positionsValue * 0.25
  }, [positionsValue])

  const totalEquity = state.cash + positionsValue
  const dayPnL = totalEquity - STARTING_CASH
  const dayPnLPct = (dayPnL / STARTING_CASH) * 100

  // Reactive mode: the crowd's bars, which only exist up to now.
  const crowd = state.market
  const getBars = useCallback((symbol: string) => {
    return crowd?.symbols[symbol]?.bars ?? dataset.timeline[symbol]?.bars ?? []
  }, [dataset, crowd])

  const getIndexLatest = useCallback((key: string) => {
    const arr = dataset.indices?.[key] ?? []
    if (arr.length === 0) return { value: 0, pctChange: 0 }
    const idx = Math.min(arr.length - 1, Math.floor(state.currentMinute / 5))
    return { value: arr[idx].value, pctChange: arr[idx].pctChange * 100 }
  }, [state.currentMinute, dataset])

  const pendingNews = useCallback(() => {
    return dataset.news.filter(n => n.fireAt <= state.currentMinute)
  }, [state.currentMinute, dataset])

  const whisperForMinute = useCallback((minute: number) => {
    return scenario.whispers.find(w => Math.abs(w.fireAt - minute) <= 1)
  }, [scenario])

  const symbols = useMemo(() => Object.keys(dataset.timeline), [dataset])
  const clock = useCallback((minute: number) => clockAt(minute, scenario.market), [scenario.market])
  const money = useCallback((amount: number, decimals = 0) => formatMoney(amount, scenario.market, decimals), [scenario.market])
  const marketMode = marketModeOf(state)
  const canChangeMarketMode = state.currentMinute === 0 && state.orders.length === 0 && state.status !== 'CLOSED'
  const setMarketMode = useCallback((mode: MarketMode) => dispatch({ type: 'SET_MARKET_MODE', mode, seed: 0 }), [dispatch])

  const value = useMemo<LiveSessionContextValue>(() => ({
    state, dispatch,
    ltp, prevClose, pctChange,
    totalEquity, dayPnL, dayPnLPct, positionsValue, marginUsed,
    getBars, getIndexLatest, pendingNews, whisperForMinute,
    symbols,
    journal: journaled.entries,
    scenario, market: scenario.market, clock, money, resumedAt, discardSaved, restoredEntries,
    marketMode, canChangeMarketMode, setMarketMode,
  }), [restoredEntries, marketMode, canChangeMarketMode, setMarketMode, resumedAt, discardSaved, state, journaled.entries, ltp, prevClose, pctChange, totalEquity, dayPnL, dayPnLPct, positionsValue, marginUsed, getBars, getIndexLatest, pendingNews, whisperForMinute, symbols, scenario, clock, money])

  return <LiveSessionContext.Provider value={value}>{children}</LiveSessionContext.Provider>
}

export function useLiveSession(): LiveSessionContextValue {
  const ctx = useContext(LiveSessionContext)
  if (!ctx) throw new Error('useLiveSession must be used inside LiveSessionProvider')
  return ctx
}

/** COV-20 / NSE clock (minute since 9:15 → HH:MM). Inside the live room prefer useLiveSession().clock. */
export function fmtIST(minute: number): string {
  return clockAt(minute, NSE)
}
