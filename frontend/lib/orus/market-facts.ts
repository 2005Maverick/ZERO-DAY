// ============================================================================
// Grounding for the debrief story. The prompt asked the model what the index was
// doing at each trade but never gave it the index, so it invented moves ("NIFTY
// slipping about 0.4%" on a day it opened −3% and fell 6%; live test 2026-12-06).
//
// 1. marketFacts(): the real index path, the traded stocks' path and the news
//    timeline from the scenario data, in the same units the story should quote.
// 2. groundText(): drops every sentence that quotes a number or a clock time that
//    is not in the facts sent to the model. Never-bluff: an unsupported sentence is
//    removed, not shown.
// Pure; tested in market-facts.test.ts. Written by Claude (2026-12-06).
// ============================================================================

import type { ScenarioDataset } from '@/lib/agents/types'
import { clockAt, type MarketSpec } from '@/lib/engine/markets'

const r2 = (n: number) => Math.round(n * 100) / 100
const pct = (v: number, base: number) => (base ? r2(((v - base) / base) * 100) : 0)

export interface MarketFacts {
  note: string
  session: { opens: string; closes: string }
  indices: Record<string, { previousClose: number; open: number; openPct: number; low: number; lowPct: number; lowAt: string; high: number; highPct: number; highAt: string; close: number; closePct: number; atTrades: { time: string; value: number; pct: number }[] }>
  stocks: Record<string, { previousClose: number; open: number; openPct: number; low: number; lowAt: string; high: number; highAt: string; close: number; closePct: number; atTrades: { time: string; price: number; pct: number }[] }>
  news: { time: string; severity: string; headline: string }[]
}

export function marketFacts(dataset: ScenarioDataset, market: MarketSpec, tradeMinutes: number[], tradedSymbols: string[]): MarketFacts {
  const t = (m: number) => clockAt(Math.floor(m), market)
  const indices: MarketFacts['indices'] = {}
  for (const [key, arr] of Object.entries(dataset.indices ?? {})) {
    if (!arr.length) continue
    const prev = arr[0].value / (1 + arr[0].pctChange)
    const lo = arr.reduce((a, b) => (b.value < a.value ? b : a))
    const hi = arr.reduce((a, b) => (b.value > a.value ? b : a))
    const at = (m: number) => arr[Math.min(arr.length - 1, Math.floor(m / 5))]
    indices[key] = {
      previousClose: r2(prev), open: r2(arr[0].value), openPct: r2(arr[0].pctChange * 100),
      low: r2(lo.value), lowPct: r2(lo.pctChange * 100), lowAt: t(lo.minute),
      high: r2(hi.value), highPct: r2(hi.pctChange * 100), highAt: t(hi.minute),
      close: r2(arr[arr.length - 1].value), closePct: r2(arr[arr.length - 1].pctChange * 100),
      atTrades: tradeMinutes.map(m => ({ time: t(m), value: r2(at(m).value), pct: r2(at(m).pctChange * 100) })),
    }
  }
  const stocks: MarketFacts['stocks'] = {}
  for (const sym of new Set(tradedSymbols)) {
    const tl = dataset.timeline[sym]
    if (!tl?.bars.length) continue
    const lo = tl.bars.reduce((a, b) => (b.low < a.low ? b : a))
    const hi = tl.bars.reduce((a, b) => (b.high > a.high ? b : a))
    const at = (m: number) => tl.bars[Math.min(tl.bars.length - 1, Math.floor(m / 5))].close
    const close = tl.bars[tl.bars.length - 1].close
    stocks[sym] = {
      previousClose: r2(tl.prevClose), open: r2(tl.bars[0].open), openPct: pct(tl.bars[0].open, tl.prevClose),
      low: r2(lo.low), lowAt: t(lo.minute), high: r2(hi.high), highAt: t(hi.minute),
      close: r2(close), closePct: pct(close, tl.prevClose),
      atTrades: tradeMinutes.map(m => ({ time: t(m), price: r2(at(m)), pct: pct(at(m), tl.prevClose) })),
    }
  }
  const news = [...dataset.news].sort((a, b) => a.fireAt - b.fireAt).slice(0, 30)
    .map(n => ({ time: t(n.fireAt), severity: n.severity, headline: n.headline }))
  const lastBar = Math.max(0, ...Object.values(dataset.timeline).map(tl => tl.bars[tl.bars.length - 1]?.minute ?? 0))
  return {
    session: { opens: t(0), closes: t(lastBar + 5) },
    note: 'Real values from the scenario data. Percentages are versus the previous close. Quote ONLY these numbers and times (and those in trades/profile/key_events) for market moves; if a number is not here, describe the move in words without a figure.',
    indices, stocks, news,
  }
}

// ── grounding check ─────────────────────────────────────────

const NUM = /(?<![\d.])\d{1,3}(?:,\d{2,3})+(?:\.\d+)?(?![\d,])|(?<![\d.,])\d+(?:\.\d+)?(?![\d,])/g
const TIME = /\b([01]\d|2[0-3]):([0-5]\d)\b/g
const toNum = (s: string) => Number(s.replace(/,/g, ''))
const PCT = /(\d+(?:\.\d+)?)\s*%/g

/** Every number and clock time in the data the model was given. Percent claims are
 *  checked only against percent values, and a sentence that names an index or stock
 *  is checked against THAT instrument's figures (plus the non-market data), so a real
 *  "0.4%" for GOLD can't vouch for "NIFTY slipped 0.4%". */
interface Bucket { numbers: number[]; percents: number[] }
export interface Allowed extends Bucket { times: Set<string>; instruments: Map<string, Bucket> }

// Fields that hold a fraction (0.13 = 13%) and fields that already hold a percent.
const FRACTION_KEY = /Rate$|^avgPositionSizePct$|^maxPositionSizePct$|^sizingPct$|^confidence$/
const PERCENT_KEY = /pct|Pct$/i

function isFacts(v: unknown): v is MarketFacts {
  return !!v && typeof v === 'object' && 'indices' in v && 'stocks' in v && 'session' in v
}

export function allowedFrom(payload: unknown): Allowed {
  const text = JSON.stringify(payload)
  const times = new Set<string>()
  for (const m of text.matchAll(TIME)) times.add(m[0])
  const general: Bucket = { numbers: [], percents: [] }
  const instruments = new Map<string, Bucket>()
  const walk = (v: unknown, key: string, into: Bucket) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (FRACTION_KEY.test(key)) into.percents.push(Math.abs(r2(v * 100)))
      else if (PERCENT_KEY.test(key)) into.percents.push(Math.abs(v))
      else into.numbers.push(Math.abs(v))
    } else if (typeof v === 'string') {
      const plain = v.replace(TIME, ' ')
      for (const m of plain.matchAll(PCT)) into.percents.push(toNum(m[1]))
      for (const m of plain.replace(PCT, ' ').matchAll(NUM)) into.numbers.push(toNum(m[0]))
    } else if (isFacts(v)) {
      for (const [name, f] of [...Object.entries(v.indices), ...Object.entries(v.stocks)]) {
        const b: Bucket = { numbers: [], percents: [] }
        walk(f, name, b)
        instruments.set(name.toUpperCase(), b)
      }
      walk(v.news, 'news', into)
      walk(v.session, 'session', into)
    } else if (Array.isArray(v)) v.forEach(x => walk(x, key, into))
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k, into))
  }
  walk(payload, '', general)
  return { ...general, times, instruments }
}

/** The figures a sentence may quote: its named instruments' (or all of them if it names none) plus the general data. */
function scopeFor(sentence: string, allowed: Allowed): Bucket {
  const words = new Set(sentence.toUpperCase().split(/[^A-Z0-9&-]+/))
  const named = [...allowed.instruments.keys()].filter(k => words.has(k))
  const pick = named.length ? named : [...allowed.instruments.keys()]
  const buckets = pick.map(k => allowed.instruments.get(k)!)
  return {
    numbers: allowed.numbers.concat(...buckets.map(b => b.numbers)),
    percents: allowed.percents.concat(...buckets.map(b => b.percents)),
  }
}

/** Small numbers (counts, "5 minutes", "two") are prose, not market claims. */
const TRIVIAL = 10

function supported(n: number, allowed: number[]): boolean {
  if (Number.isInteger(n) && n <= TRIVIAL && n > 0) return true
  // Rounded quotes are fine: "−5.4%" for −5.43, "₹1,136" for 1136.49, "10,525" for 10524.6.
  const tol = Math.max(0.06, Math.abs(n) * 0.005)
  return allowed.some(a => Math.abs(a - n) <= tol)
}

/** True when every number and clock time in the sentence is in the data. */
function sentenceSupported(s: string, allowed: Allowed): boolean {
  const times = [...s.matchAll(TIME)].map(m => m[0])
  if (times.some(t => !allowed.times.has(t))) return false
  const plain = s.replace(TIME, ' ')
  const scope = scopeFor(s, allowed)
  const pcts = [...plain.matchAll(PCT)].map(m => toNum(m[1]))
  if (!pcts.every(n => supported(n, scope.percents))) return false
  const nums = [...plain.replace(PCT, ' ').matchAll(NUM)].map(m => toNum(m[0]))
  return nums.every(n => supported(n, scope.numbers))
}

export interface CheckedSentence { text: string; supported: boolean; hasFigures: boolean }

/** Every sentence of the text, each marked supported or not (a paragraph break is an entry with text "\n"). */
export function checkSentences(text: string, allowed: Allowed): CheckedSentence[] {
  const out: CheckedSentence[] = []
  text.split(/\n+/).forEach((par, i) => {
    if (i > 0 && out.length) out.push({ text: '\n', supported: true, hasFigures: false })
    for (const s of par.split(/(?<=[.!?])\s+/)) {
      if (!s.trim()) continue
      const hasFigures = /\d/.test(s)
      out.push({ text: s.trim(), supported: sentenceSupported(s, allowed), hasFigures })
    }
  })
  return out
}

/** Returns the text without sentences whose numbers/times are not in the payload, and what was dropped. */
export function groundText(text: string, allowed: Allowed): { text: string; dropped: string[] } {
  if (!text) return { text, dropped: [] }
  const dropped: string[] = []
  const out = text.split(/\n/).map(par => {
    // Split after . ! ? followed by a space, so decimals ("1136.49") stay whole.
    const sentences = par.split(/(?<=[.!?])\s+/)
    return sentences.filter(s => {
      const ok = sentenceSupported(s, allowed)
      if (!ok && s.trim()) dropped.push(s.trim())
      return ok
    }).join(' ').trim()
  })
  return { text: out.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n'), dropped }
}
