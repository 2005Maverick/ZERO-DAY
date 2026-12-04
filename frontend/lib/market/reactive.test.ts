import { describe, it, expect } from 'vitest'
import type { LiveSessionState } from '@/types/live'
import { reducer, initialState, priceOf, getPriceAtMinute, symbolsOf, reservedCash, type Action } from '@/lib/engine/live-reducer'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { emptyJournal, withJournal, type Journaled } from '@/lib/session/journal'
import { replay } from '@/lib/session/replay'
import { engineFor, monitorSession } from '@/lib/monitor/monitor'
import { priceAt } from '@/lib/monitor/context'
import { marketAt } from '@/lib/agents/research/market-view'
import { scorecard, baselines } from '@/lib/scoring/scorecard'
import { mulberry32 } from '@/lib/data/scenarios/reconstruct'
import { datasetFor } from './view'
import { reactivePaths } from './harness'

// Reactive market (ADR-015): determinism, the player's impact, engine invariants,
// and that every price reader sees the crowd's prices. Written by Claude (2026-12-04).

const TICK: Action = { type: 'TICK' }
const SCEN = ['COV-20', 'TAX-19', 'ELEC-24', 'GME-21'] as const
const journaled = withJournal(reducer)
const mkt = (side: 'BUY' | 'SELL', symbol: string, quantity: number): Action =>
  ({ type: 'PLACE_ORDER', order: { symbol, side, type: 'MARKET', validity: 'DAY', quantity } })

function start(scenarioId: string, mode: 'reactive' | 'replay' | null, seed = 0): LiveSessionState {
  let s = initialState(scenarioId)
  if (mode) s = reducer(s, { type: 'SET_MARKET_MODE', mode, seed })
  return reducer(s, { type: 'START' })
}
const tickTo = (s: LiveSessionState, minute: number) => { while (s.currentMinute < minute && s.status !== 'CLOSED') s = reducer(s, TICK); return s }

/** A random reactive play-through: random orders (all types), cancels, stops, pauses, skips. */
function randomSession(scenarioId: string, seed: number): Journaled<LiveSessionState, Action> {
  const rand = mulberry32(seed)
  const symbols = symbolsOf(scenarioId)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]
  let j = journaled(emptyJournal<LiveSessionState, Action>(initialState(scenarioId)), { type: 'SET_MARKET_MODE', mode: 'reactive', seed: seed % 3 })
  j = journaled(j, { type: 'START' })
  for (let i = 0; i < 700 && j.live.status !== 'CLOSED'; i++) {
    const s = j.live
    if (rand() < 0.7) { j = journaled(j, TICK); continue }
    const symbol = pick(symbols)
    const near = () => Math.round(priceOf(s, symbol) * (0.98 + rand() * 0.04) * 100) / 100
    const r = rand()
    let a: Action
    if (r < 0.45) {
      const type = pick(['MARKET', 'MARKET', 'LIMIT', 'SL', 'SL-M'] as const)
      const side = rand() < 0.55 ? 'BUY' as const : 'SELL' as const
      const held = s.positions[symbol]?.qty ?? 0
      const quantity = side === 'SELL' && held > 0 && rand() < 0.7 ? held : 1 + Math.floor(rand() * 60)
      a = { type: 'PLACE_ORDER', order: { symbol, side, type, validity: 'DAY', quantity,
        ...(type === 'LIMIT' || type === 'SL' ? { price: near() } : {}), ...(type === 'SL' || type === 'SL-M' ? { triggerPrice: near() } : {}) } }
    } else if (r < 0.55) {
      const pending = s.orders.filter(o => o.status === 'PENDING')
      a = { type: 'CANCEL_ORDER', id: pending.length ? pick(pending).id : 'none' }
    } else if (r < 0.65) a = { type: 'SET_STOP', symbol, stopPrice: rand() < 0.2 ? null : near() }
    else if (r < 0.72) a = { type: 'PAUSE' }
    else if (r < 0.85) a = { type: 'RESUME' }
    else if (r < 0.9) a = { type: 'SKIP_HALT' }
    else if (r < 0.95) a = { type: 'SET_MARKET_MODE', mode: 'replay' }   // too late: must be a no-op
    else a = { type: 'SET_SPEED', speed: pick([1, 5, 10] as const) }
    j = journaled(j, a)
  }
  return j
}

describe('reactive market: choosing the mode', () => {
  it('replay mode (default or explicit) is the old engine: no market state, scenario prices', () => {
    for (const id of SCEN) {
      const a = tickTo(start(id, null), 50), b = tickTo(start(id, 'replay'), 50)
      expect(b).toEqual(a)
      expect('market' in a).toBe(false)
      for (const sym of symbolsOf(id)) expect(priceOf(a, sym)).toBe(getPriceAtMinute(sym, 50, id))
    }
  })

  it('is accepted only before the first tick and the first order, with a valid seed', () => {
    const s0 = reducer(initialState('TAX-19'), { type: 'START' })
    expect(reducer(s0, { type: 'SET_MARKET_MODE', mode: 'reactive' }).market).toBeDefined()
    const ticked = reducer(s0, TICK)
    expect(reducer(ticked, { type: 'SET_MARKET_MODE', mode: 'reactive' })).toBe(ticked)
    const sym = symbolsOf('TAX-19')[0]
    const ordered = reducer(s0, mkt('BUY', sym, 1))
    expect(reducer(ordered, { type: 'SET_MARKET_MODE', mode: 'reactive' })).toBe(ordered)
    for (const seed of [-1, 1.5, 2 ** 33, Number.NaN]) expect(reducer(s0, { type: 'SET_MARKET_MODE', mode: 'reactive', seed })).toBe(s0)
    expect(reducer(s0, { type: 'SET_MARKET_MODE', mode: 'bogus' as never })).toBe(s0)
    const reactive = reducer(s0, { type: 'SET_MARKET_MODE', mode: 'reactive' })
    expect('market' in reducer(reactive, { type: 'SET_MARKET_MODE', mode: 'replay' })).toBe(false)
  })
})

describe('reactive market: determinism (event sourcing, ADR-003/005)', () => {
  it('the same seed gives the same market; another seed a different one', () => {
    const a = tickTo(start('ELEC-24', 'reactive', 7), 120), b = tickTo(start('ELEC-24', 'reactive', 7), 120)
    const c = tickTo(start('ELEC-24', 'reactive', 8), 120)
    expect(b).toEqual(a)
    expect(c.market).not.toEqual(a.market)
  })

  it('replay of random reactive sessions == live state, after a JSON round trip (property)', () => {
    let fills = 0, skips = 0, limitsLater = 0
    for (let seed = 1; seed <= 48; seed++) {
      const id = SCEN[seed % SCEN.length]
      const j = randomSession(id, seed)
      const stored = JSON.parse(JSON.stringify(j.entries))
      const rebuilt = replay(engineFor(id), stored, { untilMinute: j.live.currentMinute })
      expect(rebuilt, `${id} seed ${seed}`).toEqual(j.live)
      fills += j.live.orders.filter(o => o.status === 'FILLED').length
      skips += j.entries.filter(e => e.action.type === 'SKIP_HALT').length
      limitsLater += j.live.orders.filter(o => o.type === 'LIMIT' && o.status === 'FILLED' && o.filledAtMin! > o.placedAtMin).length
    }
    // testing the test: the sessions exercise fills, halt skips and resting limits
    expect(fills).toBeGreaterThan(100)
    expect(skips).toBeGreaterThan(0)
    expect(limitsLater).toBeGreaterThan(0)
  }, 60000)
})

describe('reactive market: engine invariants still hold (ADR-013)', () => {
  it('cash never negative, no negative positions, reserved cash covered, sells never exceed holdings', () => {
    for (let seed = 101; seed <= 120; seed++) {
      const id = SCEN[seed % SCEN.length]
      const rand = mulberry32(seed)
      let s = start(id, 'reactive', seed)
      const symbols = symbolsOf(id)
      for (let i = 0; i < 500 && s.status !== 'CLOSED'; i++) {
        if (rand() < 0.75) s = reducer(s, TICK)
        else {
          const sym = symbols[Math.floor(rand() * symbols.length)]
          const big = Math.floor((s.cash * (0.3 + rand())) / priceOf(s, sym))   // sometimes more than cash allows
          s = reducer(s, rand() < 0.6 ? mkt('BUY', sym, Math.max(1, big)) : mkt('SELL', sym, 1 + Math.floor(rand() * 80)))
        }
        expect(s.cash, `seed ${seed}`).toBeGreaterThanOrEqual(-1e-6)
        expect(s.cash - reservedCash(s)).toBeGreaterThanOrEqual(-1e-6)
        for (const p of Object.values(s.positions)) expect(p.qty).toBeGreaterThan(0)
      }
      for (const o of s.orders.filter(x => x.side === 'SELL' && x.status === 'FILLED')) expect(o.filledQty).toBeLessThanOrEqual(o.quantity)
    }
  }, 30000)

  it('a market buy that its own price impact makes unaffordable is rejected, not filled into negative cash', () => {
    const id = 'GME-21', sym = symbolsOf(id)[0]
    const s = tickTo(start(id, 'reactive'), 10)
    const all = Math.floor(s.cash / priceOf(s, sym))   // affordable at the last price, not after walking the book
    const after = reducer(s, mkt('BUY', sym, all))
    expect(after.orders.at(-1)!.status).toBe('REJECTED')
    expect(after.orders.at(-1)!.reason).toMatch(/moved the price/)
    expect(after.market).toEqual(s.market)   // a rejected order leaves the book untouched
  })

  it('position stops execute against the book', () => {
    const id = 'COV-20', sym = 'INDIGO'
    let s = tickTo(start(id, 'reactive'), 5)
    s = reducer(s, mkt('BUY', sym, 20))
    const stop = priceOf(s, sym) * 0.995
    s = reducer(s, { type: 'SET_STOP', symbol: sym, stopPrice: stop })
    let hit = -1
    while (s.status !== 'CLOSED' && s.positions[sym]) { s = reducer(s, TICK); if (hit < 0 && priceOf(s, sym) <= stop) hit = s.currentMinute }
    const stopOrder = s.orders.find(o => o.origin === 'stop')
    expect(stopOrder?.status).toBe('FILLED')
    expect(stopOrder?.filledAtMin).toBe(hit)
  })
})

describe("reactive market: the player's orders move prices (the flagship objective)", () => {
  const id = 'TAX-19', sym = 'HDFCBANK', BUY_AT = 20, SELL_AT = 90

  /** Buys ~90% of cash in one stock, then dumps it all at market. */
  const player = (s: LiveSessionState): Action[] => {
    if (s.currentMinute === BUY_AT && !s.positions[sym] && s.orders.length === 0) return [mkt('BUY', sym, Math.floor((s.cash * 0.9) / priceOf(s, sym) / 1.02))]
    if (s.currentMinute === SELL_AT && s.positions[sym]) return [mkt('SELL', sym, s.positions[sym].qty)]
    return []
  }

  it('a big market sell moves the reactive price, the crowd reacts, then anchors pull it back', () => {
    const base = reactivePaths(id, 0).paths[sym]
    const { paths, final } = reactivePaths(id, 0, player)
    const withPlayer = paths[sym]
    expect(final.orders.map(o => o.status)).toEqual(['FILLED', 'FILLED'])
    // Same crowd until the player first trades.
    expect(withPlayer.slice(0, BUY_AT)).toEqual(base.slice(0, BUY_AT))
    const dropAt = withPlayer[SELL_AT] / withPlayer[SELL_AT - 1] - 1
    const baseAt = base[SELL_AT] / base[SELL_AT - 1] - 1
    expect(dropAt - baseAt).toBeLessThan(-0.003)            // the sell itself knocked the price down > 0.3%
    // The sell filled below the pre-sale price: it walked the book (slippage).
    const sell = final.orders[1]
    expect(sell.filledPrice!).toBeLessThan(withPlayer[SELL_AT - 1])
    // The crowd's paths diverge after the sale (momentum, forced flow, maker spread react)...
    expect(withPlayer.slice(SELL_AT + 1, SELL_AT + 10)).not.toEqual(base.slice(SELL_AT + 1, SELL_AT + 10))
    // ...and anchor traders pull the price back towards the scenario's path within the hour.
    const gapNow = Math.abs(withPlayer[SELL_AT] / base[SELL_AT] - 1)
    const gapLater = Math.abs(withPlayer[SELL_AT + 60] / base[SELL_AT + 60] - 1)
    expect(gapLater).toBeLessThan(gapNow)
  })

  it('the same orders in replay mode do not move the price at all', () => {
    let s = start(id, 'replay')
    const before: number[] = []
    while (s.status !== 'CLOSED' && s.currentMinute < SELL_AT + 5) {
      for (const a of player(s)) s = reducer(s, a)
      before.push(priceOf(s, sym))
      s = reducer(s, TICK)
    }
    expect(s.orders.map(o => o.status)).toEqual(['FILLED', 'FILLED'])
    expect(before).toEqual(before.map((_, m) => getPriceAtMinute(sym, m, id)))
    expect(s.orders[1].filledPrice).toBe(getPriceAtMinute(sym, SELL_AT, id))
  })
})

describe('reactive market: every price reader sees the crowd', () => {
  const j = randomSession('ELEC-24', 5)
  const steps = [...(function* () {
    let s = start('ELEC-24', 'reactive')
    for (let m = 0; m < 200; m++) { s = reducer(s, TICK); if (m % 37 === 0) yield s }
  })()]

  it('Monitor and Research views price exactly as the engine, and never past the decision minute', () => {
    const scenario = SCENARIOS['ELEC-24'].dataset
    for (const s of steps) {
      const ds = datasetFor(scenario, s)
      const view = marketAt(ds, s.currentMinute)
      for (const sym of symbolsOf('ELEC-24')) {
        for (let m = 0; m <= s.currentMinute; m++) {
          expect(priceAt(ds, sym, m)).toBe(priceOf(s, sym, m))
          expect(view.price(sym, m)).toBe(priceOf(s, sym, m))
        }
        // no bar beyond the current 5-minute bucket exists
        expect(ds.timeline[sym].bars.length).toBe(Math.floor(s.currentMinute / 5) + 1)
        expect(view.price(sym, s.currentMinute + 30)).toBe(priceOf(s, sym))
      }
    }
    expect(datasetFor(scenario, start('ELEC-24', 'replay'))).toBe(scenario)
  })

  it('Monitor runs over a reactive journal and reproduces the browser result on replay', () => {
    const scenario = SCENARIOS['ELEC-24'].dataset
    const a = monitorSession(j.entries, scenario)
    const b = monitorSession(JSON.parse(JSON.stringify(j.entries)), scenario)
    expect(b).toEqual(a)
  })

  it('scorecard: reactive baselines trade against the same crowd, deterministically', () => {
    const scenario = SCENARIOS['ELEC-24'].dataset
    const card = scorecard(j.entries, scenario)
    expect(card.marketMode).toBe('reactive')
    expect(card.baselines).toEqual(baselines(scenario, { mode: 'reactive', seed: j.live.market!.seed }))
    expect(card.baselines.buyAndHold).not.toEqual(baselines(scenario).buyAndHold)
    expect('marketMode' in scorecard([], scenario)).toBe(false)
  })
})

describe('reactive market: per-tick cost', () => {
  it('a whole session of ticks stays cheap (browser ticks every 150–1500 ms)', () => {
    const t0 = performance.now()
    const s = tickTo(start('COV-20', 'reactive'), 375)
    const perTick = (performance.now() - t0) / 375
    expect(s.status).toBe('CLOSED')
    expect(perTick).toBeLessThan(5)   // ms, generous for CI; see ADR-015 for the measured figure
    // bounded state: one bar per 5-minute bucket
    for (const sm of Object.values(s.market!.symbols)) expect(sm.bars.length).toBeLessThanOrEqual(75)
  })
})
