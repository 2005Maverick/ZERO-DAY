import { reducer, initialState, priceOf, sessionMinutesOf, symbolsOf, type Action } from '@/lib/engine/live-reducer'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { logReturns as pathLogReturns, minutePath, mulberry32, seedOf, type DailyBar } from '@/lib/data/scenarios/reconstruct'
import type { DailyFile, ScenarioManifest } from '@/lib/data/scenarios/manifest'
import { TAX19_MANIFEST } from '@/lib/data/scenarios/tax-19/manifest'
import { ELEC24_MANIFEST } from '@/lib/data/scenarios/elec-24/manifest'
import { GME21_MANIFEST } from '@/lib/data/scenarios/gme-21/manifest'
import tax19Daily from '@/lib/data/scenarios/tax-19/daily.json'
import elec24Daily from '@/lib/data/scenarios/elec-24/daily.json'
import gme21Daily from '@/lib/data/scenarios/gme-21/daily.json'
import { calibrationFor } from './calibration'
import type { DailyOHLC } from './realism'
import type { LiveSessionState } from '@/types/live'

// ============================================================================
// Price-path generators for the realism evaluation (ADR-015) and its tests.
// Each returns one price per session minute for every symbol of a scenario:
//   reactive    — the agent crowd, driven through the real engine (TICKs only);
//   replayPlayed— the default replay market exactly as the engine prices it
//                 (close of the 5-minute bar covering each minute);
//   replay1m    — the 1-minute reconstruction behind those bars (reconstruct.ts),
//                 manifest scenarios only (COV-20 has only 5-minute bars);
//   noAgent     — a Gaussian random walk at the target's 1-minute volatility,
//                 starting at the open: what "random prices" look like.
// Offline only. Written by Claude (2026-12-04).
// ============================================================================

export type Paths = Record<string, number[]>

const MANIFESTS: Record<string, { m: ScenarioManifest; d: DailyFile }> = {
  'TAX-19': { m: TAX19_MANIFEST, d: tax19Daily as DailyFile },
  'ELEC-24': { m: ELEC24_MANIFEST, d: elec24Daily as DailyFile },
  'GME-21': { m: GME21_MANIFEST, d: gme21Daily as DailyFile },
}

/** The day's open/high/low/close per symbol: real daily bars, or COV-20's synthetic day (from its bars). */
export function realDay(scenarioId: string): Record<string, DailyOHLC & { synthetic: boolean }> {
  const out: Record<string, DailyOHLC & { synthetic: boolean }> = {}
  const built = MANIFESTS[scenarioId]
  for (const sym of symbolsOf(scenarioId)) {
    if (built) {
      const ticker = built.m.stocks.find(s => s.symbol === sym)!.ticker
      const b = built.d.bars[ticker]
      out[sym] = { open: b.open, high: b.high, low: b.low, close: b.close, synthetic: false }
    } else {
      const bars = SCENARIOS[scenarioId].dataset.timeline[sym].bars
      out[sym] = { open: bars[0].open, high: Math.max(...bars.map(b => b.high)), low: Math.min(...bars.map(b => b.low)), close: bars.at(-1)!.close, synthetic: true }
    }
  }
  return out
}

/** Plays a session through the engine (reactive mode, no player orders unless `actions` adds some) and records the minute prices. */
export function reactivePaths(scenarioId: string, seed: number, actions: (s: LiveSessionState) => Action[] = () => []): { paths: Paths; final: LiveSessionState } {
  const n = sessionMinutesOf(scenarioId)
  const symbols = symbolsOf(scenarioId)
  let s = reducer(initialState(scenarioId), { type: 'SET_MARKET_MODE', mode: 'reactive', seed })
  s = reducer(s, { type: 'START' })
  const paths: Paths = Object.fromEntries(symbols.map(sym => [sym, [] as number[]]))
  const record = () => { for (const sym of symbols) paths[sym][s.currentMinute] = priceOf(s, sym) }
  for (;;) {
    for (const a of actions(s)) s = reducer(s, a)
    record()
    const next = reducer(s, { type: 'TICK' })
    if (next.status === 'CLOSED' || next.currentMinute <= s.currentMinute) { s = next; break }
    s = next
  }
  // Minutes skipped (none without SKIP_HALT) keep the previous price.
  for (const sym of symbols) for (let m = 0; m < n; m++) if (paths[sym][m] === undefined) paths[sym][m] = paths[sym][m - 1]
  return { paths, final: s }
}

export function replayPlayedPaths(scenarioId: string): Paths {
  const n = sessionMinutesOf(scenarioId)
  const base = initialState(scenarioId)
  return Object.fromEntries(symbolsOf(scenarioId).map(sym => [sym, Array.from({ length: n }, (_, m) => priceOf({ ...base, currentMinute: m }, sym))]))
}

/** The 1-minute reconstruction (seed variant k; k = 0 is the one the game uses). Null for COV-20. */
export function replay1mPaths(scenarioId: string, k: number): Paths | null {
  const built = MANIFESTS[scenarioId]
  if (!built) return null
  const { m, d } = built
  const n = m.market.sessionMinutes
  const suffix = k === 0 ? '' : `#${k}`
  const bar = (ticker: string): DailyBar => d.bars[ticker]
  const lead = m.indices[0]
  const market = pathLogReturns(minutePath(bar(lead.ticker), { sessionMinutes: n, seed: `${m.id}:${lead.name}${suffix}`, hints: m.hints?.[lead.name] }))
  return Object.fromEntries(m.stocks.map(s => [s.symbol,
    minutePath(bar(s.ticker), { sessionMinutes: n, seed: `${m.id}:${s.symbol}${suffix}`, hints: m.hints?.[s.symbol], market, rho: 0.6 })]))
}

export function noAgentPaths(scenarioId: string, seed: number): Paths {
  const n = sessionMinutesOf(scenarioId)
  const cal = calibrationFor(scenarioId)
  return Object.fromEntries(Object.entries(cal).map(([sym, c]) => {
    const rand = mulberry32(seedOf(`noagent|${scenarioId}|${seed}|${sym}`))
    const path = [c.open]
    for (let i = 1; i < n; i++) {
      const z = Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand())
      path.push(path[i - 1] * Math.exp(c.sigma1 * z))
    }
    return [sym, path]
  }))
}
