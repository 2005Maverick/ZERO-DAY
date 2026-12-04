import type { ModelCaller } from '@/lib/agents/model'
import { SCENARIO_CATEGORIES } from '@/lib/data/scenarios/manifest'
import { callStructured, type StructuredCall } from './llm'
import { ResearchSpec } from './spec'
import { checkResearchSpec } from './validator'

// ============================================================================
// Scenario factory, stage 1 (ADR-016): event name → researched spec.
// One structured LLM call. The model proposes; the deterministic checks
// (validator.ts) reject what is malformed or leaks the outcome, with one repair.
// Whether the facts are TRUE is not checkable here: the price stage confirms the
// date and tickers against real data, and REVIEW.md lists the rest for a human.
// Written by Claude (2026-12-04).
// ============================================================================

export interface ResearchInput { eventName: string; date?: string }

const SYSTEM = [
  'You design scenarios for a trading-education simulator that replays ONE real historical market day, minute by minute, without telling the player how it ends.',
  'Given an event, identify the trading day on which the market reacted and specify the scenario.',
  'Rules:',
  '- Only use facts you are confident are documented. Do not invent events, quotes or numbers.',
  '- If the news came out after the market closed (e.g. earnings after the bell), the scenario date is the NEXT trading day.',
  '- Exchanges: NSE (India, Yahoo tickers end in ".NS"), NYSE or NASDAQ (US, plain tickers like "AAPL"), LSE (London, tickers end in ".L").',
  '  Pick the exchange where the scenario\'s main stocks are listed (e.g. NASDAQ for Apple or Netflix).',
  '- Stocks: 4–6 large, liquid stocks that were listed on that exchange ON THAT DATE and still have Yahoo history (avoid companies later delisted or renamed).',
  '  Include the stock(s) at the centre of the event and a mix that moved differently (losers, winners, defensives).',
  '  Where the story allows, prefer shares priced above 5 units of the currency (very low-priced shares display coarsely).',
  '- Indices: 2–3, the main market index first (e.g. "^FTSE" FTSE100, "^FTMC" FTSE250, "^GSPC" SPX, "^IXIC" NASDAQ, "^VIX" VIX, "^NSEI" NIFTY, "^BSESN" SENSEX, "^INDIAVIX" VIX).',
  '- title/subtitle/briefing are shown BEFORE the session: write them as of that morning. The briefing states what was known before the open (including overnight news and futures/pre-market moves if documented), never how the day ends, never the day\'s close or "worst/best day".',
  `- category: one of ${SCENARIO_CATEGORIES.join(', ')}. Earnings = a company results surprise; Political = elections, referendums, policy; Squeeze = short squeezes; Crash/Rally = broad market moves.`,
  '- tags: 3–6 lower-case search words (country, event type, sector, exchange).',
].join('\n')

export const RESEARCHER: StructuredCall<ResearchInput, ResearchSpec> = {
  name: 'factory_researcher',
  system: SYSTEM,
  user: i => [
    `Event: ${i.eventName}`,
    i.date ? `The trading day is ${i.date}.` : 'Work out the trading day yourself.',
    'Reply with the JSON object only.',
  ].join('\n'),
  output: ResearchSpec,
  check: (out, i) => {
    const p = checkResearchSpec(out, i.date)
    return p.length ? p.join('\n') : null
  },
}

export function runResearcher(input: ResearchInput, model: ModelCaller, modelId?: string): Promise<ResearchSpec> {
  if (!input.eventName.trim()) throw new Error('researcher: the event name is empty')
  return callStructured(RESEARCHER, input, model, modelId)
}
