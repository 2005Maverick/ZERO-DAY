import { describe, it, expect } from 'vitest'
import { recommendNext, weaknesses, PATTERN_TOPICS, type CurriculumSession } from './index'

// ADR-017: the Curriculum agent's public interface. Written by Claude (2026-12-04).

const s = (endedAt: string, flags: Record<string, number>, scenarioId = 'COV-20', returnPct = -1): CurriculumSession => ({ scenarioId, endedAt, returnPct, flags })
const panicky = [s('2026-12-01T10:00:00Z', { panic_sell: 2 }), s('2026-12-02T10:00:00Z', { panic_sell: 3, overtrading: 1 }, 'ELEC-24')]

describe('recommendNext', () => {
  it('returns 2 drills, 1 lesson, 1 scenario, each with id, title, href and a reason', () => {
    const out = recommendNext({ sessions: panicky, completedDrills: [] })
    expect(out.map(r => r.kind)).toEqual(['drill', 'drill', 'lesson', 'scenario'])
    for (const r of out) {
      expect(r.id).toBeTruthy(); expect(r.title).toBeTruthy(); expect(r.href).toMatch(/^\//); expect(r.reason.length).toBeGreaterThan(10)
    }
  })

  it('targets the weakest pattern: panic selling → psychology/risk drills, a crash scenario, with the counts in the reason', () => {
    const out = recommendNext({ sessions: panicky, completedDrills: [] })
    const drillTopics = out.filter(r => r.kind === 'drill').map(r => r.id)
    expect(drillTopics.every(id => ['market-psychology', 'risk-management'].includes(id))).toBe(true)
    expect(out[0].reason).toBe('Monitor flagged panic sell 5 times across 2 sessions (of your last 2 sessions). This drill practises the alternative.')
    const scenario = out.find(r => r.kind === 'scenario')!
    expect(scenario.id).toBe('COV-20')               // ELEC-24 was played most recently, so not repeated
    expect(scenario.href).toBe('/sim/COV-20/live')
  })

  it('a different weakness gives a different plan (overtrading → plan/backtest, a fast tape)', () => {
    const out = recommendNext({ sessions: [s('2026-12-01T10:00:00Z', { overtrading: 4 })], completedDrills: [] })
    const drills = out.filter(r => r.kind === 'drill').map(r => r.id)
    expect(drills.some(id => ['trading-plan', 'backtesting'].includes(id))).toBe(true)
    expect(['GME-21', 'TAX-19']).toContain(out.find(r => r.kind === 'scenario')!.id)
  })

  it('never recommends a completed drill', () => {
    const first = recommendNext({ sessions: panicky, completedDrills: [] }).filter(r => r.kind === 'drill').map(r => r.id)
    const next = recommendNext({ sessions: panicky, completedDrills: first }).filter(r => r.kind === 'drill').map(r => r.id)
    expect(next.some(id => first.includes(id))).toBe(false)
    expect(next).toHaveLength(2)
  })

  it('is deterministic and does not depend on the order sessions are given in', () => {
    const a = recommendNext({ sessions: panicky, completedDrills: ['backtesting'] })
    const b = recommendNext({ sessions: [...panicky].reverse(), completedDrills: ['backtesting'] })
    expect(a).toEqual(b)
    expect(recommendNext({ sessions: panicky, completedDrills: [] })).toEqual(recommendNext({ sessions: panicky, completedDrills: [] }))
  })

  it('no sessions: a starter plan that says so; does not throw on odd input', () => {
    const out = recommendNext({ sessions: [], completedDrills: [] })
    expect(out).toHaveLength(4)
    expect(out[0].reason).toMatch(/No finished sessions yet/)
    expect(() => recommendNext({ sessions: [s('x', { panic_sell: -3, bogus: 2 })], completedDrills: ['nope'] })).not.toThrow()
  })

  it('drill and lesson links point at real Academy pages', () => {
    for (const r of recommendNext({ sessions: panicky, completedDrills: [] }).filter(r => r.kind !== 'scenario')) {
      expect(r.href).toMatch(/^\/academy\/[a-z-]+(\?drill=1)?$/)
    }
  })
})

describe('weaknesses', () => {
  it('recent sessions weigh more: a habit that stopped ranks below a current one', () => {
    const ws = weaknesses([s('2026-12-01T00:00:00Z', { revenge_trade: 3 }), s('2026-12-02T00:00:00Z', { news_reflex: 1 }), s('2026-12-03T00:00:00Z', { news_reflex: 2 })])
    expect(ws.map(w => w.kind)).toEqual(['news_reflex', 'revenge_trade'])
    expect(ws[0]).toMatchObject({ total: 3, sessions: 2 })
  })
  it('every pattern maps to at least one topic', () => {
    for (const topics of Object.values(PATTERN_TOPICS)) expect(topics.length).toBeGreaterThan(0)
  })
})
