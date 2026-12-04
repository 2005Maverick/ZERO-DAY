import type { ModelCaller } from '@/lib/agents/model'
import type { NewsEvent } from '@/types/live'
import { clockAt, type MarketSpec } from '@/lib/engine/markets'
import { callStructured, type StructuredCall } from './llm'
import { ILLUSTRATIVE_SOURCE, TimelineDraft, type ResearchSpec } from './spec'
import { checkTimeline, outcomeFacts, sessionMinute, MAX_ILLUSTRATIVE } from './validator'
import type { DailyFileOut } from './yahoo'

// ============================================================================
// Scenario factory, stage 3 (ADR-016): the day's headlines.
// The model drafts; the honesty labels are NOT free text: the source line is
// built here from the model's flags (ADR-011 convention):
//   illustrative      → "Illustrative (not a historical headline)"
//   approximate time  → "<source> · time approximate"
//   exact time        → "<source> · HH:MM"
// so a headline can't claim a precision it wasn't given. Written by Claude (2026-12-04).
// ============================================================================

export interface TimelineInput { spec: ResearchSpec; market: MarketSpec; daily: DailyFileOut }

const pct = (a: number, b: number) => `${((a / b - 1) * 100).toFixed(2)}%`

function describeDay(i: TimelineInput): string {
  const rows = [...i.spec.stocks.map(s => ({ label: `${s.symbol} (${s.name})`, ticker: s.ticker })), ...i.spec.indices.map(x => ({ label: `${x.name} (index)`, ticker: x.ticker }))]
  return rows.flatMap(r => {
    const b = i.daily.bars[r.ticker]
    return b ? [`- ${r.label}: previous close ${b.prevClose}, open ${b.open} (${pct(b.open, b.prevClose)}), high ${b.high}, low ${b.low}, close ${b.close} (${pct(b.close, b.prevClose)})`] : []
  }).join('\n')
}

const SYSTEM = [
  'You write the news feed for a trading simulator that replays one real market day minute by minute.',
  'The player sees each headline at its time and must not learn how the day ends before it happens.',
  'Rules:',
  '- 8–10 headlines in time order, all inside the trading session.',
  '- Documented facts only: things that were reported that day (announcements, results, official statements, market moves).',
  '  If you are not sure something happened, leave it out.',
  '- timing "exact" ONLY when the minute is documented (the opening bell, a scheduled release). Otherwise "approximate".',
  `- You may add up to ${MAX_ILLUSTRATIVE} invented filler items (rumours, pundit opinions, social-media chatter) to train the player to ignore noise: set illustrative = true and classification = "noise".`,
  '- Market-move headlines must match the real numbers given; before the last hour of the session never quote the day\'s high, low or close, never state or imply the closing level, and never "worst/best/biggest day".',
  '- At most two headlines about the opening moves; do not restate the numbers for every stock. Prefer the news that DROVE the day (announcements, statements, central-bank or government action) over price recaps.',
  '- impacts: optional, only for stocks in the scenario, as fractions (-0.02 = -2%).',
  '- claimsToVerify: list every factual claim a human should check against a primary source (times, quotes, numbers, who said what).',
].join('\n')

export const TIMELINE_WRITER: StructuredCall<TimelineInput, TimelineDraft> = {
  name: 'factory_timeline',
  system: SYSTEM,
  user: i => [
    `Scenario: ${i.spec.eventLabel}, ${i.spec.date}, ${i.spec.exchange} (${i.spec.country}).`,
    `Session: ${clockAt(0, i.market)}–${clockAt(i.market.sessionMinutes, i.market)} ${i.market.tz} (local exchange time).`,
    `Morning briefing the player already has: ${i.spec.briefing}`,
    `Stocks (use these symbols in impacts): ${i.spec.stocks.map(s => s.symbol).join(', ')}.`,
    `Stock prices are in ${i.market.currency} (${i.market.currencySymbol}); index values are points.`,
    'The REAL daily numbers (for your consistency only; the close is not known until the end):',
    describeDay(i),
    'Reply with the JSON object only.',
  ].join('\n'),
  output: TimelineDraft,
  check: (out, i) => {
    const p = checkTimeline(out, i.spec, i.market, outcomeFacts(i.daily))
    return p.length ? p.join('\n') : null
  },
  maxTokens: 10000,
}

export function runTimelineWriter(input: TimelineInput, model: ModelCaller, modelId?: string): Promise<TimelineDraft> {
  return callStructured(TIMELINE_WRITER, input, model, modelId)
}

/** The draft as engine news events, with honest source labels. */
export function toNewsEvents(t: TimelineDraft, market: MarketSpec, idPrefix: string): NewsEvent[] {
  return t.headlines.map((h, i) => {
    const at = sessionMinute(h.time, market)
    if (at === null) throw new Error(`toNewsEvents: bad time "${h.time}" (validate the draft first)`)
    const source = h.illustrative ? ILLUSTRATIVE_SOURCE : `${h.source.trim() || 'Market wire'} · ${h.timing === 'exact' ? h.time.padStart(5, '0') : 'time approximate'}`
    return {
      id: `${idPrefix}${i + 1}`, fireAt: at, flag: h.flag, headline: h.headline,
      severity: h.severity, classification: h.illustrative ? 'noise' : h.classification, source,
      ...(h.impacts.length ? { impacts: h.impacts } : {}),
    }
  })
}
