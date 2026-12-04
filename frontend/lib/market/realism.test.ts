import { describe, it, expect } from 'vitest'
import { mulberry32 } from '@/lib/data/scenarios/reconstruct'
import { autocorr, excessKurtosis, fidelity, logReturns, stylizedFacts, summarize } from './realism'

// The realism measures (ADR-015) against series whose answers are known. Written by Claude (2026-12-04).

const rand = mulberry32(42)
const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand())
const N = 20000

describe('realism measures', () => {
  it('normal returns: excess kurtosis ≈ 0, no autocorrelation', () => {
    const xs = Array.from({ length: N }, gauss)
    expect(Math.abs(excessKurtosis(xs))).toBeLessThan(0.15)
    expect(Math.abs(autocorr(xs, 1))).toBeLessThan(0.03)
    expect(Math.abs(autocorr(xs.map(Math.abs), 1))).toBeLessThan(0.03)
  })

  it('Student-t-like (normal / √(χ²/4)) returns are fat-tailed', () => {
    const xs = Array.from({ length: N }, () => gauss() / Math.sqrt((gauss() ** 2 + gauss() ** 2 + gauss() ** 2 + gauss() ** 2 + gauss() ** 2) / 5))
    expect(excessKurtosis(xs)).toBeGreaterThan(2)
  })

  it('AR(1) with φ = 0.5 has lag-1 autocorrelation ≈ 0.5', () => {
    const xs = [0]
    for (let i = 1; i < N; i++) xs.push(0.5 * xs[i - 1] + gauss())
    expect(autocorr(xs, 1)).toBeCloseTo(0.5, 1)
  })

  it('GARCH-style returns show volatility clustering in |r| but not in r', () => {
    const xs: number[] = []
    let v = 1
    for (let i = 0; i < N; i++) { const r = Math.sqrt(v) * gauss(); xs.push(r); v = 0.1 + 0.85 * v + 0.1 * r * r }
    const f = stylizedFacts(xs, 5)
    expect(f.acfAbsReturns[0]).toBeGreaterThan(0.1)
    expect(Math.abs(f.acfReturns[0])).toBeLessThan(0.05)
  })

  it('fidelity: close error, range coverage and ratio', () => {
    const real = { open: 100, high: 110, low: 90, close: 105 }
    const f = fidelity([100, 108, 95, 100, 104], real)
    expect(f.closeErrorPct).toBeCloseTo((1 - 104 / 105) * 100, 10)
    expect(f.rangeCoverage).toBeCloseTo(13 / 20, 10)
    expect(f.rangeRatio).toBeCloseTo(13 / 20, 10)
    expect(fidelity([80, 120, 100], real).rangeCoverage).toBe(1)
  })

  it('rejects bad input instead of returning garbage', () => {
    expect(() => logReturns([1, 0, 2])).toThrow(/non-positive/)
    expect(() => logReturns([1, 2], 0)).toThrow(/positive integer/)
    expect(() => fidelity([], { open: 1, high: 1, low: 1, close: 1 })).toThrow(/empty/)
    expect(logReturns([1, 2, 4, 8, 16], 2)).toEqual([Math.log(4), Math.log(4)])
  })

  it('summarize ignores non-finite values', () => {
    expect(summarize([3, 1, NaN, 2])).toMatchObject({ n: 3, median: 2, mean: 2 })
  })
})
