// Fetches each stock's "normal" daily volatility BEFORE a scenario day, for the
// panic_sell rule's per-stock baseline (ADR-014). Run once, offline; the output is
// committed with its source, like fetch-scenario-daily.mjs (ADR-009).
//
//   node scripts/fetch-baseline-vol.mjs <SCENARIO_ID> <YYYY-MM-DD> <SYMBOL=TICKER>...
//
// Volatility = standard deviation of daily close-to-close log returns over the
// 20 trading days that END THE DAY BEFORE the scenario (no lookahead).
// Written by Claude (2026-12-04).
import fs from 'node:fs'
import path from 'node:path'

const [id, date, ...pairs] = process.argv.slice(2)
if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || pairs.length === 0) {
  console.error('usage: node scripts/fetch-baseline-vol.mjs <SCENARIO_ID> <YYYY-MM-DD> <SYMBOL=TICKER>...')
  process.exit(1)
}
const WINDOW = 20
const day = Date.parse(`${date}T00:00:00Z`) / 1000
const from = day - 60 * 86400
const ymd = (sec, tz) => new Date((sec + tz) * 1000).toISOString().slice(0, 10)

async function vol(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${from}&period2=${day}&interval=1d`
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } })
  if (!res.ok) throw new Error(`${ticker}: HTTP ${res.status}`)
  const r = (await res.json()).chart?.result?.[0]
  if (!r) throw new Error(`${ticker}: no data`)
  const tz = r.meta.gmtoffset ?? 0
  const closes = r.timestamp.map((ts, i) => ({ date: ymd(ts, tz), close: r.indicators.quote[0].close[i] }))
    .filter(b => b.close != null && b.date < date)
  if (closes.length < WINDOW + 1) throw new Error(`${ticker}: only ${closes.length} days before ${date}`)
  const w = closes.slice(-(WINDOW + 1))
  const rets = w.slice(1).map((b, i) => Math.log(b.close / w[i].close))
  const mean = rets.reduce((a, x) => a + x, 0) / rets.length
  const sd = Math.sqrt(rets.reduce((a, x) => a + (x - mean) ** 2, 0) / (rets.length - 1))
  return { ticker, dailyVol: Math.round(sd * 1e5) / 1e5, days: rets.length, from: w[0].date, to: w.at(-1).date, source: url }
}

const out = { scenarioId: id, date, fetchedAt: new Date().toISOString(),
  method: `sample standard deviation of ${WINDOW} daily close-to-close log returns ending the trading day before ${date}`,
  source: 'Yahoo Finance chart API (daily closes)', stocks: {} }
for (const p of pairs) {
  const [symbol, ticker] = p.split('=')
  out.stocks[symbol] = await vol(ticker)
  console.log(symbol, out.stocks[symbol].dailyVol, `${out.stocks[symbol].from}..${out.stocks[symbol].to}`)
}
const file = path.join('lib/data/scenarios', id.toLowerCase(), 'volatility.json')
fs.mkdirSync(path.dirname(file), { recursive: true })
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n')
console.log('wrote', file)
