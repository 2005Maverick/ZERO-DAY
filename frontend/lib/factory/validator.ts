import type { MarketSpec } from '@/lib/engine/markets'
import { clockAt } from '@/lib/engine/markets'
import { buildScenario, SCENARIO_CATEGORIES, type DailyFile, type ScenarioManifest } from '@/lib/data/scenarios/manifest'
import { ID_PATTERN, ILLUSTRATIVE_SOURCE, type ResearchSpec, type TimelineDraft } from './spec'
import { isoDate, type DailyFileOut, type VolatilityFileOut } from './yahoo'

// ============================================================================
// Scenario factory, stage 4 (ADR-016): deterministic checks. Used three ways:
//   - as the LLM stages' content checks (a failure triggers one repair attempt),
//   - as the gate before anything is written (validateScenario),
//   - to build REVIEW.md: the claims a human must verify before release.
// What code cannot check (is this headline TRUE?) goes to the review checklist,
// never silently passes. Written by Claude (2026-12-04).
// ============================================================================

// ─── Outcome leaks ──────────────────────────────────────────

/** Phrases that describe how the day ENDS. Allowed only in the session's last hour. */
const OUTCOME_PATTERNS: RegExp[] = [
  /\b(worst|best|biggest|largest|sharpest|steepest)\s+(one-day|single-day|daily|day|session|intraday)\b/i,
  /\b(worst|best)\s+day\b/i,
  /\brecord\s+(one-day\s+|single-day\s+|daily\s+)?(fall|drop|gain|loss|rise|rally|plunge|decline)\b/i,
  /\b(heads?|headed|on track|on course|set)\s+for\s+(its|their|a|the)\b/i,
  /\b(clos(es|ed|ing)|end(s|ed)|finish(es|ed)|settl(es|ed))\s+(the\s+)?(day|session|today)\b/i,
  /\b(today|the day|the session)\b[^.;]{0,25}\b(clos(e|es|ed)|end(s|ed)?|finish(es|ed)?)\b\s+(down|up|lower|higher|at)\b/i,
  /\bat\s+the\s+close\b/i,
  /\bby\s+the\s+(close|closing bell|end of (the )?(day|session))\b/i,
]

/** Numbers in a text, normalised ("6,138.69" → 6138.69). */
function numbersIn(text: string): number[] {
  return [...text.matchAll(/(?<![\w.])\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.])\d+(?:\.\d+)?/g)].map(m => Number(m[0].replace(/,/g, '')))
}

/** The day's real numbers. `opens` are known at the bell, so quoting one is never a leak. */
export interface OutcomeFacts { closes: number[]; highs: number[]; lows: number[]; opens?: number[] }

export function outcomeFacts(daily: { bars: Record<string, { open: number; close: number; high: number; low: number }> }): OutcomeFacts {
  const bars = Object.values(daily.bars)
  return { closes: bars.map(b => b.close), highs: bars.map(b => b.high), lows: bars.map(b => b.low), opens: bars.map(b => b.open) }
}

const sameNumber = (a: number, b: number) => Math.abs(a - b) < 0.005 || (b >= 1000 && Math.round(a) === Math.round(b) && Number.isInteger(a))

/**
 * Why a text written "as of the morning" reveals the outcome, or [] if it doesn't.
 * `facts` = the day's real closes/highs/lows: quoting one before it happens is a leak.
 */
export function leakProblems(text: string, facts?: OutcomeFacts, which: ('close' | 'extremes')[] = ['close', 'extremes']): string[] {
  const problems: string[] = []
  for (const p of OUTCOME_PATTERNS) {
    const m = text.match(p)
    if (m) problems.push(`describes the day's outcome ("${m[0]}")`)
  }
  if (facts) {
    const nums = numbersIn(text)
    const banned = [...(which.includes('close') ? facts.closes : []), ...(which.includes('extremes') ? [...facts.highs, ...facts.lows] : [])]
    const opens = facts.opens ?? []
    for (const n of nums) if (n >= 1 && banned.some(b => sameNumber(n, b)) && !opens.some(o => sameNumber(n, o))) problems.push(`quotes ${n}, one of the day's real closing/high/low prices`)
  }
  return problems
}

// ─── Stage 1: the researched spec ───────────────────────────

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()

export function checkResearchSpec(s: ResearchSpec, requestedDate?: string): string[] {
  const p: string[] = []
  if (!ID_PATTERN.test(s.id)) p.push(`id "${s.id}" must look like BREXIT-16 (2–6 capitals, hyphen, 2-digit year)`)
  if (!isoDate(s.date)) p.push(`date "${s.date}" is not YYYY-MM-DD`)
  else {
    if ([0, 6].includes(weekday(s.date))) p.push(`date ${s.date} is a weekend: give the trading day the market reacted`)
    if (s.id && ID_PATTERN.test(s.id) && s.id.slice(-2) !== s.date.slice(2, 4)) p.push(`id "${s.id}" should end with the year of ${s.date}`)
    if (Date.parse(s.date) > Date.now()) p.push(`date ${s.date} is in the future`)
  }
  if (requestedDate && s.date !== requestedDate) p.push(`the user gave the date ${requestedDate}; use it`)
  if (s.stocks.length < 4 || s.stocks.length > 6) p.push(`give 4–6 stocks (got ${s.stocks.length})`)
  if (s.indices.length < 2 || s.indices.length > 3) p.push(`give 2–3 indices (got ${s.indices.length})`)
  const symbols = s.stocks.map(x => x.symbol), tickers = [...s.stocks, ...s.indices].map(x => x.ticker)
  const names = [...symbols, ...s.indices.map(x => x.name)]
  if (new Set(names).size !== names.length) p.push('stock symbols and index names must all be different')
  if (new Set(tickers).size !== tickers.length) p.push('tickers must all be different')
  for (const x of s.stocks) {
    if (!/^[A-Z0-9&]{1,12}$/.test(x.symbol)) p.push(`symbol "${x.symbol}": capitals and digits only, no suffix`)
    if (x.ticker.startsWith('^')) p.push(`stock ${x.symbol} has an index ticker ${x.ticker}`)
    if (s.exchange === 'LSE' && !x.ticker.endsWith('.L')) p.push(`LSE stock ${x.symbol}: Yahoo ticker must end in ".L"`)
    if (s.exchange === 'NSE' && !x.ticker.endsWith('.NS')) p.push(`NSE stock ${x.symbol}: Yahoo ticker must end in ".NS"`)
    if ((s.exchange === 'NYSE' || s.exchange === 'NASDAQ') && x.ticker.includes('.')) p.push(`US stock ${x.symbol}: Yahoo ticker has no suffix`)
  }
  for (const x of s.indices) if (!/^[A-Z0-9]{2,12}$/.test(x.name)) p.push(`index name "${x.name}": capitals and digits only (e.g. FTSE100)`)
  if (!SCENARIO_CATEGORIES.includes(s.category)) p.push(`category must be one of ${SCENARIO_CATEGORIES.join(', ')}`)
  if (s.tags.length < 3 || s.tags.length > 6) p.push(`give 3–6 tags (got ${s.tags.length})`)
  for (const t of s.tags) if (t !== t.toLowerCase()) p.push(`tag "${t}" must be lower-case`)
  for (const [field, text] of [['briefing', s.briefing], ['subtitle', s.subtitle], ['title', s.title]] as const) {
    for (const leak of leakProblems(text)) p.push(`${field} ${leak}: write it as of the morning, before the open`)
  }
  return p
}

// ─── Stage 3: the timeline ──────────────────────────────────

/** "HH:MM" local → session minute, or null if malformed. */
export function sessionMinute(time: string, market: MarketSpec): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!m || Number(m[2]) > 59) return null
  return Number(m[1]) * 60 + Number(m[2]) - market.openMinuteOfDay
}

export const MAX_ILLUSTRATIVE = 3

export function checkTimeline(t: TimelineDraft, s: ResearchSpec, market: MarketSpec, facts?: OutcomeFacts): string[] {
  const p: string[] = []
  const n = market.sessionMinutes
  if (t.headlines.length < 8 || t.headlines.length > 10) p.push(`give 8–10 headlines (got ${t.headlines.length})`)
  const symbols = new Set(s.stocks.map(x => x.symbol))
  let last = -1
  for (const [i, h] of t.headlines.entries()) {
    const at = sessionMinute(h.time, market)
    const tag = `headline ${i + 1} ("${h.headline.slice(0, 50)}")`
    if (at === null) { p.push(`${tag}: time "${h.time}" is not HH:MM`); continue }
    if (at < 0 || at >= n) p.push(`${tag}: ${h.time} is outside the session (${clockAt(0, market)}–${clockAt(n - 1, market)} ${market.tz})`)
    if (at < last) p.push(`${tag}: headlines must be in time order`)
    last = at
    for (const x of h.impacts) if (!symbols.has(x.symbol)) p.push(`${tag}: impact on unknown symbol ${x.symbol}`)
    for (const x of h.impacts) if (Math.abs(x.pctImpact) > 0.5) p.push(`${tag}: pctImpact ${x.pctImpact} is a fraction (−0.02 = −2%), not a percentage`)
    // Before the session's last hour, nothing may say how the day ends.
    if (at < n - 60) for (const leak of leakProblems(h.headline, facts)) p.push(`${tag} at ${h.time} ${leak}; that is not known yet`)
  }
  const invented = t.headlines.filter(h => h.illustrative).length
  if (invented > MAX_ILLUSTRATIVE) p.push(`at most ${MAX_ILLUSTRATIVE} illustrative headlines (got ${invented}); the rest must be documented facts`)
  if (!t.headlines.some(h => !h.illustrative && h.classification === 'signal')) p.push('at least one documented signal headline is needed')
  return p
}

// ─── Stage 4: the assembled scenario ────────────────────────

export interface ScenarioDraft {
  manifest: ScenarioManifest
  daily: DailyFileOut
  vol: VolatilityFileOut
  /** AI-drafted claims for the human review */
  claimsToVerify: string[]
  /** tickers the price stage dropped, with why */
  rejected: { ticker: string; problems: string[] }[]
}

export interface Validation { errors: string[]; warnings: string[] }

/** The reconstruction must reproduce every real daily number (same check as scenarios.test.ts). */
export function reconstructionProblems(m: ScenarioManifest, daily: DailyFile): string[] {
  const p: string[] = []
  let built
  try { built = buildScenario(m, daily) } catch (err) { return [`buildScenario failed: ${err instanceof Error ? err.message : String(err)}`] }
  const n = m.market.sessionMinutes
  for (const s of m.stocks) {
    const real = daily.bars[s.ticker], bars = built.dataset.timeline[s.symbol].bars
    if (bars.length !== n / 5) p.push(`${s.symbol}: ${bars.length} bars, want ${n / 5}`)
    if (bars[0].open !== real.open || bars.at(-1)!.close !== real.close) p.push(`${s.symbol}: open/close not the real ones`)
    if (Math.max(...bars.map(b => b.high)) !== real.high || Math.min(...bars.map(b => b.low)) !== real.low) p.push(`${s.symbol}: high/low not the real ones`)
  }
  return p
}

export function validateScenario(d: ScenarioDraft): Validation {
  const errors: string[] = [], warnings: string[] = []
  const m = d.manifest
  const n = m.market.sessionMinutes
  if (!ID_PATTERN.test(m.id)) errors.push(`id "${m.id}" is malformed`)
  if (!isoDate(m.date)) errors.push(`date "${m.date}" is malformed`)
  // Date: a trading day that is in the data, for every instrument.
  if (d.daily.date !== m.date) errors.push(`daily.json is for ${d.daily.date}, the manifest says ${m.date}`)
  for (const x of [...m.stocks, ...m.indices]) {
    const b = d.daily.bars[x.ticker]
    if (!b) { errors.push(`no daily bar for ${x.ticker}`); continue }
    if (b.date !== m.date) errors.push(`${x.ticker}: bar dated ${b.date}, not ${m.date}`)
    if (!b.source?.startsWith('https://')) errors.push(`${x.ticker}: no source URL (provenance)`)
  }
  // Provenance.
  if (!d.daily.source || !d.daily.fetchedAt) errors.push('daily.json lacks source/fetchedAt')
  if (!d.vol.source || !d.vol.method) errors.push('volatility.json lacks source/method')
  for (const s of m.stocks) {
    const v = d.vol.stocks[s.symbol]
    if (!v) errors.push(`no baseline volatility for ${s.symbol}`)
    else if (!(v.dailyVol > 0) || v.to >= m.date) errors.push(`${s.symbol}: baseline volatility must be positive and end before ${m.date}`)
  }
  // Symbols consistent.
  const names = [...m.stocks.map(s => s.symbol), ...m.indices.map(i => i.name)]
  if (new Set(names).size !== names.length) errors.push('duplicate symbol or index name')
  if (m.stocks.length < 4) errors.push(`only ${m.stocks.length} usable stocks (need 4)`)
  if (m.indices.length < 1) errors.push('no usable index')
  if (!SCENARIO_CATEGORIES.includes(m.category)) errors.push(`bad category ${m.category}`)
  // Headlines.
  const facts = outcomeFacts(d.daily)
  if (new Set(m.news.map(x => x.id)).size !== m.news.length) errors.push('duplicate headline ids')
  for (const x of m.news) {
    if (!(x.fireAt >= 0 && x.fireAt < n)) errors.push(`headline ${x.id} at minute ${x.fireAt} is outside the session`)
    for (const i of x.impacts ?? []) if (!m.stocks.some(s => s.symbol === i.symbol)) errors.push(`headline ${x.id}: impact on unknown ${i.symbol}`)
    if (x.fireAt < n - 60) for (const leak of leakProblems(x.headline, facts)) errors.push(`headline ${x.id} (${clockAt(x.fireAt, m.market)}) ${leak}`)
    if (!x.source) errors.push(`headline ${x.id} has no source label`)
    else if (x.source !== ILLUSTRATIVE_SOURCE && !/· (time approximate|\d{2}:\d{2})$/.test(x.source)) errors.push(`headline ${x.id}: source must say its time is exact or approximate`)
  }
  for (const leak of leakProblems(m.briefing, facts)) errors.push(`briefing ${leak}`)
  // The real daily numbers survive reconstruction.
  errors.push(...reconstructionProblems(m, d.daily as unknown as DailyFile))
  // Warnings: usable, but a human should know.
  for (const r of d.rejected) warnings.push(`dropped ${r.ticker}: ${r.problems.join('; ')}`)
  for (const s of m.stocks) {
    const b = d.daily.bars[s.ticker]
    if (b && b.close < 5 && b.convertedFrom === 'GBp') warnings.push(`${s.symbol} trades near ${m.market.currencySymbol}${b.close.toFixed(2)}: the UI shows 2 decimals, so small moves look coarse`)
  }
  for (const b of Object.values(d.daily.bars)) {
    // Share consolidations (ratio < 1, e.g. GSK 4:5 in 2022) are not always applied to Yahoo's history the same way as splits.
    if (b.splitFactor < 1 || !Number.isInteger(b.splitFactor)) warnings.push(`${b.ticker}: un-adjusted by ×${b.splitFactor} (${b.splits.join(', ')}); check one price against a primary source`)
  }
  for (const i of m.indices) {
    const b = d.daily.bars[i.ticker]
    // Yahoo reports some indices' open as the previous close (e.g. ^FTSE in 2016) even on a gap: the reconstruction then starts flat.
    if (b && b.open === b.prevClose && Math.abs(b.low / b.prevClose - 1) > 0.02) warnings.push(`${i.name}: the data's open equals the previous close on a big-move day (a vendor convention, not a real flat open); set hints so the gap shows at the start`)
  }
  return { errors, warnings }
}
