import { describe, it, expect } from 'vitest'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { buy, drive, findMoment, px, qtyFor, sell, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { monitorSession } from '@/lib/monitor/monitor'
import { scorecard } from '@/lib/scoring/scorecard'
import { JournalSchema } from '@/lib/session/action-schema'
import { reducer, initialState } from '@/lib/engine/live-reducer'
import { planDirector, marketMoves, ILLUSTRATIVE_LABEL, type DirectorInput } from './index'

// ADR-017: the Director. Written by Claude (2026-12-04).

const sess = (endedAt: string, flags: Record<string, number>) => ({ scenarioId: 'COV-20', endedAt, returnPct: -2, flags })
const panicky = [sess('2026-12-01T00:00:00Z', { panic_sell: 2 }), sess('2026-12-02T00:00:00Z', { panic_sell: 1, overtrading: 1 })]
const input = (over: Partial<DirectorInput> = {}): DirectorInput => ({ sessions: panicky, dataset: COV20_DATASET, enabled: true, ...over })

describe('planDirector', () => {
  it('targets the weakest pattern and says why, with the counts', () => {
    const plan = planDirector(input())
    expect(plan.target).toBe('panic_sell')
    expect(plan.basis).toBe('Monitor flagged panic selling 3 times across your last 2 sessions, more than any other pattern.')
    expect(plan.items.filter(i => i.kind === 'pause')).toHaveLength(2)
    expect(plan.items.filter(i => i.kind === 'pressure')).toHaveLength(2)
  })

  it('panic-sell pauses land on falling moments; items are spaced, away from the open and close', () => {
    const plan = planDirector(input())
    const moves = new Map(marketMoves(COV20_DATASET).map(m => [m.minute, m.movePct]))
    for (const p of plan.items.filter(i => i.kind === 'pause')) expect(moves.get(p.minute)!).toBeLessThan(0)
    const minutes = plan.items.map(i => i.minute)
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b))
    for (let i = 1; i < minutes.length; i++) expect(minutes[i] - minutes[i - 1]).toBeGreaterThanOrEqual(27)
    for (const m of minutes) { expect(m).toBeGreaterThanOrEqual(15); expect(m).toBeLessThanOrEqual(375 - 15) }
  })

  it('every pressure post is labelled Illustrative and contains no numbers (it cannot pass as market data)', () => {
    for (const p of planDirector(input()).items) {
      if (p.kind === 'pressure') { expect(p.label).toBe(ILLUSTRATIVE_LABEL); expect(p.text).not.toMatch(/\d/) }
    }
  })

  it('deterministic: same input → same plan and planId; different history → different plan', () => {
    expect(planDirector(input())).toEqual(planDirector(input()))
    const other = planDirector(input({ sessions: [sess('2026-12-01T00:00:00Z', { oversized_position: 3 })] }))
    expect(other.target).toBe('oversized_position')
    expect(other.planId).not.toBe(planDirector(input()).planId)
  })

  it('never alters historical prices or real headlines', () => {
    for (const id of Object.keys(SCENARIOS)) {
      const ds = SCENARIOS[id].dataset
      const before = JSON.stringify(ds)
      planDirector({ sessions: panicky, dataset: ds, enabled: true })
      planDirector({ sessions: [sess('2026-12-01T00:00:00Z', { news_reflex: 2 })], dataset: ds, enabled: true })
      expect(JSON.stringify(ds)).toBe(before)
    }
  })

  it('news_reflex: pauses come right after the scenario\'s important headlines', () => {
    const plan = planDirector(input({ sessions: [sess('2026-12-01T00:00:00Z', { news_reflex: 2 })] }))
    const after = new Set(COV20_DATASET.news.filter(n => n.severity === 'high' || n.severity === 'critical').map(n => n.fireAt + 1))
    expect(plan.items.filter(i => i.kind === 'pause').some(p => after.has(p.minute))).toBe(true)
  })

  it('switched off, or nothing to target → an empty plan that says why', () => {
    expect(planDirector(input({ enabled: false }))).toMatchObject({ target: null, items: [], basis: 'The Director is switched off.' })
    expect(planDirector(input({ sessions: [] }))).toMatchObject({ target: null, items: [] })
    expect(planDirector(input({ sessions: [sess('2026-12-01T00:00:00Z', {})] })).basis).toMatch(/No pattern stood out/)
  })

  it('archetype is a fallback only when Monitor flagged nothing', () => {
    expect(planDirector(input({ sessions: [sess('2026-12-01T00:00:00Z', {})], archetype: 'RevengeTrader' })).target).toBe('revenge_trade')
    expect(planDirector(input({ archetype: 'RevengeTrader' })).target).toBe('panic_sell')
  })

  it('works for every playable scenario', () => {
    for (const id of Object.keys(SCENARIOS)) {
      const plan = planDirector({ sessions: panicky, dataset: SCENARIOS[id].dataset, enabled: true })
      expect(plan.items.length).toBeGreaterThan(0)
    }
  })
})

describe('the journaled plan keeps replay exact (ADR-005)', () => {
  const loss = findMoment('a 5-minute loss', (s, m) => m > 20 && m + 5 < 70 && px(s, m + 5) < px(s, m) * 0.998)
  const q = qtyFor(loss.symbol, loss.minute, 15_000)
  const steps = [loss.minute, buy(loss.symbol, q), 5, sell(loss.symbol, q), 2, buy('TCS', qtyFor('TCS', loss.minute + 7, 30_000)), 10]
  const plain = drive(steps)
  const directed = drive([{ type: 'DIRECTOR_PLAN', planId: 'abc', target: 'panic_sell' }, ...steps.slice(0, 4), { type: 'PAUSE' }, { type: 'RESUME' }, ...steps.slice(4)])

  it('DIRECTOR_PLAN is a no-op for the engine', () => {
    const s = initialState('COV-20')
    expect(reducer(s, { type: 'DIRECTOR_PLAN', planId: 'x', target: null })).toBe(s)
  })

  it('Monitor finds the same events and the scorecard is the same, with or without the Director', () => {
    const strip = (es: ReturnType<typeof monitorSession>) => es.map(e => ({ kind: e.kind, simMinute: e.simMinute, symbol: e.symbol }))
    expect(strip(monitorSession(directed.entries, COV20_DATASET))).toEqual(strip(monitorSession(plain.entries, COV20_DATASET)))
    expect(scorecard(directed.entries, COV20_DATASET).financial).toEqual(scorecard(plain.entries, COV20_DATASET).financial)
    expect(directed.live.cash).toBe(plain.live.cash)
  })

  it('the demo request schema accepts a journal with the plan in it', () => {
    expect(JournalSchema.safeParse(JSON.parse(JSON.stringify(directed.entries))).success).toBe(true)
  })
})
