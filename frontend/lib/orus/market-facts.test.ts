import { describe, it, expect } from 'vitest'
import { marketFacts, allowedFrom, groundText } from './market-facts'
import { SCENARIOS } from '@/lib/engine/scenarios'

const cov = SCENARIOS['COV-20']
// The live test of 2026-12-06: one BUY of 10 INDIGO at 09:56 (minute 41).
const facts = marketFacts(cov.dataset, cov.market, [41], ['INDIGO'])
const trades = [{ ref: 'Trade 1', side: 'BUY', symbol: 'INDIGO', qty: 10, price: 1136.49, timeStr: '09:56 IST' }]
const allowed = allowedFrom([{ trades, profile: { dayPnL: -13, dayPnLPct: -0.01 }, market_facts: facts }, cov.dateLabel])

describe('market facts for the debrief', () => {
  it("gives the scenario's real NIFTY path (opens flat, closes about 7.5% down)", () => {
    const n = facts.indices.NIFTY
    expect(n).toBeDefined()
    expect(Math.abs(n.openPct)).toBeLessThan(0.5)
    expect(n.closePct).toBeCloseTo(-7.51, 1)
    expect(n.lowPct).toBeLessThanOrEqual(n.closePct)
    expect(n.atTrades[0].time).toBe('09:56')
    expect(facts.stocks.INDIGO.atTrades).toHaveLength(1)
    expect(facts.session).toEqual({ opens: '09:15', closes: '15:30' })
    expect(facts.news.length).toBeGreaterThan(0)
  })
})

describe('grounding the story', () => {
  it("drops the invented moves from the live test and keeps the trade's real facts", () => {
    const story = [
      'The morning of 9 March 2020 opened under a cloud of global panic.',
      'The market reacted with a quick dip, NIFTY slipping about 0.4% in the next two minutes.',
      'The trader placed a market BUY order for 10 shares of INDIGO at 09:56 at ₹1136.49.',
      `At that moment the NIFTY was hovering near its intra-session low, down roughly 0.8% from the open.`,
      'The session ended with a loss of ₹13.',
    ].join(' ')
    const { text, dropped } = groundText(story, allowed)
    expect(text).toContain('₹1136.49')
    expect(text).toContain('loss of ₹13')
    expect(text).toContain('9 March 2020')
    expect(dropped).toHaveLength(2)
    expect(text).not.toMatch(/0\.4%|0\.8%/)
  })

  it('accepts real index figures, rounded as people write them', () => {
    const n = facts.indices.NIFTY
    const line = `NIFTY was ${Math.abs(n.atTrades[0].pct).toFixed(1)}% down at 09:56 and closed at ${Math.round(n.close).toLocaleString('en-IN')}.`
    expect(groundText(line, allowed).dropped).toEqual([])
  })

  it("a real figure for one instrument does not vouch for another", () => {
    const gold = facts.indices.GOLD.closePct
    expect(groundText(`GOLD ended ${Math.abs(gold).toFixed(2)}% higher.`, allowed).dropped).toEqual([])
    expect(groundText(`NIFTY slipped ${Math.abs(gold).toFixed(2)}%.`, allowed).dropped).toHaveLength(1)
  })

  it('drops a sentence with a time that never happened, keeps paragraphs and small counts', () => {
    const { text, dropped } = groundText('You placed 1 trade in 5 minutes.\nAt 11:11 you froze.', allowed)
    expect(text).toBe('You placed 1 trade in 5 minutes.')
    expect(dropped).toEqual(['At 11:11 you froze.'])
  })
})
