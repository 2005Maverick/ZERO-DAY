import type { IntradayBar } from '@/types/live'

// ============================================================================
// Reactive market (ADR-015): the state the crowd of trader agents keeps per
// symbol. It lives inside LiveSessionState.market, so it is part of the pure
// engine state and is rebuilt exactly by replaying the journal (ADR-003/005).
// Bounded: one 5-minute bar per bucket (at most sessionMinutes / 5 per symbol).
// Written by Claude (2026-12-04).
// ============================================================================

export type MarketMode = 'replay' | 'reactive'

export interface SymbolMarket {
  /** last trade price */
  last: number
  /** last price when the current minute began (the crowd reads the move since then) */
  minuteOpen: number
  /** market maker inventory in shares (+ = long); skews its quotes */
  mmInv: number
  /** EWMA of squared 1-minute returns (the crowd's volatility estimate) */
  vol: number
  /** EWMA of 1-minute returns (what momentum traders chase) */
  mom: number
  /** slow EWMA of price (what bargain hunters measure drops against) */
  anchor: number
  /** queued forced flow in shares: < 0 = margin-call selling, > 0 = short covering */
  forced: number
  /** 5-minute bars of the simulated trades, one per bucket up to now */
  bars: IntradayBar[]
}

export interface ReactiveMarketState {
  v: 1
  /** crowd seed, journaled with SET_MARKET_MODE (0 = the same crowd for everyone) */
  seed: number
  symbols: Record<string, SymbolMarket>
}
