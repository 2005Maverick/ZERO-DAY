import { describe, it, expect } from 'vitest'
import { frontPage } from './front-page'
import type { SessionRecord } from './store'

const rec = (vs: number, ret: number, flags: Record<string, number>, flagged = Object.values(flags).reduce((a, b) => a + b, 0)): SessionRecord => ({
  id: 'x', ended_at: '2026-12-06T09:00:00Z', source: 'local',
  result: { scenarioId: 'COV-20', vsBuyAndHoldPts: vs, financial: { returnPct: ret }, behaviour: { events: flags, flaggedOrders: flagged } } as never,
})

describe('dashboard front page', () => {
  it('first visit: invites the first session, no invented numbers', () => {
    const f = frontPage([])
    expect(f.lead).toMatch(/hasn.t rung/i)
    expect(f.deck).not.toMatch(/\d/)
  })
  it('beat the market but traded on a headline', () => {
    const f = frontPage([rec(5.4, -0.01, { news_reflex: 1 })])
    expect(f.lead).toBe('You beat the market by 5.4 points,')
    expect(f.turn).toBe('but one decision was a news reflex.')
    expect(f.deck).toContain('-0.01%')
  })
  it('lost to the market with a clean sheet', () => {
    const f = frontPage([rec(-2, -3, {})])
    expect(f.lead).toBe('The market beat you by 2 points,')
    expect(f.turn).toBe('but every decision was clean.')
  })
  it('uses the most recent session and counts several flags', () => {
    const f = frontPage([rec(1, 1, {}), rec(0, 0.5, { panic_sell: 2, overtrading: 1 })])
    expect(f.lead).toBe('You matched the market,')
    expect(f.turn).toBe('and 3 decisions were flagged, mostly panic sells.')
  })
})
