// 4.3 Fetch + validate REAL daily OHLCV for a scenario day (ADR-009).
// Usage: node scripts/fetch-scenario-daily.mjs <SCENARIO_ID> <YYYY-MM-DD> <TICKER>...
// Writes lib/data/scenarios/<id>/daily.json: the scenario day's bar and the
// previous trading day's close per ticker, plus provenance (source URL, fetch time).
// DRY=1 prints without writing.
//
// The logic (split un-adjustment, pence → pounds, validation) lives in
// lib/factory/yahoo.ts since the scenario factory (ADR-016) reuses it; this script
// loads it through jiti. Bad tickers are reported and left out; the exit code is 2.
// Written by Claude at Bhavya's request (2026-10-03; moved into lib/factory 2026-12-04).
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const [id, date, ...tickers] = process.argv.slice(2)
if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || tickers.length === 0) {
  console.error('usage: node scripts/fetch-scenario-daily.mjs <SCENARIO_ID> <YYYY-MM-DD> <TICKER>...')
  process.exit(1)
}
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, '') } })
const { fetchDailyFile } = await jiti.import('../lib/factory/yahoo.ts')

const { file, rejected } = await fetchDailyFile(id, date, tickers, fetch)
for (const b of Object.values(file.bars)) {
  const chg = ((b.close / b.prevClose - 1) * 100).toFixed(2)
  console.log(`${b.ticker.padEnd(14)} prev ${b.prevClose} → O ${b.open} H ${b.high} L ${b.low} C ${b.close} (${chg}%)${b.splitFactor !== 1 ? ` [split ×${b.splitFactor}: ${b.splits.join(', ')}]` : ''}${b.convertedFrom ? ' [pence → pounds]' : ''}`)
}
for (const r of rejected) console.error(`✗ ${r.ticker}: ${r.problems.join('; ')}`)
const dir = path.resolve('lib/data/scenarios', id.toLowerCase())
if (process.env.DRY !== '1') {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'daily.json'), JSON.stringify(file, null, 2) + '\n')
}
if (rejected.length) { console.error(`${rejected.length} problem(s)`); process.exit(2) }
