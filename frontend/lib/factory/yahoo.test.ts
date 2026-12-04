import { describe, it, expect } from 'vitest'
import { fetchDailyBar, fetchDailyFile, fetchBaselineVol, validateBar, YahooError, type FetchedBar } from './yahoo'
import { anyDateFetch, fixtureFetch, FIXTURE_NOW } from './fixtures/fixture-fetch'

// Factory stage 2 helpers (ADR-016) on recorded Yahoo responses. No network.
const nowSec = Math.floor(FIXTURE_NOW.getTime() / 1000)

describe('fetchDailyBar', () => {
  it('NFLX 18 Jul 2019: undoes the later 10:1 split, so prices are what traders saw', async () => {
    const b = await fetchDailyBar('NFLX', '2019-07-18', fixtureFetch(), nowSec)
    expect(b.splitFactor).toBe(10)
    expect(b.splits[0]).toMatch(/^10:1 on 2025-11-1/)
    expect(b.prevDate).toBe('2019-07-17')
    expect(b.prevClose).toBeGreaterThan(300)      // ~$362 before the split adjustment is undone
    expect(b.close / b.prevClose - 1).toBeLessThan(-0.08)  // the subscriber-miss drop
    expect(validateBar(b)).toEqual([])
  })

  it('BARC.L: London prices quoted in pence become pounds, at 4 decimals', async () => {
    const b = await fetchDailyBar('BARC.L', '2016-06-24', fixtureFetch(), nowSec)
    expect(b.convertedFrom).toBe('GBp')
    expect(b.currency).toBe('GBP')
    expect(b.close).toBeCloseTo(1.539, 3)
    expect(b.prevClose).toBeCloseTo(1.8695, 3)
  })

  it('a non-trading day is an explicit error', async () => {
    await expect(fetchDailyBar('NFLX', '2019-07-20', anyDateFetch(), nowSec)).rejects.toThrow(/2019-07-20 is not a trading day/)
  })

  it('an unknown ticker fails with Yahoo\'s reason', async () => {
    await expect(fetchDailyBar('NOSUCHTICKERZZ', '2019-07-18', fixtureFetch(), nowSec)).rejects.toThrow(/HTTP 404 \(No data found/)
  })

  it('a network failure is reported, not swallowed', async () => {
    const down = async () => { throw new Error('ECONNRESET') }
    await expect(fetchDailyBar('NFLX', '2019-07-18', down, nowSec)).rejects.toBeInstanceOf(YahooError)
  })

  it('rejects a malformed date before fetching', async () => {
    await expect(fetchDailyBar('NFLX', '18/07/2019', fixtureFetch(), nowSec)).rejects.toThrow(/YYYY-MM-DD/)
  })
})

describe('fetchDailyFile', () => {
  it('keeps good tickers with provenance and rejects missing ones with the reason', async () => {
    const { file, rejected } = await fetchDailyFile('NFLX-19', '2019-07-18', ['NFLX', 'ROKU', '^IXIC'], fixtureFetch(), FIXTURE_NOW)
    expect(Object.keys(file.bars).sort()).toEqual(['NFLX', '^IXIC'])
    expect(file.bars.NFLX.source).toMatch(/^https:\/\/query1\.finance\.yahoo\.com\//)
    expect(file.fetchedAt).toBe(FIXTURE_NOW.toISOString())
    expect(rejected).toEqual([{ ticker: 'ROKU', problems: [expect.stringMatching(/HTTP 400 \(Data doesn't exist/)] }])
  })
})

describe('validateBar', () => {
  const ok: FetchedBar = { ticker: 'X', currency: 'USD', exchange: 'NMS', date: '2019-07-18', prevDate: '2019-07-17', prevClose: 10, open: 10, high: 11, low: 9, close: 10.5, volume: 100, splitFactor: 1, splits: [], source: 'https://x' }
  it.each([
    ['high below the close', { high: 10.2 }, /OHLC inconsistent/],
    ['low above the open', { low: 10.1 }, /OHLC inconsistent/],
    ['no previous close', { prevClose: 0 }, /no previous close/],
    ['a range over 3×', { high: 40, low: 1 }, /bad print/],
    ['zero volume on a stock', { volume: 0 }, /zero volume/],
    ['a missing price', { close: NaN }, /missing price/],
  ])('rejects %s', (_label, patch, problem) => {
    expect(validateBar({ ...ok, ...patch }).join(' ')).toMatch(problem)
  })
  it('accepts zero volume on an index', () => {
    expect(validateBar({ ...ok, ticker: '^VIX', volume: 0 })).toEqual([])
  })
})

describe('fetchBaselineVol', () => {
  it('uses 20 returns that end before the scenario day (no lookahead)', async () => {
    const v = await fetchBaselineVol('NFLX', '2019-07-18', fixtureFetch())
    expect(v.days).toBe(20)
    expect(v.to).toBe('2019-07-17')
    expect(v.dailyVol).toBeGreaterThan(0.005)
    expect(v.dailyVol).toBeLessThan(0.1)
  })
})
