import { SCENARIOS } from '@/lib/engine/scenarios'
import { mulberry32, seedOf } from '@/lib/data/scenarios/reconstruct'

// ============================================================================
// Reactive market (ADR-015): what the crowd is calibrated to, per symbol.
// The scenario's price path (real daily OHLC + reconstructed intraday, or
// COV-20's synthetic path) is no longer the tape: it becomes the TARGET that
// anchor traders pull towards. Pure and cached per scenario.
//
// Determinism across browser and server: everything on the per-tick path uses
// only IEEE-exact operations (+ − × ÷ √, floor/round, integer PRNG), never
// log/exp/sin, whose last bit may differ between JavaScript engines.
// Written by Claude (2026-12-04).
// ============================================================================

/** Design parameters of the crowd. Provisional, like the Monitor thresholds; see ADR-015. */
export const REACTIVE_PARAMS = {
  /** Book depth per level, in currency: 2% of the 100,000 starting cash. Liquidity is scaled to the
   *  player's capital (not to real volume) so the player's orders matter; ADR-015 says so. */
  depthCash: 2000,
  /** depth grows by this factor per level away from the touch */
  depthGrowth: 0.5,
  /** levels quoted per side; beyond them the remainder fills at the last level */
  maxLevels: 60,
  /** level spacing as a fraction of the target's 1-minute volatility */
  levelOfSigma: 0.25,
  minLevelRel: 0.00005,
  /** market maker: spread widening per depth-unit of |inventory| (capped at 2x); inventory laid off per minute */
  mmSkew: 0.01,
  mmLayoff: 0.1,
  /** anchor (fundamental) traders */
  anchorAgents: 3, anchorStrength: 0.15, anchorNoise: 0.3, anchorMaxLevels: 40,
  /** momentum chasers */
  momentumAgents: 2, momentumStrength: 0.5, momentumThreshold: 0.4,
  /** contrarian bargain hunters */
  contrarianThresholdLevels: 6, contrarianStrength: 0.1,
  /** forced sellers / short coverers: trigger in σ of a 1-minute move, size, release per minute, cap */
  forcedTriggerSigma: 2.5, forcedSize: 2, forcedRelease: 0.5, forcedCap: 40,
  /** noise traders: base count, extra count scaled by volatility, size scale, Pareto cap and tail index (1 or 2) */
  noiseBase: 3, noiseExtra: 3, noiseSize: 0.2, noiseCap: 100, noiseTail: 1,
  /** EWMA weights */
  volAlpha: 0.1, momAlpha: 0.3, anchorAlpha: 0.05,
} as const

export interface SymbolCalibration {
  /** target price per session minute (the scenario path, linearly interpolated between bar closes) */
  target: number[]
  /** the target's 1-minute volatility, relative (from the day's range, as in reconstruct.ts) */
  sigma1: number
  /** spacing between book levels, relative */
  level: number
  /** shares per book level at the touch */
  depth: number
  /** price tick */
  tick: number
  open: number
  prevClose: number
}

const cache = new Map<string, Record<string, SymbolCalibration>>()

export function calibrationFor(scenarioId: string): Record<string, SymbolCalibration> {
  const hit = cache.get(scenarioId)
  if (hit) return hit
  const sc = SCENARIOS[scenarioId]
  if (!sc) throw new Error(`Unknown scenario: ${scenarioId}`)
  const n = sc.market.sessionMinutes
  const tick = sc.market.currency === 'INR' ? 0.05 : 0.01
  const out: Record<string, SymbolCalibration> = {}
  for (const [sym, tl] of Object.entries(sc.dataset.timeline)) {
    const bars = tl.bars
    if (!bars.length) throw new Error(`${scenarioId}/${sym}: no bars to calibrate to`)
    const open = bars[0].open
    // Knots: the open at minute 0, each bar's close at its last minute.
    const knots: [number, number][] = [[0, open], ...bars.map((b, k) => [Math.min(n - 1, b.minute + 4), b.close] as [number, number])]
    const target = new Array<number>(n)
    let k = 0
    for (let m = 0; m < n; m++) {
      while (k < knots.length - 2 && knots[k + 1][0] < m) k++
      const [m0, p0] = knots[k], [m1, p1] = knots[Math.min(k + 1, knots.length - 1)]
      target[m] = m1 === m0 || m >= m1 ? p1 : p0 + ((p1 - p0) * (m - m0)) / (m1 - m0)
    }
    const high = Math.max(...bars.map(b => b.high)), low = Math.min(...bars.map(b => b.low))
    const sigma1 = Math.max((high - low) / (2.5 * Math.sqrt(n)) / open, 0.0002)
    out[sym] = {
      target, sigma1, open, prevClose: tl.prevClose, tick,
      level: Math.max(sigma1 * REACTIVE_PARAMS.levelOfSigma, REACTIVE_PARAMS.minLevelRel),
      depth: REACTIVE_PARAMS.depthCash / open,
    }
  }
  cache.set(scenarioId, out)
  return out
}

// ─── Seeded randomness (exact operations only) ──────────────

/** A PRNG for one (scenario, seed, symbol, minute): the same inputs always give the same stream. */
export function rngFor(scenarioId: string, seed: number, symbol: string, minute: number): () => number {
  return mulberry32(seedOf(`${scenarioId}|${seed}|${symbol}|${minute}`))
}

const SQRT3 = Math.sqrt(3)
/** Approximately standard normal (Irwin–Hall, 4 uniforms): no log/cos, so bit-identical everywhere. */
export function normalish(rand: () => number): number {
  return (rand() + rand() + rand() + rand() - 2) * SQRT3
}

/** Pareto size ≥ 1 with tail index 1 or 2, capped: heavy-tailed order sizes using only ÷ and √. */
export function paretoSize(rand: () => number, alpha: number, cap: number): number {
  const u = Math.max(rand(), 1e-9)
  return Math.min(cap, alpha === 1 ? 1 / u : 1 / Math.sqrt(u))
}
