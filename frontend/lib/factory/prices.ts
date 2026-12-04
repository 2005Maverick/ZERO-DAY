import { StageError } from './llm'
import type { ResearchSpec } from './spec'
import { fetchDailyFile, fetchBaselineVol, VOL_SOURCE, VOL_WINDOW, type DailyFileOut, type FetchLike, type VolatilityFileOut } from './yahoo'

// ============================================================================
// Scenario factory, stage 2 (ADR-009/014/016): real prices for the researched spec.
// A ticker with missing or inconsistent data is rejected, never patched: a stock is
// dropped (with the reason, for REVIEW.md), a non-lead index is dropped, and the
// stage fails if the main index is unusable or fewer than 4 stocks remain.
// Written by Claude (2026-12-04).
// ============================================================================

export interface PriceStageResult {
  /** the spec minus rejected stocks/indices */
  spec: ResearchSpec
  daily: DailyFileOut
  vol: VolatilityFileOut
  rejected: { ticker: string; problems: string[] }[]
}

export const MIN_STOCKS = 4

export async function fetchPrices(spec: ResearchSpec, fetchImpl: FetchLike, now = new Date()): Promise<PriceStageResult> {
  const tickers = [...spec.stocks.map(s => s.ticker), ...spec.indices.map(i => i.ticker)]
  const { file: daily, rejected } = await fetchDailyFile(spec.id, spec.date, tickers, fetchImpl, now)

  if (Object.keys(daily.bars).length === 0) {
    const notTrading = rejected.some(r => r.problems.some(p => p.includes('is not a trading day')))
    throw new StageError('prices', notTrading
      ? `${spec.date} is not a trading day (holiday or weekend?): ${rejected.find(r => r.problems.some(p => p.includes('is not a trading day')))!.problems[0]}`
      : `no usable data for any ticker: ${rejected.map(r => `${r.ticker} (${r.problems.join('; ')})`).join(', ')}`)
  }
  const lead = spec.indices[0]
  if (!daily.bars[lead.ticker]) {
    throw new StageError('prices', `the main index ${lead.name} (${lead.ticker}) has no usable bar: ${rejected.find(r => r.ticker === lead.ticker)?.problems.join('; ')}`)
  }

  // Baseline volatility (ADR-014) for the stocks that have a bar; a failure drops the stock.
  const vol: VolatilityFileOut = {
    scenarioId: spec.id, date: spec.date, fetchedAt: now.toISOString(),
    method: `sample standard deviation of ${VOL_WINDOW} daily close-to-close log returns ending the trading day before ${spec.date}`,
    source: VOL_SOURCE, stocks: {},
  }
  for (const s of spec.stocks) {
    if (!daily.bars[s.ticker]) continue
    try {
      vol.stocks[s.symbol] = await fetchBaselineVol(s.ticker, spec.date, fetchImpl)
    } catch (err) {
      rejected.push({ ticker: s.ticker, problems: [`baseline volatility: ${err instanceof Error ? err.message : String(err)}`] })
      delete daily.bars[s.ticker]
    }
  }

  const stocks = spec.stocks.filter(s => daily.bars[s.ticker] && vol.stocks[s.symbol])
  const indices = spec.indices.filter(i => daily.bars[i.ticker])
  if (stocks.length < MIN_STOCKS) {
    throw new StageError('prices', `only ${stocks.length} stocks have usable data (need ${MIN_STOCKS}); rejected: ${rejected.map(r => `${r.ticker} (${r.problems.join('; ')})`).join(', ')}`)
  }
  return { spec: { ...spec, stocks, indices }, daily, vol, rejected }
}
