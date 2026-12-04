import { describe, it, expect } from 'vitest'
import { computeDiversificationScore, detectMistakes } from './portfolio-math'
import type { Allocation, AllocationSnapshot } from '@/types/portfolio'

const alloc = (symbol: string, currentValue: number, pnlRupees = 0): Allocation =>
  ({ symbol, shares: 1, avgCost: currentValue, currentValue, pnlRupees, pnlPct: 0 }) as Allocation

describe('portfolio results (regressions found 2026-12-04)', () => {
  it('one stock plus cash is NOT diversified (it scored 4.3/5 "excellent")', () => {
    expect(computeDiversificationScore({ SUN: alloc('SUN', 53_000) }, 107_000)).toBe(0)
    expect(computeDiversificationScore({}, 100_000)).toBe(0)
    const six = Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map(s => [s, alloc(s, 10_000)]))
    expect(computeDiversificationScore(six, 60_000)).toBe(5)
  })

  it('concentration is reported once per stock, and says "fell" only when it fell', () => {
    const snap = (sec: number, pnl: number): AllocationSnapshot => ({ atSecond: sec, reason: 'event', allocations: { SUN: alloc('SUN', 60_000, pnl) }, cash: 40_000, portfolioValue: 100_000 })
    const up = detectMistakes([snap(10, 0), snap(20, 3000), snap(30, 6000)], 999, false, [], [])
    const conc = up.filter(m => m.label.includes('Over-Concentrated'))
    expect(conc).toHaveLength(1)
    expect(conc[0].detail).not.toMatch(/fell/)
    const down = detectMistakes([snap(10, -4000)], 999, false, [], [])
    expect(down.find(m => m.label.includes('Over-Concentrated'))!.detail).toMatch(/fell/)
  })
})
