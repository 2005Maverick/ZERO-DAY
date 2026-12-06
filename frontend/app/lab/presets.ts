// Agent Lab presets on Covid Day Zero (COV-20). Each one was checked against the real
// Monitor (lib/agents/lab.test.ts and a probe on 2026-12-06): the decision at the
// given minute fires exactly the pattern named, and "A calm trade" fires none.
// Minutes are session minutes (0 = 09:15 IST). Written by Claude (2026-12-06).

export interface LabPreset {
  id: string
  title: string
  blurb: string
  expect: string
  scenarioId: string
  symbol: string
  side: 'BUY' | 'SELL'
  quantity: number
  minute: number
  /** shares bought at 09:16 before the decision (0 = none) */
  holding: number
  question: string
}

export const LAB_PRESETS: LabPreset[] = [
  {
    id: 'panic', title: 'Panic sell into the crash', blurb: 'Bought RELIANCE at the open, then dumped all of it at 09:55 as the screen turned red.',
    expect: 'panic_sell', scenarioId: 'COV-20', symbol: 'RELIANCE', side: 'SELL', quantity: 30, minute: 40, holding: 30,
    question: 'Was selling here the right call?',
  },
  {
    id: 'headline', title: 'Trade the headline', blurb: 'A critical headline lands at 09:32. You buy TCS in the same minute.',
    expect: 'news_reflex', scenarioId: 'COV-20', symbol: 'TCS', side: 'BUY', quantity: 3, minute: 17, holding: 0,
    question: 'Was this a smart reaction to the news?',
  },
  {
    id: 'farm', title: 'Bet the farm', blurb: 'At 11:35 you put about 45% of the account into HDFC Bank in one order.',
    expect: 'oversized_position', scenarioId: 'COV-20', symbol: 'HDFCBANK', side: 'BUY', quantity: 44, minute: 140, holding: 0,
    question: 'Is this a good position to take?',
  },
  {
    id: 'average', title: 'Average down', blurb: 'IndiGo is sliding. You already hold 20 shares and buy 20 more at 10:00.',
    expect: 'averaging_down', scenarioId: 'COV-20', symbol: 'INDIGO', side: 'BUY', quantity: 20, minute: 45, holding: 20,
    question: 'Is buying more here a good way to lower my average price?',
  },
  {
    id: 'calm', title: 'A calm trade', blurb: 'A small TCS buy at 12:35, no headline nearby, nothing oversized.',
    expect: 'none', scenarioId: 'COV-20', symbol: 'TCS', side: 'BUY', quantity: 3, minute: 200, holding: 0,
    question: 'Was this a good trade?',
  },
]
