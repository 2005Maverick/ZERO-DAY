import { it, expect } from 'vitest'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { priceOf, symbolsOf, type Action } from '@/lib/engine/live-reducer'
import type { LiveSessionState } from '@/types/live'
import { calibrationFor, REACTIVE_PARAMS } from './calibration'
import { noAgentPaths, reactivePaths, realDay, replay1mPaths, replayPlayedPaths, type Paths } from './harness'
import { fidelity, logReturns, mean, stylizedFacts, summarize } from './realism'

// ============================================================================
// `npm run eval:market` — the realism evaluation of the reactive market (ADR-015).
// Deterministic (fixed seeds), no network, ~10–20 s. Writes
// docs/evidence/market-realism-2026-12-04.{md,json} with whatever the numbers are.
// Seeds 100–119 are used here; the crowd's parameters were hand-tuned on seeds
// 0–5 of the SAME four scenarios, so scenarios are in-sample, seeds are not.
// Written by Claude (2026-12-04).
// ============================================================================

const SCENARIOS = ['COV-20', 'TAX-19', 'ELEC-24', 'GME-21']
const SEEDS = Array.from({ length: 20 }, (_, i) => 100 + i)
const OUT_DIR = fileURLToPath(new URL('../../../docs/evidence/', import.meta.url))
const STAMP = 'market-realism-2026-12-04'

/** Pass criteria, fixed before the run (ADR-015). */
const CRITERIA = {
  fatTails: 'median excess kurtosis of 1-min returns > 1',
  clustering: 'median of mean ACF(|r|) over lags 1–10 > 0.05',
  noLinearAcf: '|median ACF(r) at lag 1| < 0.1',
  closeFidelity: 'median close error < 1%',
  rangeFidelity: 'median range coverage ≥ 0.9 and median range ratio in [0.8, 1.5]',
}

interface PathStats {
  kurt1: number; absAcf1: number; acf1: number; sdOverTarget: number
  kurt5: number; absAcf5: number; acf5: number
  closeErrorPct: number; rangeCoverage: number; rangeRatio: number
}

function statsOf(scenarioId: string, sym: string, path: number[], oneMinute: boolean): PathStats {
  const real = realDay(scenarioId)[sym]
  const f1 = stylizedFacts(logReturns(path, 1), 10)
  const f5 = stylizedFacts(logReturns(path, 5), 5)
  const fi = fidelity(path, real)
  const na = NaN
  return {
    kurt1: oneMinute ? f1.excessKurtosis : na,
    absAcf1: oneMinute ? mean(f1.acfAbsReturns) : na,
    acf1: oneMinute ? f1.acfReturns[0] : na,
    sdOverTarget: oneMinute ? f1.std / calibrationFor(scenarioId)[sym].sigma1 : na,
    kurt5: f5.excessKurtosis, absAcf5: mean(f5.acfAbsReturns), acf5: f5.acfReturns[0],
    closeErrorPct: fi.closeErrorPct, rangeCoverage: fi.rangeCoverage, rangeRatio: fi.rangeRatio,
  }
}

type Generator = 'reactive' | 'replay1m' | 'replayPlayed' | 'noAgent'
const GENERATORS: Record<Generator, { label: string; oneMinute: boolean; paths: (id: string) => Paths[] }> = {
  reactive: { label: 'Reactive crowd (this ADR)', oneMinute: true, paths: id => SEEDS.map(s => reactivePaths(id, s).paths) },
  replay1m: { label: 'Replay: 1-min reconstruction (ADR-009), 20 seed variants', oneMinute: true, paths: id => SEEDS.map((_, k) => replay1mPaths(id, k)).filter((p): p is Paths => p !== null) },
  replayPlayed: { label: 'Replay as played (5-min bar closes; one path)', oneMinute: false, paths: id => [replayPlayedPaths(id)] },
  noAgent: { label: 'No-agent baseline (Gaussian random walk at the target σ)', oneMinute: true, paths: id => SEEDS.map(s => noAgentPaths(id, s)) },
}

type Agg = Record<keyof PathStats, { median: number; p10: number; p90: number; n: number }>

function aggregate(rows: PathStats[]): Agg {
  const keys = Object.keys(rows[0] ?? {}) as (keyof PathStats)[]
  return Object.fromEntries(keys.map(k => {
    const s = summarize(rows.map(r => r[k]))
    return [k, { median: s.median, p10: s.p10, p90: s.p90, n: s.n }]
  })) as Agg
}

function verdicts(a: Agg) {
  return {
    fatTails: a.kurt1.median > 1,
    clustering: a.absAcf1.median > 0.05,
    noLinearAcf: Math.abs(a.acf1.median) < 0.1,
    closeFidelity: a.closeErrorPct.median < 1,
    rangeFidelity: a.rangeCoverage.median >= 0.9 && a.rangeRatio.median >= 0.8 && a.rangeRatio.median <= 1.5,
  }
}

// ─── The player's impact: buy ~90% of cash in one stock, then dump it at market ───

const BUY_AT = 20, SELL_AT = 90
function impactRun(id: string, seed: number) {
  const sym = symbolsOf(id)[0]
  const order = (side: 'BUY' | 'SELL', quantity: number): Action => ({ type: 'PLACE_ORDER', order: { symbol: sym, side, type: 'MARKET', validity: 'DAY', quantity } })
  const player = (s: LiveSessionState): Action[] => {
    if (s.currentMinute === BUY_AT && s.orders.length === 0) return [order('BUY', Math.floor((s.cash * 0.9) / priceOf(s, sym) / 1.02))]
    if (s.currentMinute === SELL_AT && s.positions[sym]) return [order('SELL', s.positions[sym].qty)]
    return []
  }
  const base = reactivePaths(id, seed).paths[sym]
  const run = reactivePaths(id, seed, player)
  const p = run.paths[sym]
  const sell = run.final.orders[1]
  const gap = (m: number) => (p[m] / base[m] - 1) * 100
  return {
    sym,
    filled: run.final.orders.filter(o => o.status === 'FILLED').length === 2,
    sellNotionalPctOfCash: sell?.filledPrice ? (sell.filledPrice * (sell.filledQty ?? sell.quantity)) / 100000 * 100 : NaN,
    slippagePct: sell?.filledPrice ? (sell.filledPrice / p[SELL_AT - 1] - 1) * 100 : NaN,
    gapAtSellPct: gap(SELL_AT), gap10Pct: gap(SELL_AT + 10), gap30Pct: gap(SELL_AT + 30), gap60Pct: gap(SELL_AT + 60),
  }
}

const f = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a')
const cell = (a: { median: number; p10: number; p90: number }, d = 3) => (Number.isFinite(a.median) ? `${f(a.median, d)} [${f(a.p10, d)}, ${f(a.p90, d)}]` : 'n/a')

it('market realism evaluation (ADR-015)', () => {
  const t0 = Date.now()
  const results: Record<string, Record<string, { agg: Agg; verdicts: ReturnType<typeof verdicts> | null; paths: number }>> = {}
  for (const g of Object.keys(GENERATORS) as Generator[]) {
    results[g] = {}
    const pooled: PathStats[] = []
    for (const id of SCENARIOS) {
      const sets = GENERATORS[g].paths(id)
      if (!sets.length) continue
      const rows = sets.flatMap(paths => Object.entries(paths).map(([sym, path]) => statsOf(id, sym, path, GENERATORS[g].oneMinute)))
      pooled.push(...rows)
      const agg = aggregate(rows)
      results[g][id] = { agg, verdicts: GENERATORS[g].oneMinute ? verdicts(agg) : null, paths: rows.length }
    }
    const agg = aggregate(pooled)
    results[g].ALL = { agg, verdicts: GENERATORS[g].oneMinute ? verdicts(agg) : null, paths: pooled.length }
  }
  const impact = Object.fromEntries(SCENARIOS.map(id => {
    const runs = SEEDS.map(s => impactRun(id, s))
    const s = (k: keyof (typeof runs)[number]) => summarize(runs.map(r => r[k] as number))
    return [id, { sym: runs[0].sym, allFilled: runs.every(r => r.filled), sellNotionalPctOfCash: s('sellNotionalPctOfCash'), slippagePct: s('slippagePct'), gapAtSellPct: s('gapAtSellPct'), gap10Pct: s('gap10Pct'), gap30Pct: s('gap30Pct'), gap60Pct: s('gap60Pct') }]
  }))
  const seconds = (Date.now() - t0) / 1000

  const json = { stamp: STAMP, seeds: SEEDS, scenarios: SCENARIOS, criteria: CRITERIA, params: REACTIVE_PARAMS, results, impact, seconds }
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(`${OUT_DIR}${STAMP}.json`, JSON.stringify(json, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? null : v), 2) + '\n')

  const L: string[] = []
  L.push(`# Market realism: reactive crowd vs replay vs no-agent (2026-12-04)`, '')
  L.push(`Generated by \`npm run eval:market\` (\`frontend/lib/market/market.eval.ts\`), deterministic, ${seconds.toFixed(1)} s. Raw numbers: \`${STAMP}.json\`. ADR-015.`, '')
  L.push(`**Setup.** 4 scenarios × 20 seeds (${SEEDS[0]}–${SEEDS.at(-1)}) × every stock (6 per scenario). Statistics are per path (one stock-day), then the median [10th, 90th percentile] across paths. The crowd's parameters were hand-tuned on seeds 0–5 of these same scenarios: the seeds here are held out, the scenarios are not.`, '')
  L.push(`**What "real" means here.** TAX-19, ELEC-24 and GME-21 compare against the real daily OHLC (Yahoo, ADR-009). COV-20 compares against its synthetic day (ADR-011), so its fidelity numbers say nothing about 9 March 2020. No 1-minute real data exists for these days (ADR-009), so the stylized facts are compared against the literature's qualitative facts (Cont 2001), not against the real minute tape.`, '')
  L.push('**Criteria (fixed before the run):**', '')
  for (const [k, v] of Object.entries(CRITERIA)) L.push(`- ${k}: ${v}`)
  L.push('')
  const rowsFor = (g: Generator) => [...SCENARIOS, 'ALL'].filter(id => results[g][id])
  L.push('## Stylized facts of 1-minute returns', '')
  L.push('| Generator | Scenario | paths | excess kurtosis | mean ACF(\\|r\\|) lags 1–10 | ACF(r) lag 1 | σ / target σ |', '|---|---|---|---|---|---|---|')
  for (const g of ['reactive', 'replay1m', 'noAgent'] as Generator[]) for (const id of rowsFor(g)) {
    const a = results[g][id].agg
    L.push(`| ${GENERATORS[g].label} | ${id} | ${results[g][id].paths} | ${cell(a.kurt1)} | ${cell(a.absAcf1)} | ${cell(a.acf1)} | ${cell(a.sdOverTarget, 2)} |`)
  }
  L.push('', 'Replay as played changes price once per 5 minutes, so its 1-minute statistics are meaningless; it appears in the 5-minute table.', '')
  L.push('## 5-minute returns (all generators, like for like)', '')
  L.push('| Generator | Scenario | excess kurtosis | mean ACF(\\|r\\|) lags 1–5 | ACF(r) lag 1 |', '|---|---|---|---|---|')
  for (const g of Object.keys(GENERATORS) as Generator[]) for (const id of rowsFor(g)) {
    const a = results[g][id].agg
    L.push(`| ${GENERATORS[g].label} | ${id} | ${cell(a.kurt5)} | ${cell(a.absAcf5)} | ${cell(a.acf5)} |`)
  }
  L.push('', '## Fidelity to the day\'s OHLC', '')
  L.push('| Generator | Scenario | close error % | range coverage | range ratio (sim / real) |', '|---|---|---|---|---|')
  for (const g of Object.keys(GENERATORS) as Generator[]) for (const id of rowsFor(g)) {
    const a = results[g][id].agg
    L.push(`| ${GENERATORS[g].label} | ${id} | ${cell(a.closeErrorPct)} | ${cell(a.rangeCoverage)} | ${cell(a.rangeRatio)} |`)
  }
  L.push('', '## Verdicts against the criteria', '')
  L.push('| Generator | Scenario | fat tails | clustering | no linear ACF | close | range |', '|---|---|---|---|---|---|---|')
  const yn = (b: boolean) => (b ? 'pass' : '**FAIL**')
  for (const g of ['reactive', 'replay1m', 'noAgent'] as Generator[]) for (const id of rowsFor(g)) {
    const v = results[g][id].verdicts!
    L.push(`| ${GENERATORS[g].label} | ${id} | ${yn(v.fatTails)} | ${yn(v.clustering)} | ${yn(v.noLinearAcf)} | ${yn(v.closeFidelity)} | ${yn(v.rangeFidelity)} |`)
  }
  L.push('', `## The player's impact (reactive mode)`, '')
  L.push(`Buy ~90% of cash in the scenario's first stock at minute ${BUY_AT}, sell it all at market at minute ${SELL_AT}; compare with the same seed without the player. Gap = player-run price / no-player price − 1 at the same minute. Median [p10, p90] over the 20 seeds. In replay mode the same orders move nothing (tested in \`reactive.test.ts\`).`, '')
  L.push('| Scenario | stock | both orders filled | sale size, % of starting cash | sale slippage vs prior price % | gap at the sale % | +10 min % | +30 min % | +60 min % |', '|---|---|---|---|---|---|---|---|---|')
  for (const id of SCENARIOS) {
    const r = impact[id]
    L.push(`| ${id} | ${r.sym} | ${r.allFilled ? 'all 20' : 'NOT all'} | ${cell(r.sellNotionalPctOfCash, 1)} | ${cell(r.slippagePct)} | ${cell(r.gapAtSellPct)} | ${cell(r.gap10Pct)} | ${cell(r.gap30Pct)} | ${cell(r.gap60Pct)} |`)
  }
  L.push('', '## Reading these numbers (structural caveats, true for any run)', '')
  L.push('- The criteria are lenient. Real 1-minute stock returns usually have excess kurtosis far above 1 (Cont 2001); "pass" means "fatter than normal", not "as fat as real".')
  L.push('- The replay 1-minute reconstruction has zero close error and full range coverage by construction: it is pinned to the real open, high, low and close (ADR-009). Its fidelity shows the pinning, not realism.')
  L.push('- "Replay as played" covers less than the full range because the engine prices each minute at a 5-minute bar close, which rarely sits at the intrabar high or low.')
  L.push('- The no-agent baseline is not anchored to the day, so its poor fidelity is expected: it shows what the anchor traders contribute.')
  L.push("- The reactive crowd's parameters were tuned by hand on these same four scenarios (seeds 0–5). There is no out-of-sample scenario.")
  L.push('')
  writeFileSync(`${OUT_DIR}${STAMP}.md`, L.join('\n'))

  // The harness must have produced numbers for every generator and scenario it claims.
  expect(Object.keys(results.reactive)).toEqual([...SCENARIOS, 'ALL'])
  expect(results.reactive.ALL.paths).toBe(SCENARIOS.length * SEEDS.length * 6)
}, 300000)
