import type { ScenarioDataset } from '@/lib/agents/types'
import type { OrusWhisper } from '@/types/live'
import { COV20_WHISPERS } from '@/lib/data/scenarios/cov-20/live-events'
import { COV20_DATASET } from './cov20-dataset'
import { NSE, type MarketSpec } from './markets'
import { buildScenario, type DailyFile, type ScenarioCategory, type ScenarioManifest } from '@/lib/data/scenarios/manifest'
import cov20Vol from '@/lib/data/scenarios/cov-20/volatility.json'
import { TAX19_MANIFEST } from '@/lib/data/scenarios/tax-19/manifest'
import { ELEC24_MANIFEST } from '@/lib/data/scenarios/elec-24/manifest'
import { GME21_MANIFEST } from '@/lib/data/scenarios/gme-21/manifest'
import tax19Daily from '@/lib/data/scenarios/tax-19/daily.json'
import elec24Daily from '@/lib/data/scenarios/elec-24/daily.json'
import gme21Daily from '@/lib/data/scenarios/gme-21/daily.json'
import tax19Vol from '@/lib/data/scenarios/tax-19/volatility.json'
import elec24Vol from '@/lib/data/scenarios/elec-24/volatility.json'
import gme21Vol from '@/lib/data/scenarios/gme-21/volatility.json'
import { BRX16_MANIFEST } from '@/lib/data/scenarios/brx-16/manifest'
import brx16Daily from '@/lib/data/scenarios/brx-16/daily.json'
import brx16Vol from '@/lib/data/scenarios/brx-16/volatility.json'
import { NFLX19_MANIFEST } from '@/lib/data/scenarios/nflx-19/manifest'
import nflx19Daily from '@/lib/data/scenarios/nflx-19/daily.json'
import nflx19Vol from '@/lib/data/scenarios/nflx-19/volatility.json'
import { AAPL20_MANIFEST } from '@/lib/data/scenarios/aapl-20/manifest'
import aapl20Daily from '@/lib/data/scenarios/aapl-20/daily.json'
import aapl20Vol from '@/lib/data/scenarios/aapl-20/volatility.json'
// factory:imports (the scenario factory, lib/factory/writer.ts, adds imports above this line)

export type { ScenarioCategory } from '@/lib/data/scenarios/manifest'

interface VolatilityFile { stocks: Record<string, { dailyVol: number }> }
/** Attaches each stock's pre-scenario daily volatility (scripts/fetch-baseline-vol.mjs, ADR-014). */
export function withBaselineVol(info: ScenarioInfo, file: VolatilityFile): ScenarioInfo {
  const baselineVol = Object.fromEntries(Object.entries(file.stocks).map(([s, v]) => [s, v.dailyVol]))
  return { ...info, dataset: { ...info.dataset, baselineVol } }
}

// ============================================================================
// The scenario registry (4.5, ADR-009/011), by sessions.scenario_id. The engine,
// Monitor, agents, scoring and UI all look scenarios up here.
// COV-20 is Bhavya's hand-built scenario (synthetic prices, audit §1); the others
// are built from a manifest + real daily bars (lib/data/scenarios/): three written by
// hand, the rest made by the scenario factory (lib/factory, ADR-016) and reviewed.
// Pure data and functions: no 'server-only', the browser uses it too.
// Written by Claude at Bhavya's request (2026-10-02; scenarios added 2026-10-03).
// ============================================================================

export interface ScenarioInfo {
  dataset: ScenarioDataset
  /** one line for agents and headers */
  label: string
  market: MarketSpec
  title: string
  subtitle: string
  dateLabel: string
  difficulty: number
  objective: string
  briefing: string
  /** where the prices come from, in plain words (shown in the UI) */
  dataNote: string
  /** stock display names */
  names: Record<string, string>
  /** COV-20 has a prep room (dossiers); the others go straight to a briefing */
  hasPrepRoom: boolean
  /** scripted ORUS whispers (COV-20 only so far) */
  whispers: OrusWhisper[]
  /** library category, one per scenario, for search/filters (ADR-016) */
  category: ScenarioCategory
  /** lower-case search tags */
  tags: string[]
}

function fromManifest(m: ScenarioManifest, daily: DailyFile): ScenarioInfo {
  const built = buildScenario(m, daily)
  return {
    dataset: built.dataset, label: m.label, market: m.market, title: m.title, subtitle: m.subtitle,
    dateLabel: m.dateLabel, difficulty: m.difficulty, objective: m.objective, briefing: m.briefing,
    dataNote: built.dataNote, names: Object.fromEntries(m.stocks.map(s => [s.symbol, s.name])), hasPrepRoom: false,
    whispers: m.whispers ?? [], category: m.category, tags: m.tags,
  }
}

/** A scenario built from a manifest + real daily bars (+ baseline volatility). */
export interface ManifestScenario { manifest: ScenarioManifest; daily: DailyFile; vol: VolatilityFile }

/**
 * Every manifest-built scenario. The per-scenario QA (scenarios.test.ts) runs on each
 * entry, so a scenario registered here is tested automatically.
 */
export const MANIFEST_SCENARIOS: ManifestScenario[] = [
  { manifest: TAX19_MANIFEST, daily: tax19Daily as DailyFile, vol: tax19Vol },
  { manifest: ELEC24_MANIFEST, daily: elec24Daily as DailyFile, vol: elec24Vol },
  { manifest: GME21_MANIFEST, daily: gme21Daily as DailyFile, vol: gme21Vol },
  { manifest: BRX16_MANIFEST, daily: brx16Daily as DailyFile, vol: brx16Vol },
  { manifest: NFLX19_MANIFEST, daily: nflx19Daily as DailyFile, vol: nflx19Vol },
  { manifest: AAPL20_MANIFEST, daily: aapl20Daily as DailyFile, vol: aapl20Vol },
  // factory:entries (the scenario factory adds entries above this line)
]

const BASE_SCENARIOS: Record<string, ScenarioInfo> = {
  'COV-20': {
    dataset: { ...COV20_DATASET, market: NSE },
    label: 'Covid Day Zero: 9 March 2020, NSE (India)',
    market: NSE,
    title: 'Covid Day Zero',
    subtitle: 'The day the pandemic hit Indian markets',
    dateLabel: '9 March 2020',
    difficulty: 3,
    objective: 'A crash that keeps getting worse. Protect capital, find what holds up.',
    briefing: 'Covid-19 is spreading fast outside China; Italy is locking down its north, and oil prices collapsed over the weekend as Saudi Arabia and Russia fell out. Asian markets are sharply lower.',
    dataNote: 'Prices are a synthetic reconstruction of the day (one shared crash curve plus noise), not recorded market data. See docs/AUDIT.md §1.',
    names: { INDIGO: 'InterGlobe Aviation', SUNPHARMA: 'Sun Pharma', RELIANCE: 'Reliance Industries', HDFCBANK: 'HDFC Bank', TITAN: 'Titan Company', TCS: 'Tata Consultancy Services' },
    hasPrepRoom: true,
    whispers: COV20_WHISPERS,
    category: 'Crash',
    tags: ['covid-19', 'pandemic', 'oil price war', 'india', 'nse'],
  },
  ...Object.fromEntries(MANIFEST_SCENARIOS.map(x => [x.manifest.id, fromManifest(x.manifest, x.daily)])),
}

const VOL: Record<string, VolatilityFile> = {
  'COV-20': cov20Vol,
  ...Object.fromEntries(MANIFEST_SCENARIOS.map(x => [x.manifest.id, x.vol])),
}

export const SCENARIOS: Record<string, ScenarioInfo> = Object.fromEntries(
  Object.entries(BASE_SCENARIOS).map(([id, info]) => [id, VOL[id] ? withBaselineVol(info, VOL[id]) : info]),
)

/** The proposal's other scenarios, and why each is out of scope (ADR-009). Brexit, Netflix and Apple, once cut for time, are playable since the scenario factory (ADR-016). */
export const OUT_OF_SCOPE: { id: string; title: string; reason: string }[] = [
  { id: 'lehman-2008', title: 'Lehman Brothers Collapse', reason: 'LEH was delisted in 2008; no free daily data exists for it.' },
  { id: 'flash-crash-2010', title: 'The Flash Crash', reason: 'A 36-minute intraday event: daily bars cannot show it, so a reconstruction would be invented.' },
  { id: 'crypto-winter-2018', title: 'Crypto Winter', reason: 'A 24/7 market with no session, circuit breakers or closing bell: a different engine.' },
]

export const DEFAULT_SCENARIO = 'COV-20'

export function getScenario(id: string): ScenarioInfo {
  const s = SCENARIOS[id]
  if (!s) throw new Error(`Unknown scenario: ${id}`)
  return s
}
