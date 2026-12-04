import type { ResearchSpec, TimelineDraft } from '../spec'

// Scripted LLM outputs for the factory tests (no live model). Shaped like what the
// researcher and timeline writer return for the Netflix subscriber miss.
// Written by Claude (2026-12-04).

export const NFLX_SPEC: ResearchSpec = {
  id: 'NFLX-19', eventLabel: 'Netflix subscriber shock', date: '2019-07-18', exchange: 'NASDAQ', country: 'US',
  title: 'The Subscriber Shock', subtitle: 'Netflix misses, the morning after',
  briefing: 'After yesterday\'s close Netflix reported its first drop in US subscribers in years and far fewer new subscribers worldwide than it had forecast. The shares fell sharply in after-hours trading.',
  objective: 'An overnight earnings gap. Do you sell the open, buy the dip, or wait?',
  difficulty: 2, category: 'Earnings', tags: ['earnings', 'streaming', 'usa', 'nasdaq'],
  stocks: [
    { symbol: 'NFLX', ticker: 'NFLX', name: 'Netflix', sector: 'Streaming' },
    { symbol: 'ROKU', ticker: 'ROKU', name: 'Roku', sector: 'Streaming devices' },
    { symbol: 'DIS', ticker: 'DIS', name: 'Walt Disney', sector: 'Media' },
    { symbol: 'AMZN', ticker: 'AMZN', name: 'Amazon', sector: 'E-commerce' },
    { symbol: 'AAPL', ticker: 'AAPL', name: 'Apple', sector: 'Technology' },
  ],
  indices: [{ name: 'NASDAQ', ticker: '^IXIC' }, { name: 'SPX', ticker: '^GSPC' }],
}

const h = (time: string, headline: string, extra: Partial<TimelineDraft['headlines'][number]> = {}): TimelineDraft['headlines'][number] => ({
  time, timing: 'approximate', illustrative: false, flag: '📰', headline, severity: 'medium', classification: 'signal', source: 'Market wire', impacts: [], ...extra,
})

export const NFLX_TIMELINE: TimelineDraft = {
  headlines: [
    h('09:30', 'Netflix opens sharply lower after its subscriber miss', { timing: 'exact', source: 'NASDAQ', severity: 'critical', impacts: [{ symbol: 'NFLX', pctImpact: -0.1 }] }),
    h('09:45', 'Analysts debate whether the US subscriber loss is a one-off after price rises'),
    h('10:15', 'Reddit thread: "NFLX to $250 by Friday"', { illustrative: true, classification: 'noise', severity: 'low' }),
    h('11:00', 'Disney+ launch later this year is in focus as streaming competition grows', { impacts: [{ symbol: 'DIS', pctImpact: 0.005 }] }),
    h('12:30', 'Several brokers cut their Netflix price targets', { severity: 'high' }),
    h('13:30', 'Pundit: "streaming is a winner-take-all market"', { illustrative: true, classification: 'noise', severity: 'low' }),
    h('14:30', 'Netflix says it expects subscriber growth to recover next quarter'),
    h('15:30', 'Netflix heads for its worst day in months', { severity: 'high' }),
  ],
  claimsToVerify: ['Netflix lost US subscribers in Q2 2019', 'Brokers cut price targets on 18 July 2019'],
}
