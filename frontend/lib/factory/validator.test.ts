import { describe, it, expect } from 'vitest'
import { NASDAQ, NSE, NYSE } from '@/lib/engine/markets'
import { TAX19_MANIFEST } from '@/lib/data/scenarios/tax-19/manifest'
import { ELEC24_MANIFEST } from '@/lib/data/scenarios/elec-24/manifest'
import { GME21_MANIFEST } from '@/lib/data/scenarios/gme-21/manifest'
import tax19Daily from '@/lib/data/scenarios/tax-19/daily.json'
import elec24Daily from '@/lib/data/scenarios/elec-24/daily.json'
import gme21Daily from '@/lib/data/scenarios/gme-21/daily.json'
import { checkResearchSpec, checkTimeline, leakProblems, outcomeFacts, sessionMinute } from './validator'
import { NFLX_SPEC, NFLX_TIMELINE } from './fixtures/scripted'

// Factory stage 4 (ADR-016): the deterministic checks.

describe('leakProblems: outcome language and the day\'s real closing prices', () => {
  it.each([
    'Nifty heads for its biggest single-day gain in over ten years',
    'The FTSE 100 closed the day down 3%',
    'Banks lead the worst day since 2008',
    'Stocks set for a record fall',
    'By the close the index had recovered most of its losses',
  ])('flags "%s"', text => {
    expect(leakProblems(text)).not.toEqual([])
  })

  it('flags a quoted closing price (with thousands separators)', () => {
    expect(leakProblems('FTSE trades at 6,138.69', { closes: [6138.69], highs: [], lows: [] })[0]).toMatch(/real closing/)
  })

  it('flags a quoted high or low, unless it is also an open (known at the bell)', () => {
    const facts = { closes: [], highs: [4.5755], lows: [1.31], opens: [1.31] }
    expect(leakProblems('HSBC rebounds to 4.5755', facts)).not.toEqual([])
    expect(leakProblems('Barclays opens at 1.31', facts)).toEqual([])
  })

  it.each([
    'GameStop closed yesterday at $147.98, up from under $20 at the start of the month',
    'Markets open slightly higher; traders watch the GST Council meeting',
    'Netflix reported after Wednesday\'s close',
  ])('does not flag "%s"', text => {
    expect(leakProblems(text)).toEqual([])
  })

  // The hand-written scenarios are the reference for what is allowed: no false positives.
  it.each([[TAX19_MANIFEST, tax19Daily], [ELEC24_MANIFEST, elec24Daily], [GME21_MANIFEST, gme21Daily]] as const)('accepts the hand-written %s briefing and pre-last-hour headlines', (m, daily) => {
    const facts = outcomeFacts(daily)
    expect(leakProblems(m.briefing, facts)).toEqual([])
    for (const x of m.news.filter(n => n.fireAt < m.market.sessionMinutes - 60)) expect([x.id, leakProblems(x.headline, facts)]).toEqual([x.id, []])
  })
})

describe('checkResearchSpec', () => {
  it('accepts a well-formed spec', () => {
    expect(checkResearchSpec(NFLX_SPEC)).toEqual([])
  })
  it.each([
    ['a weekend date', { date: '2019-07-20' }, /weekend/],
    ['a malformed id', { id: 'netflix' }, /id "netflix"/],
    ['an id with the wrong year', { id: 'NFLX-20' }, /year of 2019-07-18/],
    ['too few stocks', { stocks: NFLX_SPEC.stocks.slice(0, 3) }, /4–6 stocks/],
    ['a briefing that leaks the outcome', { briefing: 'Netflix will have its worst day in years.' }, /briefing describes the day's outcome/],
    ['an LSE ticker without .L', { exchange: 'LSE' as const }, /must end in "\.L"/],
    ['upper-case tags', { tags: ['Earnings', 'usa', 'nasdaq'] }, /lower-case/],
    ['duplicate tickers', { stocks: [...NFLX_SPEC.stocks.slice(0, 4), { ...NFLX_SPEC.stocks[0], symbol: 'NFLX2' }] }, /tickers must all be different/],
  ])('rejects %s', (_l, patch, problem) => {
    expect(checkResearchSpec({ ...NFLX_SPEC, ...patch }).join('\n')).toMatch(problem)
  })
  it('insists on the date the user gave', () => {
    expect(checkResearchSpec(NFLX_SPEC, '2019-07-19').join()).toMatch(/user gave the date 2019-07-19/)
  })
})

describe('checkTimeline', () => {
  it('accepts the scripted Netflix timeline (outcome language only in the last hour)', () => {
    expect(checkTimeline(NFLX_TIMELINE, NFLX_SPEC, NASDAQ)).toEqual([])
  })
  const one = (patch: Partial<(typeof NFLX_TIMELINE.headlines)[number]>, i = 1) => ({
    ...NFLX_TIMELINE, headlines: NFLX_TIMELINE.headlines.map((x, j) => (j === i ? { ...x, ...patch } : x)),
  })
  it.each([
    ['a time before the open', one({ time: '09:00' }, 0), /outside the session/],
    ['a time at the closing bell', one({ time: '16:00' }, 7), /outside the session/],
    ['a malformed time', one({ time: '9.45' }), /not HH:MM/],
    ['times out of order', one({ time: '15:50' }), /time order/],
    ['an outcome leak before the last hour', one({ headline: 'Netflix heads for its worst day since 2012' }), /not known yet/],
    ['an impact on a stock not in the scenario', one({ impacts: [{ symbol: 'TSLA', pctImpact: -0.01 }] }), /unknown symbol TSLA/],
    ['an impact as a percentage', one({ impacts: [{ symbol: 'NFLX', pctImpact: -10 }] }), /fraction/],
    ['too many invented headlines', { ...NFLX_TIMELINE, headlines: NFLX_TIMELINE.headlines.map(x => ({ ...x, illustrative: true })) }, /at most 3 illustrative/],
    ['too few headlines', { ...NFLX_TIMELINE, headlines: NFLX_TIMELINE.headlines.slice(0, 5) }, /8–10 headlines/],
  ])('rejects %s', (_l, t, problem) => {
    expect(checkTimeline(t, NFLX_SPEC, NASDAQ).join('\n')).toMatch(problem)
  })
})

describe('sessionMinute', () => {
  it('converts local exchange time to a session minute per market', () => {
    expect(sessionMinute('09:30', NYSE)).toBe(0)
    expect(sessionMinute('10:30', NSE)).toBe(75)
    expect(sessionMinute('25:99', NYSE)).toBeNull()
  })
})
