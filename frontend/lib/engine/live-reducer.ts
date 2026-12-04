// The live-trading engine (Bhavya's FSM): initial state, actions, reducer.
// Moved verbatim out of lib/contexts/live-session-context.tsx (2026-10-02,
// by Claude at Bhavya's request) so it has no 'use client' boundary: the
// server must be able to replay sessions through it (P1, ADR-005) and Monitor
// (2.1) runs on both sides. Must stay pure: same state + action → same result.
// Multi-scenario (M4, 2026-10-03, by Claude at Bhavya's request): prices, session
// length and circuit breakers come from state.scenarioId's dataset; the trading
// logic itself is unchanged.

import type { LiveSessionState, Order, Position } from '@/types/live'
import { SCENARIOS, DEFAULT_SCENARIO } from './scenarios'

// ─── Initial state ──────────────────────────────────────────

export const STARTING_CASH = 100000       // in the scenario's currency (₹1,00,000 / $100,000)
/** COV-20's session (9:15 → 15:30 IST). Other markets differ: use sessionMinutesOf(). */
export const SESSION_MINUTES = 375
/** COV-20's stocks. Other scenarios: symbolsOf(). */
export const SYMBOLS = ['INDIGO', 'SUNPHARMA', 'RELIANCE', 'HDFCBANK', 'TITAN', 'TCS']

const scenarioOf = (id: string) => SCENARIOS[id] ?? SCENARIOS[DEFAULT_SCENARIO]
export const sessionMinutesOf = (scenarioId: string) => scenarioOf(scenarioId).market.sessionMinutes
export const symbolsOf = (scenarioId: string) => Object.keys(scenarioOf(scenarioId).dataset.timeline)

export function initialState(scenarioId: string = DEFAULT_SCENARIO): LiveSessionState {
  return {
    scenarioId,
    status: 'PRE_OPEN',
    currentMinute: 0,
    speed: 5,
    activeSymbol: symbolsOf(scenarioId)[0],
    cash: STARTING_CASH,
    positions: {},
    orders: [],
    realisedPnL: 0,
    firedNewsIds: [],
    currentHalt: null,
    equityCurve: [],
    started: false,
    coachShown: { orderType: false, stopLoss: false, sizing: false },
  }
}

// ─── Action types ───────────────────────────────────────────

export type Action =
  | { type: 'TICK' }
  | { type: 'START' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'END' }
  | { type: 'SKIP_HALT' }
  | { type: 'SET_SPEED'; speed: 1 | 5 | 10 }
  | { type: 'SET_ACTIVE'; symbol: string }
  | { type: 'PLACE_ORDER'; order: Omit<Order, 'id' | 'status' | 'placedAtMin'> }
  | { type: 'CANCEL_ORDER'; id: string }
  | { type: 'SET_STOP'; symbol: string; stopPrice: number | null }
  | { type: 'MARK_COACH_SHOWN'; coach: 'orderType' | 'stopLoss' | 'sizing' }
  /**
   * The Director's plan for this session (ADR-017), journaled so the server sees what
   * pressure the player was under. A no-op for the engine: it changes no state, so
   * replay, Monitor and the scorecard are unaffected.
   */
  | { type: 'DIRECTOR_PLAN'; planId: string; target: string | null }

// ─── Helpers ────────────────────────────────────────────────

export function getPriceAtMinute(symbol: string, minute: number, scenarioId: string = DEFAULT_SCENARIO): number {
  const tl = scenarioOf(scenarioId).dataset.timeline[symbol]
  if (!tl) return 0
  // Find the bar covering this minute
  const idx = Math.min(tl.bars.length - 1, Math.floor(minute / 5))
  return tl.bars[idx]?.close ?? tl.prevClose
}

function snapshotPositions(positions: Record<string, Position>, atMinute: number, scenarioId: string): {
  totalValue: number; unrealised: number
} {
  let totalValue = 0
  let unrealised = 0
  for (const sym in positions) {
    const p = positions[sym]
    if (!p.qty) continue
    const ltp = getPriceAtMinute(sym, atMinute, scenarioId)
    totalValue += Math.abs(p.qty) * ltp
    unrealised += p.qty * (ltp - p.avgPrice)
  }
  return { totalValue, unrealised }
}

// ─── Reducer ────────────────────────────────────────────────

export function reducer(state: LiveSessionState, action: Action): LiveSessionState {
  switch (action.type) {
    case 'START':
      return { ...state, status: 'LIVE', started: true }

    case 'PAUSE':
      return state.status === 'LIVE' ? { ...state, status: 'PAUSED' } : state

    case 'RESUME':
      return state.status === 'PAUSED' ? { ...state, status: 'LIVE' } : state

    case 'END':
      return { ...state, status: 'CLOSED' }

    case 'SET_SPEED':
      return { ...state, speed: action.speed }

    case 'SET_ACTIVE':
      return { ...state, activeSymbol: action.symbol }

    case 'MARK_COACH_SHOWN':
      return { ...state, coachShown: { ...state.coachShown, [action.coach]: true } }

    case 'DIRECTOR_PLAN':
      return state   // a record, not a state change (ADR-017)

    case 'SKIP_HALT': {
      if (!state.currentHalt) return state
      // Jump time forward to halt end, resume LIVE
      const next = state.currentHalt.endsAtMin
      return fireNews({ ...state, currentMinute: next, currentHalt: null, status: 'LIVE' })
    }

    case 'TICK': {
      // PAUSED / CLOSED / PRE_OPEN → no time progression
      if (state.status !== 'LIVE' && state.status !== 'HALTED') return state

      const next = state.currentMinute + 1
      const sessionEnd = sessionMinutesOf(state.scenarioId)
      if (next >= sessionEnd) {
        // Square off at close
        const close = squareOffAtMinute(state, sessionEnd - 1)
        return { ...close, currentMinute: sessionEnd, status: 'CLOSED' }
      }

      let working: LiveSessionState = { ...state, currentMinute: next }

      // Check circuit halt expiry FIRST (before testing for new circuits)
      if (working.currentHalt && next >= working.currentHalt.endsAtMin) {
        working = { ...working, currentHalt: null, status: 'LIVE' }
      }

      // Check new circuits — only fire if we\'re not already in one
      for (const c of scenarioOf(state.scenarioId).dataset.circuits) {
        if (c.fireAt === next && !working.currentHalt) {
          working = {
            ...working,
            currentHalt: { startedAtMin: next, endsAtMin: next + c.haltMinutes, level: c.level },
            status: 'HALTED',
          }
        }
      }

      // News fires at its minute (AUDIT §1.4 #2: firedNewsIds was never written).
      // `<=` so a SKIP_HALT jump can't skip a headline.
      working = fireNews(working)

      // Per-stock volatility halts (LULD-style, ADR-013): only for markets that define them.
      working = updateSymbolHalts(working)

      // Match pending orders only when actively LIVE (not halted)
      if (working.status === 'LIVE') {
        working = matchOrders(working)
        // Position stops set with SET_STOP now execute (AUDIT §1.4 #1).
        working = triggerPositionStops(working)
      }

      // Capture equity point every minute
      const snap = snapshotPositions(working.positions, working.currentMinute, working.scenarioId)
      const equity = working.cash + snap.totalValue
      const last = working.equityCurve[working.equityCurve.length - 1]
      if (!last || working.currentMinute - last.minute >= 1) {
        working = {
          ...working,
          equityCurve: [...working.equityCurve, { minute: working.currentMinute, equity }],
        }
      }

      return working
    }

    case 'PLACE_ORDER': {
      if (state.status !== 'LIVE' && state.status !== 'PAUSED') return state
      const order: Order = {
        ...action.order,
        // Deterministic (3.3, ADR-005): replay must recreate the same ids. Orders are never removed.
        id: `o${state.orders.length + 1}`,
        status: 'PENDING',
        placedAtMin: state.currentMinute,
      }
      if (!(order.quantity > 0) || !Number.isFinite(order.quantity)) {
        return { ...state, orders: [...state.orders, { ...order, status: 'REJECTED', reason: 'Quantity must be positive' }] }
      }
      if (isSymbolHalted(state, order.symbol)) {
        return { ...state, orders: [...state.orders, { ...order, status: 'REJECTED', reason: 'Stock is in a volatility halt' }] }
      }
      // Validate funds for BUY. Cash already promised to pending buys is reserved
      // (AUDIT §1.4 #3: several pending buys could each pass and all fill).
      if (order.side === 'BUY') {
        const refPrice = orderRefPrice(order, state)
        const cost = order.quantity * refPrice
        if (cost > state.cash - reservedCash(state)) {
          // Reject
          return {
            ...state,
            orders: [...state.orders, { ...order, status: 'REJECTED', reason: 'Insufficient funds' }],
          }
        }
      }
      // Validate qty for SELL
      if (order.side === 'SELL') {
        const pos = state.positions[order.symbol]
        // Shares already promised to pending sells can't be sold twice (AUDIT §1.4 #4).
        if (!pos || pos.qty - pendingSellQty(state, order.symbol) < order.quantity) {
          return {
            ...state,
            orders: [...state.orders, { ...order, status: 'REJECTED', reason: 'Position too small to sell' }],
          }
        }
      }
      const withOrder = { ...state, orders: [...state.orders, order] }
      // For MARKET orders, fill immediately
      if (order.type === 'MARKET') {
        return matchOrders(withOrder)
      }
      return withOrder
    }

    case 'CANCEL_ORDER':
      return {
        ...state,
        orders: state.orders.map(o =>
          o.id === action.id && o.status === 'PENDING' ? { ...o, status: 'CANCELLED' } : o,
        ),
      }

    case 'SET_STOP': {
      const pos = state.positions[action.symbol]
      if (!pos) return state
      return {
        ...state,
        positions: {
          ...state.positions,
          [action.symbol]: { ...pos, stopPrice: action.stopPrice ?? undefined },
        },
      }
    }
  }
}

// Match all pending orders against current tick
function matchOrders(state: LiveSessionState): LiveSessionState {
  let cash = state.cash
  let positions = { ...state.positions }
  let realisedPnL = state.realisedPnL
  const orders = state.orders.map(o => {
    if (o.status !== 'PENDING') return o
    if (isSymbolHalted(state, o.symbol)) return o
    const price = getPriceAtMinute(o.symbol, state.currentMinute, state.scenarioId)
    let fill = false
    let fillPrice = price
    if (o.type === 'MARKET') { fill = true }
    else if (o.type === 'LIMIT') {
      if (o.side === 'BUY' && price <= (o.price ?? Infinity)) { fill = true; fillPrice = Math.min(price, o.price!) }
      else if (o.side === 'SELL' && price >= (o.price ?? 0))   { fill = true; fillPrice = Math.max(price, o.price!) }
    } else if (o.type === 'SL' || o.type === 'SL-M') {
      // Trigger logic
      const trig = o.triggerPrice ?? 0
      if (o.side === 'SELL' && price <= trig) { fill = true; fillPrice = o.type === 'SL-M' ? price : (o.price ?? price) }
      else if (o.side === 'BUY' && price >= trig) { fill = true; fillPrice = o.type === 'SL-M' ? price : (o.price ?? price) }
    }
    if (!fill) return o

    // Apply fill to portfolio
    const cost = o.quantity * fillPrice
    if (o.side === 'BUY' && cost > cash + 1e-9) {
      return { ...o, status: 'REJECTED' as const, reason: 'Insufficient funds at fill' }
    }
    if (o.side === 'SELL' && !(positions[o.symbol]?.qty > 0)) {
      return { ...o, status: 'REJECTED' as const, reason: 'No shares left to sell at fill' }
    }
    let filledQty = o.quantity
    if (o.side === 'BUY') {
      const cur = positions[o.symbol]
      if (cur && cur.qty > 0) {
        const newQty = cur.qty + o.quantity
        const newAvg = ((cur.qty * cur.avgPrice) + cost) / newQty
        positions[o.symbol] = { ...cur, qty: newQty, avgPrice: newAvg }
      } else {
        positions[o.symbol] = {
          symbol: o.symbol, qty: o.quantity, avgPrice: fillPrice, realisedPnL: 0,
        }
      }
      cash -= cost
    } else {
      // SELL
      const cur = positions[o.symbol]
      if (cur) {
        const closeQty = Math.min(cur.qty, o.quantity)
        filledQty = closeQty
        const realised = (fillPrice - cur.avgPrice) * closeQty
        realisedPnL += realised
        const remaining = cur.qty - closeQty
        if (remaining <= 0) {
          delete positions[o.symbol]
        } else {
          positions[o.symbol] = { ...cur, qty: remaining }
        }
        cash += closeQty * fillPrice
      }
    }
    return { ...o, status: 'FILLED' as const, filledAtMin: state.currentMinute, filledPrice: fillPrice, filledQty }
  })

  return { ...state, orders, cash, positions, realisedPnL }
}

// Square off all positions at end of session
function squareOffAtMinute(state: LiveSessionState, minute: number): LiveSessionState {
  let cash = state.cash
  let realisedPnL = state.realisedPnL
  for (const sym in state.positions) {
    const p = state.positions[sym]
    if (!p.qty) continue
    const ltp = getPriceAtMinute(sym, minute, state.scenarioId)
    const realised = (ltp - p.avgPrice) * p.qty
    realisedPnL += realised
    cash += p.qty * ltp
  }
  return { ...state, cash, positions: {}, realisedPnL }
}

// ─── Helpers added 2026-12-04 (engine fixes, AUDIT §1.4 #1–#4, ADR-013) ─────

/** Price used to reserve cash for a BUY: its limit, else its trigger, else the last price. */
function orderRefPrice(o: Pick<Order, 'price' | 'triggerPrice' | 'symbol'>, state: LiveSessionState): number {
  return o.price ?? o.triggerPrice ?? getPriceAtMinute(o.symbol, state.currentMinute, state.scenarioId)
}

/** Cash promised to pending BUY orders. */
export function reservedCash(state: LiveSessionState): number {
  let r = 0
  for (const o of state.orders) if (o.status === 'PENDING' && o.side === 'BUY') r += o.quantity * orderRefPrice(o, state)
  return r
}

/** Shares promised to pending SELL orders on one symbol. */
export function pendingSellQty(state: LiveSessionState, symbol: string): number {
  let q = 0
  for (const o of state.orders) if (o.status === 'PENDING' && o.side === 'SELL' && o.symbol === symbol) q += o.quantity
  return q
}

function fireNews(state: LiveSessionState): LiveSessionState {
  const fired = new Set(state.firedNewsIds)
  const due = scenarioOf(state.scenarioId).dataset.news
    .filter(n => n.fireAt <= state.currentMinute && !fired.has(n.id))
    .sort((a, b) => a.fireAt - b.fireAt)
    .map(n => n.id)
  return due.length ? { ...state, firedNewsIds: [...state.firedNewsIds, ...due] } : state
}

/** A position stop sells the whole position at market once the price is at or below it. */
function triggerPositionStops(state: LiveSessionState): LiveSessionState {
  let working = state
  for (const sym of Object.keys(state.positions).sort()) {
    const p = working.positions[sym]
    if (!p || !(p.qty > 0) || p.stopPrice == null) continue
    if (isSymbolHalted(working, sym)) continue
    const price = getPriceAtMinute(sym, working.currentMinute, working.scenarioId)
    if (price > p.stopPrice) continue
    const free = p.qty - pendingSellQty(working, sym)
    if (free <= 0) continue
    const stopOrder: Order = {
      id: `o${working.orders.length + 1}`, symbol: sym, side: 'SELL', type: 'SL-M', validity: 'DAY',
      quantity: free, triggerPrice: p.stopPrice, status: 'PENDING', placedAtMin: working.currentMinute,
      reason: 'Stop-loss triggered', origin: 'stop',
    }
    working = matchOrders({ ...working, orders: [...working.orders, stopOrder] })
    const after = working.positions[sym]
    if (after) working = { ...working, positions: { ...working.positions, [sym]: { ...after, stopPrice: undefined } } }
  }
  return working
}

// ─── Per-stock volatility halts (LULD-style) ────────────────
// US "Limit Up-Limit Down": a stock pauses 5 minutes when its price moves outside
// a band around its reference price (here: the previous 5-minute bar's close).
// Band 10% for non-S&P 500 stocks over $3, doubled in the first 15 and last 25
// minutes. Only markets with `market.volatilityHalts` use it (NYSE scenarios).

export function isSymbolHalted(state: LiveSessionState, symbol: string): boolean {
  const h = state.symbolHalts?.[symbol]
  return !!h && state.currentMinute < h.endsAtMin
}

function updateSymbolHalts(state: LiveSessionState): LiveSessionState {
  const sc = scenarioOf(state.scenarioId)
  const rule = sc.market.volatilityHalts
  if (!rule) return state
  const m = state.currentMinute
  const halts = { ...(state.symbolHalts ?? {}) }
  let changed = false
  for (const sym of Object.keys(halts)) {
    if (m >= halts[sym].endsAtMin) { delete halts[sym]; changed = true }
  }
  if (m < 5 || m % 5 !== 0) return changed ? { ...state, symbolHalts: halts } : state
  const edge = m < 15 || m >= sc.market.sessionMinutes - 25
  const band = rule.bandPct * (edge ? 2 : 1)
  for (const sym of Object.keys(sc.dataset.timeline)) {
    if (halts[sym]) continue
    const ref = getPriceAtMinute(sym, m - 5, state.scenarioId)
    const now = getPriceAtMinute(sym, m, state.scenarioId)
    if (ref > 0 && Math.abs(now / ref - 1) > band) {
      halts[sym] = { startedAtMin: m, endsAtMin: m + rule.pauseMinutes, movePct: now / ref - 1 }
      changed = true
    }
  }
  return changed ? { ...state, symbolHalts: halts } : state
}
