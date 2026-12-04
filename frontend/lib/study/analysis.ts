// ============================================================================
// The 5.4 study's pre-registered analysis (docs/STUDY.md "Analysis plan"):
//   1. per participant, the OLS slope of flaggedPer10 over session number
//      (sessions with no orders skipped; at least 3 judged sessions, as /progress);
//   2. compare slopes between arms with a one-sided Mann–Whitney U test
//      (H1: coached slopes are lower), α = 0.05;
//   3. report the rank-biserial effect size and both medians.
// Exact p-values for small samples without ties, else the tie-corrected normal
// approximation with continuity correction. Pure; verified in analysis.test.ts
// against brute-force enumeration. Written by Claude (2026-12-04).
// ============================================================================

import type { StudyCondition } from './condition'

export interface StudyRow { userId: string; condition: StudyCondition; endedAt: string; flaggedPer10: number | null }

export interface ParticipantSlope { userId: string; condition: StudyCondition; sessions: number; slope: number }

/** OLS slope of y over 1..n, as lib/scoring/progression's olsSlope but unrounded (rounding creates ties). */
export function slopeOf(ys: readonly number[]): number | null {
  if (ys.length < 2) return null
  const n = ys.length, mx = (n + 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n
  let cov = 0, vx = 0
  ys.forEach((y, i) => { cov += (i + 1 - mx) * (y - my); vx += (i + 1 - mx) ** 2 })
  return vx === 0 ? null : cov / vx
}

export function participantSlopes(rows: readonly StudyRow[], minSessions = 3): ParticipantSlope[] {
  const byUser = new Map<string, StudyRow[]>()
  for (const r of rows) {
    if (r.flaggedPer10 === null) continue
    const list = byUser.get(r.userId) ?? []
    list.push(r)
    byUser.set(r.userId, list)
  }
  const out: ParticipantSlope[] = []
  for (const [userId, list] of byUser) {
    const sorted = [...list].sort((a, b) => a.endedAt.localeCompare(b.endedAt))
    if (sorted.length < minSessions) continue
    const conditions = new Set(sorted.map(r => r.condition))
    if (conditions.size !== 1) throw new Error(`participant ${userId} appears in more than one arm`)
    const slope = slopeOf(sorted.map(r => r.flaggedPer10 as number))
    if (slope !== null) out.push({ userId, condition: sorted[0].condition, sessions: sorted.length, slope })
  }
  return out.sort((a, b) => a.userId.localeCompare(b.userId))
}

export const median = (xs: readonly number[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Average ranks (1-based) of the pooled sample, ties sharing the mean rank. */
function ranks(values: number[]): number[] {
  const idx = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0])
  const r = new Array<number>(values.length)
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
    const avg = (i + j) / 2 + 1
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg
    i = j + 1
  }
  return r
}

/** Number of ways each U value occurs for sizes (m, n), no ties: the exact null distribution. */
function uCounts(m: number, n: number): number[] {
  // f(m, n, u) = f(m-1, n, u-n) + f(m, n-1, u)
  const memo = new Map<string, number[]>()
  const go = (a: number, b: number): number[] => {
    const key = `${a},${b}`
    const hit = memo.get(key)
    if (hit) return hit
    let res: number[]
    if (a === 0 || b === 0) res = [1]
    else {
      const left = go(a - 1, b), right = go(a, b - 1)
      res = new Array(a * b + 1).fill(0)
      left.forEach((c, u) => { res[u + b] += c })
      right.forEach((c, u) => { res[u] += c })
    }
    memo.set(key, res)
    return res
  }
  return go(m, n)
}

function normalCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26 erf approximation (|error| < 1.5e-7).
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2)
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2
}

export interface MannWhitney {
  /** U for sample x: number of (x, y) pairs with x > y, ties counting ½ */
  u: number
  n1: number
  n2: number
  /** one-sided p for H1 "x tends to be LOWER than y" */
  pLess: number
  method: 'exact' | 'normal'
  /** rank-biserial correlation: −1 = every x below every y, +1 = every x above */
  rankBiserial: number
}

export function mannWhitneyU(x: readonly number[], y: readonly number[]): MannWhitney {
  const n1 = x.length, n2 = y.length
  if (n1 === 0 || n2 === 0) throw new Error('mannWhitneyU: both samples need at least one value')
  const all = [...x, ...y]
  const r = ranks(all)
  const r1 = r.slice(0, n1).reduce((a, b) => a + b, 0)
  const u = r1 - (n1 * (n1 + 1)) / 2
  const rankBiserial = (2 * u) / (n1 * n2) - 1
  const hasTies = new Set(all).size !== all.length
  if (!hasTies && n1 + n2 <= 30) {
    const counts = uCounts(n1, n2)
    const total = counts.reduce((a, b) => a + b, 0)
    let le = 0
    for (let k = 0; k <= Math.floor(u + 1e-9); k++) le += counts[k] ?? 0
    return { u, n1, n2, pLess: le / total, method: 'exact', rankBiserial }
  }
  const mean = (n1 * n2) / 2
  const tieGroups = new Map<number, number>()
  for (const v of all) tieGroups.set(v, (tieGroups.get(v) ?? 0) + 1)
  const n = n1 + n2
  const tieTerm = [...tieGroups.values()].reduce((a, t) => a + (t ** 3 - t), 0) / (n * (n - 1))
  const sd = Math.sqrt((n1 * n2 / 12) * ((n + 1) - tieTerm))
  const z = sd === 0 ? 0 : (u - mean + 0.5) / sd
  return { u, n1, n2, pLess: normalCdf(z), method: 'normal', rankBiserial }
}

export interface ArmComparison {
  coached: { n: number; medianSlope: number | null }
  other: { arm: StudyCondition; n: number; medianSlope: number | null }
  test: MannWhitney | null
  /** plain-language result, never stronger than the numbers */
  verdict: string
}

/** H1: coached slopes are lower (mistakes fall faster) than the other arm's. */
export function compareArms(slopes: readonly ParticipantSlope[], other: StudyCondition = 'control', alpha = 0.05): ArmComparison {
  const c = slopes.filter(s => s.condition === 'coached').map(s => s.slope)
  const o = slopes.filter(s => s.condition === other).map(s => s.slope)
  const base = { coached: { n: c.length, medianSlope: median(c) }, other: { arm: other, n: o.length, medianSlope: median(o) } }
  if (c.length < 2 || o.length < 2) return { ...base, test: null, verdict: 'Not enough participants with 3+ judged sessions in both arms to test.' }
  const test = mannWhitneyU(c, o)
  const sig = test.pLess < alpha
  const verdict = sig
    ? `Coached participants' mistake rates fell faster than the ${other} arm's (one-sided Mann–Whitney p = ${test.pLess.toFixed(3)}, rank-biserial r = ${test.rankBiserial.toFixed(2)}).`
    : `No significant difference from the ${other} arm at α = ${alpha} (one-sided p = ${test.pLess.toFixed(3)}, r = ${test.rankBiserial.toFixed(2)}).`
  return { ...base, test, verdict }
}
