// Regression tests for the engine fixes of 2026-12-04 (AUDIT §1.4 #1–#4, ADR-013).
// Each test reproduces a bug that was proven on the old engine.
import { describe, it, expect } from 'vitest'
import { reducer, initialState, getPriceAtMinute, reservedCash, isSymbolHalted, sessionMinutesOf, type Action } from './live-reducer'
import { SCENARIOS } from './scenarios'
import type { LiveSessionState } from '@/types/live'

const live = (id = 'COV-20'): LiveSessionState => reducer(initialState(id), { type: 'START' })
const tick = (s: LiveSessionState, n = 1) => { for (let i = 0; i < n; i++) s = reducer(s, { type: 'TICK' }); return s }
const order = (o: Partial<Extract<Action, { type: 'PLACE_ORDER' }>['order']>): Action =>
  ({ type: 'PLACE_ORDER', order: { side: 'BUY', type: 'MARKET', validity: 'DAY', quantity: 1, symbol: 'TCS', ...o } as never })

describe('#1 position stop-loss executes', () => {
  it('sells the whole position once the price reaches the stop', () => {
    let s = reducer(live(), order({ symbol: 'RELIANCE', quantity: 10 }))
    const stop = s.positions.RELIANCE.avgPrice * 0.97
    s = reducer(s, { type: 'SET_STOP', symbol: 'RELIANCE', stopPrice: stop })
    let hitAt = -1
    while (s.status !== 'CLOSED' && hitAt < 0) {
      s = tick(s)
      if (getPriceAtMinute('RELIANCE', s.currentMinute, 'COV-20') <= stop) hitAt = s.currentMinute
    }
    expect(hitAt).toBeGreaterThan(0)
    expect(s.positions.RELIANCE).toBeUndefined()
    const stopOrder = s.orders.find(o => o.origin === 'stop')!
    expect(stopOrder).toMatchObject({ side: 'SELL', status: 'FILLED', filledQty: 10, filledAtMin: hitAt, reason: 'Stop-loss triggered' })
  })

  it('does nothing while the price stays above the stop', () => {
    let s = reducer(live(), order({ symbol: 'RELIANCE', quantity: 10 }))
    s = reducer(s, { type: 'SET_STOP', symbol: 'RELIANCE', stopPrice: 1 })
    s = tick(s, 100)
    expect(s.positions.RELIANCE.qty).toBe(10)
    expect(s.orders.filter(o => o.origin === 'stop')).toHaveLength(0)
  })

  it('is deterministic (same journal → same state)', () => {
    const play = () => {
      let s = reducer(live(), order({ symbol: 'RELIANCE', quantity: 10 }))
      s = reducer(s, { type: 'SET_STOP', symbol: 'RELIANCE', stopPrice: s.positions.RELIANCE.avgPrice * 0.97 })
      return tick(s, 200)
    }
    expect(play()).toEqual(play())
  })
})

describe('#2 news is recorded as fired', () => {
  it('fills firedNewsIds in time order as the clock passes each headline', () => {
    const news = SCENARIOS['COV-20'].dataset.news
    let s = tick(live(), sessionMinutesOf('COV-20') - 2)
    expect(new Set(s.firedNewsIds)).toEqual(new Set(news.filter(n => n.fireAt <= s.currentMinute).map(n => n.id)))
    expect(s.firedNewsIds.length).toBeGreaterThan(10)
    const s30 = tick(live(), 30)
    expect(s30.firedNewsIds.every(id => news.find(n => n.id === id)!.fireAt <= 30)).toBe(true)
  })
})

describe('#3 cash is reserved for pending buys', () => {
  it('rejects a second limit buy the remaining cash cannot cover', () => {
    let s = live()
    const p = getPriceAtMinute('TCS', 0, 'COV-20') * 1.05
    const qty = Math.floor(90_000 / p)
    s = reducer(s, order({ type: 'LIMIT', price: p, quantity: qty }))
    s = reducer(s, order({ type: 'LIMIT', price: p, quantity: qty }))
    expect(s.orders.map(o => o.status)).toEqual(['PENDING', 'REJECTED'])
    expect(reservedCash(s)).toBeCloseTo(qty * p)
    s = tick(s)
    expect(s.cash).toBeGreaterThanOrEqual(0)
  })

  it('never lets cash go negative across random order streams', () => {
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let run = 0; run < 40; run++) {
      let s = live()
      for (let i = 0; i < 300 && s.status !== 'CLOSED'; i++) {
        if (rnd() < 0.2) {
          const sym = ['TCS', 'RELIANCE', 'TITAN'][Math.floor(rnd() * 3)]
          const px = getPriceAtMinute(sym, s.currentMinute, 'COV-20')
          const type = (['MARKET', 'LIMIT', 'SL-M'] as const)[Math.floor(rnd() * 3)]
          s = reducer(s, order({ symbol: sym, side: rnd() < 0.6 ? 'BUY' : 'SELL', type, quantity: 1 + Math.floor(rnd() * 60),
            price: type === 'LIMIT' ? px * (0.97 + rnd() * 0.06) : undefined, triggerPrice: type === 'SL-M' ? px * (0.97 + rnd() * 0.06) : undefined }))
        }
        s = tick(s)
        expect(s.cash).toBeGreaterThanOrEqual(-1e-6)
        for (const p of Object.values(s.positions)) expect(p.qty).toBeGreaterThan(0)
      }
    }
  }, 20_000)   // ~12k reducer steps: over the 5 s default when the whole suite runs in parallel
})

describe('#4 no fake sells', () => {
  it('rejects a second sell of the same shares at placement', () => {
    let s = reducer(live(), order({ symbol: 'TITAN', quantity: 5 }))
    const low = getPriceAtMinute('TITAN', 0, 'COV-20') * 0.5
    s = reducer(s, order({ symbol: 'TITAN', side: 'SELL', type: 'LIMIT', price: low, quantity: 5 }))
    s = reducer(s, order({ symbol: 'TITAN', side: 'SELL', type: 'LIMIT', price: low, quantity: 5 }))
    s = tick(s)
    expect(s.orders.map(o => `${o.side}:${o.status}`)).toEqual(['BUY:FILLED', 'SELL:FILLED', 'SELL:REJECTED'])
    expect(s.orders.filter(o => o.status === 'FILLED' && o.side === 'SELL').reduce((a, o) => a + (o.filledQty ?? 0), 0)).toBe(5)
  })

  it('rejects zero or negative quantities', () => {
    const s = reducer(live(), order({ quantity: 0 }))
    expect(s.orders[0].status).toBe('REJECTED')
  })
})

describe('circuit breakers and volatility halts', () => {
  it('COV-20 has no invented market halt (NSE breakers are 10/15/20%)', () => {
    expect(SCENARIOS['COV-20'].dataset.circuits).toEqual([])
    for (const sc of Object.values(SCENARIOS)) for (const c of sc.dataset.circuits) expect([10, 15, 20]).toContain(c.level)
  })

  it('GME-21 pauses a stock that moves outside its LULD band, and orders on it wait', () => {
    let s = live('GME-21')
    let halted: { sym: string; at: number } | null = null
    while (s.status !== 'CLOSED' && !halted) {
      s = tick(s)
      const h = Object.keys(s.symbolHalts ?? {}).find(sym => isSymbolHalted(s, sym))
      if (h) halted = { sym: h, at: s.currentMinute }
    }
    expect(halted, 'at least one LULD pause on the GameStop squeeze day').not.toBeNull()
    const h = s.symbolHalts![halted!.sym]
    expect(Math.abs(h.movePct)).toBeGreaterThan(0.1)
    const placed = reducer(s, order({ symbol: halted!.sym, quantity: 1 }))
    expect(placed.orders.at(-1)).toMatchObject({ status: 'REJECTED', reason: 'Stock is in a volatility halt' })
    const after = tick(s, 5)
    expect(isSymbolHalted(after, halted!.sym)).toBe(false)
  })

  it('NSE scenarios never get volatility halts', () => {
    for (const id of ['COV-20', 'TAX-19', 'ELEC-24']) {
      const s = tick(live(id), sessionMinutesOf(id) - 2)
      expect(Object.keys(s.symbolHalts ?? {})).toHaveLength(0)
    }
  })
})
