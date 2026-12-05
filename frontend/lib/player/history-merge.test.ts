import { it, expect } from 'vitest'
import { readHistory, appendHistory, HISTORY_KEY } from './history'
import { PROGRESS_KEY, emptyProgress } from '@/lib/progress/store'

const result = (scenarioId: string, ret: number) => ({ version: 1, scenarioId, reachedClose: true, lastMinute: 375,
  financial: { returnPct: ret }, behaviour: { events: { panic_sell: 1 }, acceptedOrders: 3 }, baselines: {}, vsBuyAndHoldPts: 0 })

it('the Director/Curriculum history includes sessions from the progress record, without duplicates', () => {
  const m = new Map<string, string>()
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  m.set(PROGRESS_KEY, JSON.stringify({ ...emptyProgress(), sessions: [
    { id: 'a', ended_at: '2026-12-04T10:00:00.000Z', result: result('COV-20', 1.5), source: 'local' },
    { id: 'b', ended_at: '2026-12-04T11:00:00.000Z', result: result('GME-21', -2), source: 'local' },
  ] }))
  appendHistory({ key: 'own', scenarioId: 'GME-21', endedAt: '2026-12-04T11:01:00.000Z', returnPct: -2, flags: {}, acceptedOrders: 3, directorTarget: 'panic_sell' }, store)
  const h = readHistory(store)
  expect(h.map(r => [r.scenarioId, r.key.startsWith('progress:') ? 'progress' : 'own'])).toEqual([['COV-20', 'progress'], ['GME-21', 'own']])
  expect(h[0].flags).toEqual({ panic_sell: 1 })
  expect(JSON.parse(m.get(HISTORY_KEY)!)).toHaveLength(1)   // the merge never writes progress rows into this store
})
