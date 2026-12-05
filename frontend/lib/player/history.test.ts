import { describe, it, expect, vi } from 'vitest'
import { buy, drive, findMoment, px, qtyFor, sell, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { appendHistory, readHistory, recordFromJournal, HISTORY_KEY } from './history'

// ADR-017: the local player-model history. Written by Claude (2026-12-04).

function memStore() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, m }
}

const loss = findMoment('a 5-minute loss', (s, m) => m > 20 && m + 5 < 70 && px(s, m + 5) < px(s, m) * 0.998)
const q = qtyFor(loss.symbol, loss.minute, 15_000)
const session = drive([loss.minute, buy(loss.symbol, q), 5, sell(loss.symbol, q), 2, buy('TCS', qtyFor('TCS', loss.minute + 7, 30_000)), { type: 'END' }])

describe('session history', () => {
  it('a record from the journal carries Monitor\'s counts (by replay)', () => {
    const r = recordFromJournal(session.entries, COV20_DATASET, new Date('2026-12-04T10:00:00Z'), 'panic_sell')!
    expect(r.flags.revenge_trade).toBe(1)
    expect(r).toMatchObject({ scenarioId: 'COV-20', endedAt: '2026-12-04T10:00:00.000Z', directorTarget: 'panic_sell' })
    expect(r.acceptedOrders).toBe(3)
    expect(recordFromJournal([], COV20_DATASET, new Date())).toBeNull()
  })

  it('append de-duplicates by key; read returns oldest first', () => {
    const store = memStore()
    const r = recordFromJournal(session.entries, COV20_DATASET, new Date('2026-12-04T10:00:00Z'))!
    appendHistory(r, store)
    appendHistory(r, store)
    appendHistory({ ...r, key: 'other', endedAt: '2026-12-05T00:00:00.000Z' }, store)
    expect(readHistory(store).map(x => x.key)).toEqual([r.key, 'other'])
  })

  it('corrupt storage is ignored with a warning, not thrown', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = memStore()
    store.m.set(HISTORY_KEY, '{nope')
    expect(readHistory(store)).toEqual([])
    store.m.set(HISTORY_KEY, JSON.stringify([{ key: 1 }]))
    expect(readHistory(store)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
