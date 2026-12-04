import { describe, it, expect, beforeEach } from 'vitest'
import { readTrace, saveTraceFor } from './tracer'

// The debrief's trace storage (2026-12-05 fix): per-day copies, no cross-day leakage.
const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  ;(globalThis as Record<string, unknown>).window = globalThis
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
  }
})
const trace = (scenarioId: string | null, n = 2) => JSON.stringify({ sessionId: `s-${scenarioId}`, startedAt: 0, events: [
  { t: 0, simMinute: 0, kind: 'session_start', data: scenarioId ? { scenarioId } : { startingCash: 1 } },
  ...Array.from({ length: n - 1 }, (_, i) => ({ t: i + 1, simMinute: i + 1, kind: 'order_placed' })),
] })

describe('debrief trace storage', () => {
  it('a finished day keeps its own copy, read even after another session replaced the shared trace', () => {
    store.set('zdm-trace', trace('GME-21'))
    saveTraceFor('GME-21')
    store.set('zdm-trace', trace('COV-20'))
    expect(readTrace('GME-21')?.sessionId).toBe('s-GME-21')
    expect(readTrace('COV-20')?.sessionId).toBe('s-COV-20')
  })
  it("never shows another day's shared trace", () => {
    store.set('zdm-trace', trace('COV-20'))
    expect(readTrace('TAX-19')).toBeNull()
  })
  it('untagged (older) traces are still accepted; empty traces are never saved per day', () => {
    store.set('zdm-trace', trace(null))
    expect(readTrace('TAX-19')?.sessionId).toBe('s-null')
    store.set('zdm-trace', JSON.stringify({ sessionId: 'e', startedAt: 0, events: [] }))
    saveTraceFor('ELEC-24')
    expect(store.has('zdm-trace:ELEC-24')).toBe(false)
  })
})
