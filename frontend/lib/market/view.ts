import type { LiveSessionState, StockTimeline } from '@/types/live'
import type { ScenarioDataset } from '@/lib/agents/types'

// ============================================================================
// Reactive market (ADR-015): the scenario as a session saw it. Monitor rules and
// Research tools read prices only through a ScenarioDataset (priceAt, marketAt).
// In reactive mode the prices are the crowd's, so this swaps the dataset's stock
// timelines for the session's simulated bars. Those bars stop at the state's
// current 5-minute bucket, so a view built from the state at the decision
// minute cannot contain later prices: no lookahead by construction.
// Indices (NIFTY, S&P 500, VIX) and news stay the scenario's: the player trades
// a handful of stocks and does not move the whole market (ADR-015).
// In replay mode the scenario is returned unchanged (same object).
// Written by Claude (2026-12-04).
// ============================================================================

export function datasetFor(scenario: ScenarioDataset, state: Pick<LiveSessionState, 'market'>): ScenarioDataset {
  const market = state.market
  if (!market) return scenario
  const timeline: Record<string, StockTimeline> = {}
  for (const [sym, tl] of Object.entries(scenario.timeline)) {
    const sm = market.symbols[sym]
    timeline[sym] = sm ? { symbol: tl.symbol, prevClose: tl.prevClose, bars: sm.bars } : tl
  }
  return { ...scenario, timeline }
}
