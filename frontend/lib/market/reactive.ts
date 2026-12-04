import type { IntradayBar } from '@/types/live'
import type { ReactiveMarketState, SymbolMarket } from './types'
import { calibrationFor, normalish, paretoSize, REACTIVE_PARAMS as P, rngFor, type SymbolCalibration } from './calibration'

// ============================================================================
// Reactive market (ADR-015): price emerges from a crowd of trader agents and
// the player's own orders feed back into it.
//
// Each minute, per symbol:
//   1. The crowd reads last minute's move (which includes the player's trades):
//      volatility and momentum estimates, and sharp moves queue forced flow.
//   2. A market maker quotes a ladder around the last price; it widens the
//      spread and thins the book when volatile or carrying inventory.
//   3. Agents send market orders, in a seeded random order, each walking the
//      book (the maker re-quotes around the new price after every order):
//        anchor traders  → pull price towards the scenario's path (calibration)
//        momentum        → chase the recent move
//        contrarians     → buy sharp drops / sell spikes vs the recent average
//        forced flow     → margin-call selling after sharp drops (cascades),
//                          short covering after sharp rises
//        noise traders   → random side, heavy-tailed size; busier when volatile
// The player's orders walk the same book between ticks (executeAgainstBook).
//
// Pure: the state is a function of (scenario, seed, journaled actions). Randomness
// is seeded per (scenario, seed, symbol, minute); only exact float operations.
// Written by Claude (2026-12-04).
// ============================================================================

export type Side = 'BUY' | 'SELL'

const r2 = (x: number) => Math.round(x * 100) / 100
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)

/** A fresh market at the open: every symbol at the scenario's opening price. */
export function createMarket(scenarioId: string, seed: number): ReactiveMarketState {
  const cal = calibrationFor(scenarioId)
  const symbols: Record<string, SymbolMarket> = {}
  for (const [sym, c] of Object.entries(cal)) {
    symbols[sym] = {
      last: c.open, minuteOpen: c.open, mmInv: 0, vol: c.sigma1 * c.sigma1, mom: 0, anchor: c.open, forced: 0,
      bars: [{ minute: 0, open: c.open, high: c.open, low: c.open, close: c.open, volume: 0 }],
    }
  }
  return { v: 1, seed, symbols }
}

/** Price at `minute`, as the engine prices it: the close of the 5-minute bar covering it (never later than now). */
export function reactivePrice(m: ReactiveMarketState, symbol: string, minute: number): number {
  const sm = m.symbols[symbol]
  if (!sm) return 0
  const idx = Math.min(sm.bars.length - 1, Math.floor(Math.max(0, minute) / 5))
  return sm.bars[idx].close
}

/** Adds flat bars up to `minute`'s bucket (after a halt or a skipped stretch). */
function ensureBar(sm: SymbolMarket, minute: number): SymbolMarket {
  const bucket = Math.floor(minute / 5)
  if (sm.bars.length > bucket) return sm
  const bars = sm.bars.slice()
  while (bars.length <= bucket) {
    bars.push({ minute: bars.length * 5, open: sm.last, high: sm.last, low: sm.last, close: sm.last, volume: 0 })
  }
  return { ...sm, bars }
}

// ─── The book ───────────────────────────────────────────────

interface Book { mid: number; half: number; depth: number; level: number; tick: number }

function volRatio(sm: SymbolMarket, c: SymbolCalibration): number {
  return clamp(Math.sqrt(sm.vol) / c.sigma1, 0.5, 5)
}

/**
 * The market maker's ladder: centred on the last price; wider and thinner when the
 * market is volatile and when its inventory (either sign) is large, since it is
 * carrying risk. It does not move its centre with inventory: tried 2026-12-04, that
 * made returns trend (lag-1 autocorrelation 0.1–0.2), since no agent here trades on
 * the maker's quote levels; see ADR-015.
 */
function bookOf(sm: SymbolMarket, c: SymbolCalibration): Book {
  const excess = Math.max(0, volRatio(sm, c) - 1)
  const risk = 1 + Math.min(1, (P.mmSkew * Math.abs(sm.mmInv)) / c.depth)
  return {
    mid: sm.last,
    half: c.level * 0.5 * (1 + excess) * risk,
    depth: c.depth / (1 + 0.5 * excess) / risk,
    level: c.level,
    tick: c.tick,
  }
}

export interface Walk {
  /** shares filled (always the full quantity, unless a limit stopped it) */
  filled: number
  /** volume-weighted fill price */
  avgPrice: number
  /** price of the deepest level reached: the new last price */
  lastPrice: number
}

/**
 * Walks the book for a market order of `qty` shares. With a limit, stops at the
 * first level beyond it. Beyond `maxLevels` the remainder fills at the last level.
 */
function walkBook(book: Book, side: Side, qty: number, limit?: number): Walk {
  let left = qty, notional = 0, lastPrice = book.mid
  for (let i = 0; i < P.maxLevels && left > 1e-9; i++) {
    const rel = book.half + i * book.level
    const raw = side === 'BUY' ? book.mid * (1 + rel) : book.mid * (1 - rel)
    const ticks = side === 'BUY' ? Math.ceil(raw / book.tick - 1e-9) : Math.floor(raw / book.tick + 1e-9)
    const price = r2(Math.max(1, ticks) * book.tick)
    if (limit !== undefined && (side === 'BUY' ? price > limit : price < limit)) break
    const size = i === P.maxLevels - 1 ? left : Math.min(left, book.depth * (1 + P.depthGrowth * i))
    notional += size * price
    left -= size
    lastPrice = price
  }
  const filled = qty - Math.max(0, left)
  return { filled, avgPrice: filled > 0 ? notional / filled : lastPrice, lastPrice }
}

/** Records a trade: the maker takes the other side; the bar's high/low/close/volume move. */
function applyTrade(sm: SymbolMarket, side: Side, w: Walk, minute: number): SymbolMarket {
  const withBar = ensureBar(sm, minute)
  const bars = withBar.bars.slice()
  const i = Math.floor(minute / 5)
  const b: IntradayBar = bars[i]
  bars[i] = {
    ...b,
    high: Math.max(b.high, w.lastPrice), low: Math.min(b.low, w.lastPrice), close: w.lastPrice,
    volume: r2(b.volume + w.filled),
  }
  return { ...withBar, bars, last: w.lastPrice, mmInv: withBar.mmInv + (side === 'BUY' ? -w.filled : w.filled) }
}

/**
 * The player's order against the book at `minute`. Returns null when a limit
 * prevents filling the whole quantity (no partial fills: the order stays pending).
 * Does not change `m`; the caller commits `market` only if it accepts the fill.
 */
export function executeAgainstBook(
  m: ReactiveMarketState, scenarioId: string, symbol: string, side: Side, qty: number, minute: number, limit?: number,
): { market: ReactiveMarketState; avgPrice: number } | null {
  const sm0 = m.symbols[symbol]
  if (!sm0 || !(qty > 0)) return null
  const c = calibrationFor(scenarioId)[symbol]
  const sm = ensureBar(sm0, minute)
  const w = walkBook(bookOf(sm, c), side, qty, limit)
  if (w.filled < qty - 1e-9) return null
  return { market: { ...m, symbols: { ...m.symbols, [symbol]: applyTrade(sm, side, w, minute) } }, avgPrice: w.avgPrice }
}

// ─── The crowd ──────────────────────────────────────────────

interface AgentOrder { side: Side; qty: number }

/** Reads last minute's move: volatility, momentum, the slow anchor, forced flow, maker lay-off. */
function digestLastMinute(sm: SymbolMarket, c: SymbolCalibration): SymbolMarket {
  const r = sm.minuteOpen > 0 ? sm.last / sm.minuteOpen - 1 : 0
  const z = r / c.sigma1
  let forced = sm.forced
  if (z < -P.forcedTriggerSigma) forced -= P.forcedSize * (-z - P.forcedTriggerSigma) * c.depth   // margin calls
  if (z > P.forcedTriggerSigma) forced += P.forcedSize * (z - P.forcedTriggerSigma) * c.depth     // short covering
  const cap = P.forcedCap * c.depth
  return {
    ...sm,
    vol: (1 - P.volAlpha) * sm.vol + P.volAlpha * r * r,
    mom: (1 - P.momAlpha) * sm.mom + P.momAlpha * r,
    anchor: (1 - P.anchorAlpha) * sm.anchor + P.anchorAlpha * sm.last,
    forced: clamp(forced, -cap, cap),
    mmInv: sm.mmInv * (1 - P.mmLayoff),
    minuteOpen: sm.last,
  }
}

function crowdOrders(sm: SymbolMarket, c: SymbolCalibration, minute: number, rand: () => number): { orders: AgentOrder[]; forced: number } {
  const orders: AgentOrder[] = []
  const push = (units: number) => { if (units !== 0) orders.push({ side: units > 0 ? 'BUY' : 'SELL', qty: Math.abs(units) * c.depth }) }
  const p = sm.last
  const target = c.target[Math.min(minute, c.target.length - 1)]

  // Anchor traders: each perceives the path with its own error and closes part of the gap.
  for (let i = 0; i < P.anchorAgents; i++) {
    const seen = target * (1 + P.anchorNoise * c.sigma1 * normalish(rand))
    const gapLevels = (seen - p) / (p * c.level)
    push(P.anchorStrength * clamp(gapLevels, -P.anchorMaxLevels, P.anchorMaxLevels))
  }
  // Momentum chasers: each with its own threshold.
  const s = sm.mom / c.sigma1
  for (let i = 0; i < P.momentumAgents; i++) {
    if (Math.abs(s) > P.momentumThreshold * (0.5 + rand())) push(P.momentumStrength * clamp(s, -3, 3))
  }
  // Contrarians: buy sharp drops below the recent average, sell sharp spikes above it.
  const dev = (p - sm.anchor) / (sm.anchor * c.level)
  if (Math.abs(dev) > P.contrarianThresholdLevels) {
    push(-P.contrarianStrength * clamp(dev - Math.sign(dev) * P.contrarianThresholdLevels, -20, 20))
  }
  // Forced flow: part of the queue is released each minute.
  const release = sm.forced * P.forcedRelease
  if (Math.abs(release) > 1e-9) orders.push({ side: release > 0 ? 'BUY' : 'SELL', qty: Math.abs(release) })
  // Noise traders: busier when the market is volatile (volatility clustering).
  const count = P.noiseBase + Math.floor(rand() * (P.noiseExtra * volRatio(sm, c) + 1))
  for (let i = 0; i < count; i++) {
    const side: Side = rand() < 0.5 ? 'BUY' : 'SELL'
    orders.push({ side, qty: P.noiseSize * paretoSize(rand, P.noiseTail, P.noiseCap) * c.depth })
  }
  // A seeded shuffle: who trades first is random but reproducible.
  for (let i = orders.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const t = orders[i]; orders[i] = orders[j]; orders[j] = t
  }
  return { orders, forced: sm.forced - release }
}

/**
 * One minute of crowd trading for every symbol not halted. `minute` is the
 * minute being entered (the engine's TICK target).
 */
export function stepCrowd(m: ReactiveMarketState, scenarioId: string, minute: number, halted: (symbol: string) => boolean): ReactiveMarketState {
  const cal = calibrationFor(scenarioId)
  const symbols: Record<string, SymbolMarket> = {}
  for (const sym of Object.keys(m.symbols).sort()) {
    const c = cal[sym]
    let sm = ensureBar(m.symbols[sym], minute)
    if (!c || halted(sym)) { symbols[sym] = sm; continue }
    sm = digestLastMinute(sm, c)
    const rand = rngFor(scenarioId, m.seed, sym, minute)
    const { orders, forced } = crowdOrders(sm, c, minute, rand)
    sm = { ...sm, forced }
    for (const o of orders) {
      if (!(o.qty > 1e-9)) continue
      sm = applyTrade(sm, o.side, walkBook(bookOf(sm, c), o.side, o.qty), minute)
    }
    symbols[sym] = sm
  }
  return { ...m, symbols }
}
