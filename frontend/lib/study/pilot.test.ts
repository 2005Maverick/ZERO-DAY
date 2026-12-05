import { describe, it, expect } from 'vitest'
import { runPilot, DEFAULT_PILOT, botSession } from './pilot'
import { monitorSession } from '@/lib/monitor/monitor'
import { SCENARIOS } from '@/lib/engine/scenarios'

// Small, fast checks of the SIMULATED pilot (the full run is `npm run study:pilot`).
describe('simulated study pilot', () => {
  it('bots trade through the real engine and the real Monitor flags them', () => {
    let s = 9
    const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    const j = botSession('COV-20', { oversize: 0.9, panic: 0.9, averageDown: 0.9, newsReflex: 0.9, overtrade: 0.5 }, rand)
    expect(j.live.orders.length).toBeGreaterThan(5)
    expect(j.live.cash).toBeGreaterThanOrEqual(0)
    expect(monitorSession(j.entries, SCENARIOS['COV-20'].dataset).length).toBeGreaterThan(0)
  })

  it('is deterministic and produces one row per session', () => {
    const cfg = { ...DEFAULT_PILOT, perArm: 3, sessionsEach: 3 }
    const a = runPilot(cfg), b = runPilot(cfg)
    expect(a.rows).toEqual(b.rows)
    expect(a.rows).toHaveLength(3 * 3 * 2)
    expect(a.comparisons).toHaveLength(1)
  })

  it('with no assumed coach effect, the arms are not systematically different', () => {
    const r = runPilot({ ...DEFAULT_PILOT, perArm: 6, sessionsEach: 3, coachEffect: 0 })
    const t = r.comparisons[0].test
    expect(t === null || t.pLess > 0.01).toBe(true)
  })
})
