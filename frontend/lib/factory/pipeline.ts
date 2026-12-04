import type { ModelCaller } from '@/lib/agents/model'
import { MARKETS } from '@/lib/engine/markets'
import type { ScenarioManifest } from '@/lib/data/scenarios/manifest'
import { FACTORY_MODEL, StageError } from './llm'
import { fetchPrices } from './prices'
import { runResearcher } from './researcher'
import { ID_PATTERN, type ResearchSpec } from './spec'
import { runTimelineWriter, toNewsEvents } from './timeline'
import { validateScenario, type ScenarioDraft, type Validation } from './validator'
import type { FetchLike } from './yahoo'

// ============================================================================
// The scenario factory (ADR-016): "name an event → playable scenario".
// A linear pipeline; each stage owns one job and its output is validated
// before the next stage sees it:
//   1 researcher (LLM)  → spec: date, exchange, tickers, briefing, category
//   2 prices (Yahoo)    → real daily bars + baseline volatility; bad tickers dropped
//   3 timeline (LLM)    → 8–10 headlines with honest time/illustrative labels
//   4 validator         → schema, trading day, session times, no outcome leaks,
//                         provenance, reconstruction QA; REVIEW.md checklist
//   5 writer            → files + registration (writer.ts; skipped in a dry run)
// Dependencies (model, fetch) are injected: tests run it with a scripted model
// and recorded Yahoo JSON. Written by Claude (2026-12-04).
// ============================================================================

export interface FactoryInput {
  eventName: string
  /** the trading day, if the user knows it */
  date?: string
  /** override the researched id (e.g. to match an existing case id) */
  id?: string
}

export interface FactoryDeps {
  model: ModelCaller
  fetchImpl: FetchLike
  modelId?: string
  now?: Date
  log?: (line: string) => void
}

export interface FactoryResult {
  spec: ResearchSpec
  draft: ScenarioDraft
  validation: Validation
  modelId: string
}

export function dateLabelOf(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export async function runFactory(input: FactoryInput, deps: FactoryDeps): Promise<FactoryResult> {
  const log = deps.log ?? (() => {})
  const modelId = deps.modelId ?? FACTORY_MODEL
  if (input.id !== undefined && !ID_PATTERN.test(input.id)) throw new StageError('input', `id "${input.id}" must look like BRX-16`)

  log(`1/4 researcher: "${input.eventName}"${input.date ? ` on ${input.date}` : ''}`)
  const researched = await runResearcher({ eventName: input.eventName, date: input.date }, deps.model, modelId)
  const spec0 = input.id ? { ...researched, id: input.id } : researched
  log(`    ${spec0.id} ${spec0.date} ${spec0.exchange}: ${spec0.stocks.map(s => s.ticker).join(', ')} | ${spec0.indices.map(i => i.ticker).join(', ')}`)

  log('2/4 prices: Yahoo daily bars + baseline volatility')
  const prices = await fetchPrices(spec0, deps.fetchImpl, deps.now)
  for (const r of prices.rejected) log(`    dropped ${r.ticker}: ${r.problems.join('; ')}`)
  const spec = prices.spec
  const market = MARKETS[spec.exchange]

  log('3/4 timeline writer')
  const timeline = await runTimelineWriter({ spec, market, daily: prices.daily }, deps.model, modelId)

  const dateLabel = dateLabelOf(spec.date)
  const pence = Object.values(prices.daily.bars).some(b => b.convertedFrom === 'GBp')
  const manifest: ScenarioManifest = {
    id: spec.id, title: spec.title, subtitle: spec.subtitle, date: spec.date, dateLabel,
    label: `${spec.eventLabel.charAt(0).toUpperCase()}${spec.eventLabel.slice(1)}: ${dateLabel}, ${spec.exchange} (${spec.country})`,
    market, difficulty: spec.difficulty as ScenarioManifest['difficulty'], category: spec.category,
    tags: spec.tags.map(t => t.toLowerCase()), objective: spec.objective, briefing: spec.briefing,
    ...(pence ? { priceDecimals: 4 } : {}),
    stocks: spec.stocks, indices: spec.indices,
    news: toNewsEvents(timeline, market, spec.id.charAt(0).toLowerCase()),
    circuits: [],
  }
  const draft: ScenarioDraft = { manifest, daily: prices.daily, vol: prices.vol, claimsToVerify: timeline.claimsToVerify, rejected: prices.rejected }

  log('4/4 validator')
  const validation = validateScenario(draft)
  return { spec, draft, validation, modelId }
}
