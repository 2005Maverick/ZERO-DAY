import type { FetchLike } from '../yahoo'
import nflx from './yahoo-2019-07-18.json'
import barc from './yahoo-2016-06-24-barc.json'

// Recorded Yahoo chart-API responses (2026-12-04, trimmed to the fields the code
// reads), replayed by URL so the factory's tests never touch the network.
// Recorded with now = FIXTURE_NOW (it sets the split lookup's period2).
// Written by Claude (2026-12-04).

export const FIXTURE_NOW = new Date('2026-12-04T00:00:00Z')
type Recorded = Record<string, { status: number; body: unknown }>
const ALL: Recorded = { ...(nflx as Recorded), ...(barc as Recorded) }

export function fixtureFetch(extra: Recorded = {}): FetchLike & { urls: string[] } {
  const urls: string[] = []
  const f = async (url: string) => {
    urls.push(url)
    const r = extra[url] ?? ALL[url]
    if (!r) throw new Error(`fixtureFetch: no recorded response for ${url}`)
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body }
  }
  return Object.assign(f, { urls })
}

/** The recorded body of the first URL for a ticker+interval, served for ANY dates (non-trading-day tests). */
export function anyDateFetch(): FetchLike {
  return async (url: string) => {
    const key = Object.keys(ALL).find(k => k.split('?')[0] === url.split('?')[0] && k.includes('interval=1d&events') === url.includes('interval=1d&events') && k.includes('1mo') === url.includes('1mo'))
    if (!key) throw new Error(`anyDateFetch: nothing recorded like ${url}`)
    const r = ALL[key]
    return { ok: r.status < 300, status: r.status, json: async () => r.body }
  }
}
