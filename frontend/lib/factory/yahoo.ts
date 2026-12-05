import type { DailyBar } from '@/lib/data/scenarios/reconstruct'

// ============================================================================
// Scenario factory, stage 2 helpers (ADR-009/014/016): REAL daily bars and the
// pre-scenario baseline volatility from Yahoo's chart API. This is the logic of
// scripts/fetch-scenario-daily.mjs and scripts/fetch-baseline-vol.mjs as an
// importable module (the scripts now delegate here), with `fetch` injected so
// tests run on recorded JSON and never touch the network.
//
// Prices: Yahoo returns prices ADJUSTED for later splits; a trader on the day saw
// unadjusted prices, so we multiply back by every split after the date. London
// stocks are quoted in pence (currency "GBp"); we convert to pounds (÷100) and keep
// 4 decimals so no precision is lost. Validation fails loudly on bad bars.
// Written by Claude (2026-12-04).
// ============================================================================

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export interface FetchedBar extends DailyBar {
  ticker: string
  /** currency of the stored prices (after any pence → pounds conversion) */
  currency: string
  exchange: string
  date: string
  prevDate: string
  splitFactor: number
  splits: string[]
  /** set when Yahoo quoted the ticker in pence and we converted to pounds */
  convertedFrom?: 'GBp'
  source: string
}

export interface DailyFileOut {
  scenarioId: string
  date: string
  fetchedAt: string
  source: string
  bars: Record<string, FetchedBar>
}

export interface VolEntry { ticker: string; dailyVol: number; days: number; from: string; to: string; source: string }
export interface VolatilityFileOut {
  scenarioId: string
  date: string
  fetchedAt: string
  method: string
  source: string
  stocks: Record<string, VolEntry>
}

export const DAILY_SOURCE = 'Yahoo Finance chart API (daily bars, split-unadjusted by this script)'
export const VOL_SOURCE = 'Yahoo Finance chart API (daily closes)'
export const VOL_WINDOW = 20
const HEADERS = { 'user-agent': 'Mozilla/5.0' }
const DAY = 86400

interface ChartResult {
  meta: { currency?: string; exchangeName?: string; gmtoffset?: number }
  timestamp?: number[]
  indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] }
  events?: { splits?: Record<string, { date: number; numerator: number; denominator: number; splitRatio: string }> }
}

export class YahooError extends Error {
  constructor(public ticker: string, message: string) { super(`${ticker}: ${message}`); this.name = 'YahooError' }
}

export const isoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))
const epoch = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000
const ymd = (sec: number, tz: number) => new Date((sec + tz) * 1000).toISOString().slice(0, 10)

export function chartUrl(ticker: string, period1: number, period2: number, interval: '1d' | '1mo', splits: boolean): string {
  return `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${period1}&period2=${period2}&interval=${interval}${splits ? '&events=split' : ''}`
}

async function getChart(ticker: string, url: string, fetchImpl: FetchLike): Promise<ChartResult> {
  let res
  try {
    res = await fetchImpl(url, { headers: HEADERS })
  } catch (err) {
    throw new YahooError(ticker, `network error (${err instanceof Error ? err.message : String(err)})`)
  }
  type Body = { chart?: { result?: ChartResult[] | null; error?: { description?: string } | null } }
  if (!res.ok) {
    const why = ((await res.json().catch(() => null)) as Body | null)?.chart?.error?.description
    throw new YahooError(ticker, `HTTP ${res.status}${why ? ` (${why})` : ''}`)
  }
  const j = (await res.json()) as Body
  const r = j.chart?.result?.[0]
  if (!r || !r.timestamp?.length) throw new YahooError(ticker, `no data (${j.chart?.error?.description ?? 'unknown ticker or empty range'})`)
  return r
}

/** Daily rows with complete prices, dated in the exchange's local time. */
function rowsOf(r: ChartResult) {
  const tz = r.meta.gmtoffset ?? 0
  const q = r.indicators.quote[0]
  return r.timestamp!.map((ts, i) => ({ date: ymd(ts, tz), open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] ?? 0 }))
    .filter((b): b is { date: string; open: number; high: number; low: number; close: number; volume: number } =>
      b.open != null && b.high != null && b.low != null && b.close != null)
}

/** The scenario day's bar and the previous trading day's close, split-unadjusted. */
export async function fetchDailyBar(ticker: string, date: string, fetchImpl: FetchLike, nowSec = Math.floor(Date.now() / 1000)): Promise<FetchedBar> {
  if (!isoDate(date)) throw new Error(`bad date "${date}" (want YYYY-MM-DD)`)
  const day = epoch(date)
  const url = chartUrl(ticker, day - 12 * DAY, day + 2 * DAY, '1d', true)
  const r = await getChart(ticker, url, fetchImpl)
  const rows = rowsOf(r)
  const i = rows.findIndex(b => b.date === date)
  if (i < 0) throw new YahooError(ticker, `${date} is not a trading day in the data (got ${rows.map(b => b.date).join(', ') || 'nothing'})`)
  if (i < 1) throw new YahooError(ticker, `no previous trading day before ${date}`)

  // Splits after the scenario date: Yahoo's prices are divided by these; undo it.
  // A failure here is fatal for the ticker: guessing "no splits" could silently give wrong prices.
  const sr = await getChart(ticker, chartUrl(ticker, day, nowSec, '1mo', true), fetchImpl)
  const splits = Object.values(sr.events?.splits ?? {}).filter(s => s.date > day + DAY)
  const splitFactor = splits.reduce((f, s) => f * (s.numerator / s.denominator), 1)
  const pence = r.meta.currency === 'GBp'
  const scale = splitFactor / (pence ? 100 : 1)
  const decimals = pence ? 4 : 2
  const un = (n: number) => { const f = 10 ** decimals; return Math.round(n * scale * f) / f }
  const bar = rows[i], prev = rows[i - 1]
  return {
    ticker, currency: pence ? 'GBP' : (r.meta.currency ?? 'unknown'), exchange: r.meta.exchangeName ?? 'unknown',
    date, prevDate: prev.date, prevClose: un(prev.close),
    open: un(bar.open), high: un(bar.high), low: un(bar.low), close: un(bar.close),
    volume: bar.volume ? Math.round(bar.volume / splitFactor) : 0,
    splitFactor, splits: splits.map(s => `${s.splitRatio} on ${ymd(s.date, 0)}`),
    ...(pence ? { convertedFrom: 'GBp' as const } : {}),
    source: url,
  }
}

/** Problems with a bar; empty = usable. Index tickers (^…) may have zero volume. */
export function validateBar(b: FetchedBar): string[] {
  const problems: string[] = []
  if (![b.open, b.high, b.low, b.close].every(x => Number.isFinite(x) && x > 0)) problems.push('non-positive or missing price')
  if (!(b.low <= Math.min(b.open, b.close) && Math.max(b.open, b.close) <= b.high)) problems.push('OHLC inconsistent (low ≤ open,close ≤ high fails)')
  if (!(b.prevClose > 0)) problems.push('no previous close')
  if (b.high / b.low > 3) problems.push(`range ${Math.round(b.high / b.low * 100)}% of low: check for a bad print`)
  if (b.volume === 0 && !b.ticker.startsWith('^')) problems.push('zero volume')
  return problems
}

export interface DailyFetchResult {
  file: DailyFileOut
  /** tickers that could not be used, with why */
  rejected: { ticker: string; problems: string[] }[]
}

/** Fetch + validate every ticker; bad ones are rejected (left out of the file), not fatal here. */
export async function fetchDailyFile(scenarioId: string, date: string, tickers: string[], fetchImpl: FetchLike, now = new Date()): Promise<DailyFetchResult> {
  const file: DailyFileOut = { scenarioId, date, fetchedAt: now.toISOString(), source: DAILY_SOURCE, bars: {} }
  const rejected: DailyFetchResult['rejected'] = []
  for (const t of tickers) {
    try {
      const b = await fetchDailyBar(t, date, fetchImpl, Math.floor(now.getTime() / 1000))
      const problems = validateBar(b)
      if (problems.length) rejected.push({ ticker: t, problems })
      else file.bars[t] = b
    } catch (err) {
      rejected.push({ ticker: t, problems: [err instanceof Error ? err.message : String(err)] })
    }
  }
  return { file, rejected }
}

/** Sample sd of the 20 daily log returns ending the trading day BEFORE `date` (no lookahead). */
export async function fetchBaselineVol(ticker: string, date: string, fetchImpl: FetchLike): Promise<VolEntry> {
  const day = epoch(date)
  const url = chartUrl(ticker, day - 60 * DAY, day, '1d', false)
  const r = await getChart(ticker, url, fetchImpl)
  const closes = rowsOf(r).filter(b => b.date < date)
  if (closes.length < VOL_WINDOW + 1) throw new YahooError(ticker, `only ${closes.length} days before ${date}`)
  const w = closes.slice(-(VOL_WINDOW + 1))
  const rets = w.slice(1).map((b, i) => Math.log(b.close / w[i].close))
  const mean = rets.reduce((a, x) => a + x, 0) / rets.length
  const sd = Math.sqrt(rets.reduce((a, x) => a + (x - mean) ** 2, 0) / (rets.length - 1))
  return { ticker, dailyVol: Math.round(sd * 1e5) / 1e5, days: rets.length, from: w[0].date, to: w.at(-1)!.date, source: url }
}

export async function fetchVolatilityFile(scenarioId: string, date: string, pairs: { symbol: string; ticker: string }[], fetchImpl: FetchLike, now = new Date()): Promise<VolatilityFileOut> {
  const out: VolatilityFileOut = {
    scenarioId, date, fetchedAt: now.toISOString(),
    method: `sample standard deviation of ${VOL_WINDOW} daily close-to-close log returns ending the trading day before ${date}`,
    source: VOL_SOURCE, stocks: {},
  }
  for (const p of pairs) out.stocks[p.symbol] = await fetchBaselineVol(p.ticker, date, fetchImpl)
  return out
}
