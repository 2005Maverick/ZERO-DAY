// ============================================================================
// Market realism (the synopsis's evaluation objective; ADR-015). Measures the
// "stylized facts" of a simulated price path's returns, the standard checks for
// agent-based markets (Cont 2001, "Empirical properties of asset returns:
// stylized facts and statistical issues", Quantitative Finance 1(2)):
//   - heavy tails: excess kurtosis of returns > 0 (a normal distribution has 0);
//   - volatility clustering: autocorrelation of |r| is positive over many lags;
//   - no linear predictability: autocorrelation of r itself is near zero;
// and fidelity to the real day: closing error and how much of the real
// high–low range the simulated path covers.
// Pure functions; offline only (uses Math.log, unlike the per-tick engine).
// Written by Claude (2026-12-04).
// ============================================================================

/** Log returns of a price path at a step of `every` points. Non-positive prices are rejected. */
export function logReturns(path: readonly number[], every = 1): number[] {
  if (!Number.isInteger(every) || every < 1) throw new Error(`logReturns: step must be a positive integer, got ${every}`)
  const out: number[] = []
  for (let i = every; i < path.length; i += every) {
    const a = path[i - every], b = path[i]
    if (!(a > 0) || !(b > 0)) throw new Error(`logReturns: non-positive price at ${i}`)
    out.push(Math.log(b / a))
  }
  return out
}

export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN)

function centralMoment(xs: readonly number[], k: number): number {
  const m = mean(xs)
  return mean(xs.map(x => (x - m) ** k))
}

/** Excess kurtosis (0 for a normal distribution). NaN when there is no variation. */
export function excessKurtosis(xs: readonly number[]): number {
  const v = centralMoment(xs, 2)
  return v > 0 ? centralMoment(xs, 4) / (v * v) - 3 : NaN
}

/** Sample autocorrelation at `lag`. NaN when there is no variation or too few points. */
export function autocorr(xs: readonly number[], lag: number): number {
  if (lag < 1 || xs.length <= lag + 1) return NaN
  const m = mean(xs)
  let num = 0, den = 0
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i] - m
    den += d * d
    if (i >= lag) num += d * (xs[i - lag] - m)
  }
  return den > 0 ? num / den : NaN
}

export interface StylizedFacts {
  n: number
  /** std of returns */
  std: number
  excessKurtosis: number
  /** ACF of r at lags 1..k */
  acfReturns: number[]
  /** ACF of |r| at lags 1..k */
  acfAbsReturns: number[]
}

export function stylizedFacts(returns: readonly number[], maxLag = 10): StylizedFacts {
  const abs = returns.map(Math.abs)
  const lags = Array.from({ length: maxLag }, (_, i) => i + 1)
  return {
    n: returns.length,
    std: Math.sqrt(centralMoment(returns, 2)),
    excessKurtosis: excessKurtosis(returns),
    acfReturns: lags.map(l => autocorr(returns, l)),
    acfAbsReturns: lags.map(l => autocorr(abs, l)),
  }
}

export interface DailyOHLC { open: number; high: number; low: number; close: number }

export interface Fidelity {
  /** |simulated close / real close − 1|, in % */
  closeErrorPct: number
  /** share of the real high–low range that the simulated range overlaps, 0..1 */
  rangeCoverage: number
  /** simulated range / real range */
  rangeRatio: number
}

export function fidelity(path: readonly number[], real: DailyOHLC): Fidelity {
  if (!path.length) throw new Error('fidelity: empty path')
  const hi = Math.max(...path), lo = Math.min(...path)
  const realRange = real.high - real.low
  const overlap = Math.max(0, Math.min(hi, real.high) - Math.max(lo, real.low))
  return {
    closeErrorPct: Math.abs(path[path.length - 1] / real.close - 1) * 100,
    rangeCoverage: realRange > 0 ? overlap / realRange : NaN,
    rangeRatio: realRange > 0 ? (hi - lo) / realRange : NaN,
  }
}

/** Mean, median and the 10th/90th percentiles of the finite values. */
export function summarize(values: readonly number[]): { n: number; mean: number; median: number; p10: number; p90: number } {
  const xs = values.filter(Number.isFinite).slice().sort((a, b) => a - b)
  const q = (p: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.max(0, Math.round(p * (xs.length - 1))))] : NaN)
  return { n: xs.length, mean: mean(xs), median: q(0.5), p10: q(0.1), p90: q(0.9) }
}
