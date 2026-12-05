// ============================================================================
// Market conventions per scenario (M4, ADR-009/011): trading hours, session
// length, currency. COV-20 was NSE-only, so 9:15 IST, 375 minutes and ₹ were
// hardcoded across the engine and UI; scenarios now carry their market.
// Pure data, no 'server-only': engine, agents and UI all use it.
// Written by Claude at Bhavya's request (2026-10-03).
// ============================================================================

export interface MarketSpec {
  exchange: 'NSE' | 'NYSE' | 'NASDAQ' | 'LSE'
  /** time-zone label shown next to clock times */
  tz: 'IST' | 'ET' | 'UK'
  /** the opening bell, in minutes after midnight local time */
  openMinuteOfDay: number
  /** minutes from the opening bell to the close: the engine's session length */
  sessionMinutes: number
  currency: 'INR' | 'USD' | 'GBP'
  currencySymbol: '₹' | '$' | '£'
  /** number formatting (₹1,00,000 vs $100,000 vs £100,000) */
  locale: 'en-IN' | 'en-US' | 'en-GB'
  /** per-stock volatility pauses (US Limit Up-Limit Down); absent = none (ADR-013) */
  volatilityHalts?: { bandPct: number; pauseMinutes: number }
}

export const NSE: MarketSpec = { exchange: 'NSE', tz: 'IST', openMinuteOfDay: 9 * 60 + 15, sessionMinutes: 375, currency: 'INR', currencySymbol: '₹', locale: 'en-IN' }
export const NYSE: MarketSpec = { exchange: 'NYSE', tz: 'ET', openMinuteOfDay: 9 * 60 + 30, sessionMinutes: 390, currency: 'USD', currencySymbol: '$', locale: 'en-US', volatilityHalts: { bandPct: 0.10, pauseMinutes: 5 } }
// NASDAQ (ADR-016): same hours as NYSE; LULD covers every US-listed stock, so the same
// pause rule applies. Simplification, as for NYSE: one 10% band (the real band is 5% for
// S&P 500 / Russell 1000 stocks such as AAPL and NFLX).
export const NASDAQ: MarketSpec = { ...NYSE, exchange: 'NASDAQ' }
// London Stock Exchange (ADR-016): continuous trading 08:00–16:30 UK time. LSE's own
// per-stock price-monitoring auctions are NOT simulated (thresholds vary by stock and
// are not published per day), so no volatilityHalts.
export const LSE: MarketSpec = { exchange: 'LSE', tz: 'UK', openMinuteOfDay: 8 * 60, sessionMinutes: 510, currency: 'GBP', currencySymbol: '£', locale: 'en-GB' }

/** Every market spec, by exchange (the factory picks one from a researched spec). */
export const MARKETS: Record<MarketSpec['exchange'], MarketSpec> = { NSE, NYSE, NASDAQ, LSE }

/** Session minute → "HH:MM" local market time. */
export function clockAt(minute: number, market: MarketSpec = NSE): string {
  const total = market.openMinuteOfDay + minute
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** A money amount in the market's currency, e.g. "₹1,00,000" / "$100,000". */
export function formatMoney(amount: number, market: MarketSpec = NSE, decimals = 0): string {
  const sign = amount < 0 ? '−' : ''
  return `${sign}${market.currencySymbol}${Math.abs(amount).toLocaleString(market.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
}

/** A P&L figure with an explicit sign, rounded to whole units: "+$1,234" / "−₹1,500". */
export function signedMoney(amount: number, market: MarketSpec = NSE): string {
  const rounded = Math.round(amount)
  return `${rounded >= 0 ? '+' : ''}${formatMoney(rounded, market)}`
}
