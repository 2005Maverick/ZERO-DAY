import { describe, it, expect } from 'vitest'
import { filterScenarios, EMPTY_QUERY, dateKey } from './filter'
import { SCENARIOS } from '@/lib/engine/scenarios'

const ids = (q: Partial<typeof EMPTY_QUERY>) => filterScenarios(SCENARIOS, { ...EMPTY_QUERY, ...q }).map(([id]) => id)

describe('scenario library filter', () => {
  it('no filter returns every scenario, newest first', () => {
    const all = ids({})
    expect(all.sort()).toEqual(Object.keys(SCENARIOS).sort())
    const dates = filterScenarios(SCENARIOS, EMPTY_QUERY).map(([, s]) => dateKey(s))
    expect(dates).toEqual([...dates].sort((a, b) => b - a))
    expect(dates.every(d => d > 0)).toBe(true)
  })
  it('searches title, tags, tickers and company names, case- and accent-insensitive', () => {
    expect(ids({ text: 'gamestop' })).toContain('GME-21')
    expect(ids({ text: 'RELIANCE' })).toContain('COV-20')
    expect(ids({ text: 'nestle' })).toContain('ELEC-24')
    expect(ids({ text: 'zzzz-nothing' })).toEqual([])
  })
  it('filters by category, exchange and difficulty', () => {
    for (const id of ids({ category: 'Earnings' })) expect(SCENARIOS[id].category).toBe('Earnings')
    expect(ids({ category: 'Squeeze' })).toEqual(['GME-21'])
    for (const id of ids({ exchange: 'NSE' })) expect(SCENARIOS[id].market.exchange).toBe('NSE')
    for (const id of ids({ maxDifficulty: 3 })) expect(SCENARIOS[id].difficulty).toBeLessThanOrEqual(3)
  })
})
