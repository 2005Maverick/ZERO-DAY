// ============================================================================
// Ticker items from the archive: each playable scenario's real index closes on
// its day. The landing page and the Ledger used to scroll invented "live" prices
// (NIFTY 22,475, BTC/USD 67,341) and invented activity ("Operator P. completes
// Lehman Collapse"). These are real: the daily close and the change vs the
// previous close from each scenario's committed Yahoo data. COV-20 is skipped
// because its prices are synthetic. Written by Claude (2026-12-04).
// ============================================================================

import { SCENARIOS } from '@/lib/engine/scenarios'

export interface ArchiveTick { label: string; value: string; pct: string; positive: boolean; scenarioId: string }

/** True when the scenario's prices are recorded data, not a synthetic recreation. */
export const hasRealPrices = (id: string) => !/synthetic/i.test(SCENARIOS[id]?.dataNote ?? 'synthetic')

export function archiveTicker(): ArchiveTick[] {
  const out: ArchiveTick[] = []
  for (const [id, sc] of Object.entries(SCENARIOS)) {
    if (!hasRealPrices(id)) continue
    for (const [name, series] of Object.entries(sc.dataset.indices ?? {})) {
      const last = series.at(-1)
      if (!last) continue
      const pct = last.pctChange * 100
      out.push({
        label: `${name} · ${sc.dateLabel}`,
        value: last.value.toLocaleString(sc.market.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        pct: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}`,
        positive: pct >= 0,
        scenarioId: id,
      })
    }
  }
  return out
}
