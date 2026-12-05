import { describe, it, expect } from 'vitest'
import { classifyArchetype } from './archetype'
import type { BehaviorProfile, Mistake } from './types'

// The live test of 2026-12-05: 1 trade, 0% stop losses, 13% size, a thesis, one
// news reflex. The debrief called this "The Methodical" and listed
// "Set stop losses on most or all trades" next to "SL usage 0%".
const base = {
  tradeCount: 1, slUsageRate: 0, avgPositionSizePct: 0.13, thesisRate: 1,
  newsReflexCount: 1, newsViewedRate: 0.55, pauseMinutes: 2,
} as unknown as BehaviorProfile
const mistake = (id: string) => ({ id }) as unknown as Mistake

describe('archetype card', () => {
  it('does not call an unclear session Methodical, and lists only traits that are true', () => {
    const card = classifyArchetype(base, [mistake('NO_STOP_LOSS')])
    expect(card.archetype).toBe('Developing')
    expect(card.traits).not.toContain('Set stop losses on most trades')
    expect(card.traits).toContain('Traded without stop losses')
    expect(card.traits).toContain('Traded within seconds of a headline')
    expect(card.traits.length).toBeLessThanOrEqual(3)
  })

  it('a truly methodical session gets its traits', () => {
    const card = classifyArchetype({ ...base, slUsageRate: 0.9, newsReflexCount: 0 }, [])
    expect(card.archetype).toBe('Methodical')
    expect(card.traits).toEqual([
      'Set stop losses on most or all trades',
      'Position sizes stayed within sensible bounds',
      'Engaged with news context before acting',
    ])
  })

  it('every shown trait is backed by the profile (Cowboy without a thesis problem)', () => {
    const card = classifyArchetype({ ...base, avgPositionSizePct: 0.5, thesisRate: 1 }, [mistake('OVERSIZED_POSITION'), mistake('NO_STOP_LOSS')])
    expect(card.archetype).toBe('Cowboy')
    expect(card.traits).not.toContain('Trades placed quickly after entries with little setup')
  })
})
