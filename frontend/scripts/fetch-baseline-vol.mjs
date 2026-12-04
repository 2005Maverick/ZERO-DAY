// Fetches each stock's "normal" daily volatility BEFORE a scenario day, for the
// panic_sell rule's per-stock baseline (ADR-014). Run once, offline; the output is
// committed with its source, like fetch-scenario-daily.mjs (ADR-009).
//
//   node scripts/fetch-baseline-vol.mjs <SCENARIO_ID> <YYYY-MM-DD> <SYMBOL=TICKER>...
//
// Volatility = standard deviation of daily close-to-close log returns over the
// 20 trading days that END THE DAY BEFORE the scenario (no lookahead).
// The logic lives in lib/factory/yahoo.ts (shared with the scenario factory, ADR-016).
// Written by Claude (2026-12-04).
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const [id, date, ...pairs] = process.argv.slice(2)
if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || pairs.length === 0 || pairs.some(p => !/^[^=]+=[^=]+$/.test(p))) {
  console.error('usage: node scripts/fetch-baseline-vol.mjs <SCENARIO_ID> <YYYY-MM-DD> <SYMBOL=TICKER>...')
  process.exit(1)
}
const jiti = createJiti(import.meta.url, { alias: { '@': fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, '') } })
const { fetchVolatilityFile } = await jiti.import('../lib/factory/yahoo.ts')

const out = await fetchVolatilityFile(id, date, pairs.map(p => { const [symbol, ticker] = p.split('='); return { symbol, ticker } }), fetch)
for (const [symbol, v] of Object.entries(out.stocks)) console.log(symbol, v.dailyVol, `${v.from}..${v.to}`)
const file = path.join('lib/data/scenarios', id.toLowerCase(), 'volatility.json')
if (process.env.DRY !== '1') {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n')
  console.log('wrote', file)
}
