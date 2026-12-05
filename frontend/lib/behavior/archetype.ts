import type { Archetype, ArchetypeCard, BehaviorProfile, Mistake } from './types'

type Trait = { text: string; holds: (p: BehaviorProfile, has: (id: Mistake['id']) => boolean) => boolean }

// Every trait carries the test that makes it true. Only traits that hold for THIS
// session are shown: the debrief used to print all three of an archetype's bullets
// regardless ("Set stop losses on most or all trades" next to "SL usage 0%", live
// test 2026-12-05).
const ARCHETYPE_DEF: Record<Archetype, { oneLiner: string; traits: Trait[] }> = {
  Methodical: {
    oneLiner: 'Defines risk before reward, sizes small, reads the room.',
    traits: [
      { text: 'Set stop losses on most or all trades', holds: p => p.slUsageRate >= 0.7 },
      { text: 'Position sizes stayed within sensible bounds', holds: p => p.avgPositionSizePct <= 0.15 },
      { text: 'Engaged with news context before acting', holds: p => p.newsViewedRate >= 0.5 && p.newsReflexCount === 0 },
    ],
  },
  Cowboy: {
    oneLiner: 'Big sizes, no stops, fast clicks. Lottery-ticket style.',
    traits: [
      { text: 'Position sizes far exceeded recommended limits', holds: (_, has) => has('OVERSIZED_POSITION') },
      { text: 'Few or no stop losses defined', holds: p => p.slUsageRate < 0.3 },
      { text: 'Trades placed quickly after entries with little setup', holds: p => p.thesisRate < 0.6 },
    ],
  },
  Frozen: {
    oneLiner: 'Watched more than acted. Decision paralysis.',
    traits: [
      { text: 'Few or no trades placed during the session', holds: p => p.tradeCount <= 1 },
      { text: 'Significant time spent paused', holds: p => p.pauseMinutes > 5 },
      { text: 'Signals were available but not acted on', holds: p => p.newsViewedRate >= 0.5 },
    ],
  },
  Reactive: {
    oneLiner: 'Trades fast on news, slow on analysis. Signal-blind.',
    traits: [
      { text: 'Multiple trades placed within seconds of news drops', holds: p => p.newsReflexCount >= 2 },
      { text: 'Theses were short or missing', holds: p => p.thesisRate < 0.4 },
      { text: 'Behavior driven by headlines, not setups', holds: p => p.newsReflexCount >= 2 },
    ],
  },
  RevengeTrader: {
    oneLiner: 'Doubles down after losses. Emotion over plan.',
    traits: [
      { text: 'Trade size grew significantly after a realized loss', holds: (_, has) => has('REVENGE_TRADE') },
      { text: 'Fast follow-up trades with weak rationale', holds: p => p.thesisRate < 0.6 },
      { text: 'Risk management overridden by chasing the loss', holds: p => p.slUsageRate < 0.5 },
    ],
  },
  Paperhanded: {
    oneLiner: 'Cuts winners early, hopes on losers. Disposition effect.',
    traits: [
      { text: 'Average winner was held far shorter than average loser', holds: (_, has) => has('DISPOSITION_EFFECT') },
      { text: 'Profits taken at small gains, losses left to grow', holds: (_, has) => has('DISPOSITION_EFFECT') },
      { text: 'Hope rather than rules drove exits', holds: p => p.slUsageRate < 0.5 },
    ],
  },
  Developing: {
    oneLiner: 'No settled style yet. A few more sessions will show your pattern.',
    traits: [
      // Habits to work on first, then what went well (the card shows three).
      { text: 'Traded without stop losses', holds: p => p.tradeCount > 0 && p.slUsageRate < 0.3 },
      { text: 'Traded within seconds of a headline', holds: p => p.newsReflexCount > 0 },
      { text: 'Set stop losses on most trades', holds: p => p.slUsageRate >= 0.7 },
      { text: 'Position sizes stayed within sensible bounds', holds: p => p.avgPositionSizePct <= 0.15 },
      { text: 'Wrote a thesis for most trades', holds: p => p.thesisRate >= 0.6 },
    ],
  },
}

export function classifyArchetype(profile: BehaviorProfile, mistakes: Mistake[]): ArchetypeCard {
  const has = (id: Mistake['id']) => mistakes.some(m => m.id === id)

  let archetype: Archetype = 'Methodical'
  let confidence = 0.6

  if (profile.tradeCount === 0) {
    archetype = 'Frozen'
    confidence = 0.95
  } else if (profile.tradeCount <= 1 && profile.pauseMinutes > 5) {
    archetype = 'Frozen'
    confidence = 0.85
  } else if (has('REVENGE_TRADE')) {
    archetype = 'RevengeTrader'
    confidence = 0.90
  } else if (has('OVERSIZED_POSITION') && has('NO_STOP_LOSS')) {
    archetype = 'Cowboy'
    confidence = 0.88
  } else if (profile.newsReflexCount >= 2 && profile.thesisRate < 0.4) {
    archetype = 'Reactive'
    confidence = 0.80
  } else if (has('DISPOSITION_EFFECT')) {
    archetype = 'Paperhanded'
    confidence = 0.82
  } else if (profile.slUsageRate >= 0.7 && profile.avgPositionSizePct <= 0.15 && profile.thesisRate >= 0.6) {
    archetype = 'Methodical'
    confidence = 0.85
  } else {
    // Nothing fits clearly: say so rather than calling the player Methodical.
    archetype = 'Developing'
    confidence = 0.45
  }

  const def = ARCHETYPE_DEF[archetype]
  return {
    archetype,
    confidence,
    oneLiner: def.oneLiner,
    traits: def.traits.filter(t => t.holds(profile, has)).map(t => t.text).slice(0, 3),
  }
}
