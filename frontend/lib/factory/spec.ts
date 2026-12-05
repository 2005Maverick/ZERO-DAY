import { z } from 'zod'
import { SCENARIO_CATEGORIES } from '@/lib/data/scenarios/manifest'

// ============================================================================
// Scenario factory (ADR-016): the shapes passed between the pipeline's stages.
// Each LLM stage's output is a Zod schema used twice: as Groq's strict
// json_schema (constrained decoding) and as our check afterwards (single-shot
// runner, ADR-001). Strict mode needs every field required, so "absent" is null.
// Written by Claude (2026-12-04).
// ============================================================================

export const EXCHANGES = ['NSE', 'NYSE', 'NASDAQ', 'LSE'] as const

/** Stage 1 output: what the event was, where it traded, what to trade. */
export const ResearchSpec = z.object({
  id: z.string().describe('Short scenario id: 2–6 capital letters, a hyphen, the 2-digit year, e.g. "BREXIT-16"'),
  eventLabel: z.string().describe('Short lower-case-ish description of the event for labels, e.g. "Brexit referendum result"'),
  date: z.string().describe('The trading day the market reacted, YYYY-MM-DD (for an after-hours announcement: the NEXT trading day)'),
  exchange: z.enum(EXCHANGES),
  country: z.string().describe('Country of the exchange, e.g. "UK", "US", "India"'),
  title: z.string().describe('2–5 words, e.g. "The Brexit Shock"'),
  subtitle: z.string().describe('One short line, no outcome'),
  briefing: z.string().describe('2–4 sentences: ONLY what was known before the opening bell. Never say how the day ends.'),
  objective: z.string().describe('One or two sentences: what the player is asked to do or learn'),
  difficulty: z.number().int().min(1).max(5),
  category: z.enum(SCENARIO_CATEGORIES),
  tags: z.array(z.string()).describe('3–6 lower-case search tags'),
  stocks: z.array(z.object({
    symbol: z.string().describe('Display symbol, capitals, no exchange suffix, e.g. "BARC"'),
    ticker: z.string().describe('Yahoo Finance ticker, e.g. "BARC.L", "AAPL", "RELIANCE.NS"'),
    name: z.string(),
    sector: z.string(),
  })).describe('4–6 tradable stocks listed on the exchange, central to the story, with a mix of winners and losers'),
  indices: z.array(z.object({
    name: z.string().describe('Short display name, e.g. "FTSE100", "SPX", "NASDAQ", "VIX"'),
    ticker: z.string().describe('Yahoo ticker, e.g. "^FTSE", "^GSPC", "^IXIC", "^VIX"'),
  })).describe('2–3 indices; the FIRST is the main market index'),
})
export type ResearchSpec = z.infer<typeof ResearchSpec>

/** Stage 3 output: the day's headlines. Labels (approximate / Illustrative) are built from the flags, not free text. */
export const TimelineDraft = z.object({
  headlines: z.array(z.object({
    time: z.string().describe('Local exchange time HH:MM, inside the trading session'),
    timing: z.enum(['exact', 'approximate']).describe('"exact" only if the minute is documented (e.g. a scheduled release or the opening bell)'),
    illustrative: z.boolean().describe('true for invented filler noise (rumours, opinions); false for documented facts'),
    flag: z.string().describe('One emoji'),
    headline: z.string().describe('One line, as a newswire would write it at that moment'),
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    classification: z.enum(['signal', 'noise']).describe('signal = action-relevant new information; noise = opinion, rumour or already priced in'),
    source: z.string().describe('Who reported it, e.g. "BBC", "Bank of England statement", "Market wire". Ignored for illustrative items.'),
    impacts: z.array(z.object({ symbol: z.string(), pctImpact: z.number() })).describe('Optional: stocks most affected and the direction (e.g. -0.02); [] if none'),
  })).describe('8–10 headlines in time order'),
  claimsToVerify: z.array(z.string()).describe('Every factual claim above that a human should check against a primary source'),
})
export type TimelineDraft = z.infer<typeof TimelineDraft>

export const ILLUSTRATIVE_SOURCE = 'Illustrative (not a historical headline)'
export const ID_PATTERN = /^[A-Z]{2,6}-\d{2}$/
