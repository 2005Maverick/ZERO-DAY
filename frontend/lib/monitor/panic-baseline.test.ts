// panic_sell's per-stock volatility baseline (ADR-014).
import { describe, it, expect } from 'vitest'
import { panicSell } from './rules-bhavya'
import { MONITOR_THRESHOLDS as T } from './thresholds'
import { SCENARIOS } from '@/lib/engine/scenarios'

// avg cost 100, previous close 100, price `now` at minute 30 and 1% higher 15 minutes earlier.
const ctx = (symbol: string, now: number, baselineVol?: Record<string, number>) => ({
  now: 30,
  order: { id: 'o2', side: 'SELL', type: 'MARKET', symbol, quantity: 5 },
  before: { positions: { [symbol]: { symbol, qty: 10, avgPrice: 100, realisedPnL: 0 } } },
  price: (_s: string, minute = 30) => (minute === 30 ? now : now * 1.01),
  prevClose: () => 100,
  scenario: { baselineVol },
}) as unknown as Parameters<typeof panicSell>[0]

describe('panic_sell volatility baseline', () => {
  it('a 6% drop is a panic for a calm stock (σ 1%) but not for a wild one (σ 20%)', () => {
    expect(panicSell(ctx('CALM', 94, { CALM: 0.01 }))?.kind).toBe('panic_sell')
    expect(panicSell(ctx('WILD', 94, { WILD: 0.20 }))).toBeNull()
  })

  it('the wild stock needs a drop of 2σ (40%) before it counts', () => {
    expect(panicSell(ctx('WILD', 61, { WILD: 0.20 }))).toBeNull()
    const e = panicSell(ctx('WILD', 59, { WILD: 0.20 }))!
    expect(e.kind).toBe('panic_sell')
    expect(e.facts).toMatchObject({ redThresholdPct: 40, normalDailyMovePct: 20 })
  })

  it('never goes below the 5% floor, and without a baseline it is the old rule', () => {
    expect(panicSell(ctx('X', 96, { X: 0.001 }))).toBeNull()
    expect(panicSell(ctx('X', 94, { X: 0.001 }))?.facts.redThresholdPct).toBe(5)
    expect(panicSell(ctx('X', 94))?.facts).toMatchObject({ redThresholdPct: 5, normalDailyMovePct: 0 })
  })

  it('every playable stock has a real pre-scenario baseline', () => {
    for (const [id, sc] of Object.entries(SCENARIOS)) {
      for (const sym of Object.keys(sc.dataset.timeline)) {
        const v = sc.dataset.baselineVol?.[sym]
        expect(v, `${id} ${sym}`).toBeGreaterThan(0.003)
        expect(v, `${id} ${sym}`).toBeLessThan(0.5)
      }
    }
    expect(SCENARIOS['GME-21'].dataset.baselineVol!.GME).toBeGreaterThan(T.panicDayDropPct)
  })
})
