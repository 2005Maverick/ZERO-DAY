import { describe, it, expect } from 'vitest'
import { mannWhitneyU, participantSlopes, compareArms, median, type StudyRow } from './analysis'

/** Brute force: every way to split the pooled values into groups of n1 and n2. */
function bruteP(x: number[], y: number[]): number {
  const all = [...x, ...y], n1 = x.length
  const uOf = (a: number[], b: number[]) => a.reduce((s, v) => s + b.reduce((t, w) => t + (v > w ? 1 : v === w ? 0.5 : 0), 0), 0)
  const uObs = uOf(x, y)
  let le = 0, total = 0
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === n1) {
      const a = chosen.map(i => all[i]), b = all.filter((_, i) => !chosen.includes(i))
      total++
      if (uOf(a, b) <= uObs + 1e-9) le++
      return
    }
    for (let i = start; i < all.length; i++) pick(i + 1, [...chosen, i])
  }
  pick(0, [])
  return le / total
}

describe('Mann–Whitney U', () => {
  it('textbook extreme case: every x below every y → U = 0, p = 1/C(6,3)', () => {
    const r = mannWhitneyU([1, 2, 3], [4, 5, 6])
    expect(r).toMatchObject({ u: 0, method: 'exact', rankBiserial: -1 })
    expect(r.pLess).toBeCloseTo(1 / 20, 10)
  })

  it('exact p matches brute-force enumeration on random samples', () => {
    let seed = 3
    const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
    for (let k = 0; k < 25; k++) {
      const x = Array.from({ length: 2 + (k % 5) }, () => Math.round(rnd() * 1e6) / 1e3)
      const y = Array.from({ length: 2 + ((k * 3) % 6) }, () => Math.round(rnd() * 1e6) / 1e3 + 100 * rnd())
      expect(mannWhitneyU(x, y).pLess).toBeCloseTo(bruteP(x, y), 10)
    }
  })

  it('U counts ties as halves; the normal approximation is close to exact for moderate n', () => {
    expect(mannWhitneyU([1, 2], [2, 3]).u).toBe(0.5)
    const x = Array.from({ length: 12 }, (_, i) => i * 1.1)
    const y = Array.from({ length: 12 }, (_, i) => i * 1.1 + 4.05)
    const exact = mannWhitneyU(x, y)
    const withTie = mannWhitneyU([...x, 0], [...y, 0])
    expect(exact.method).toBe('exact')
    expect(withTie.method).toBe('normal')
    expect(Math.abs(withTie.pLess - exact.pLess)).toBeLessThan(0.05)
  })

  it('refuses empty samples', () => {
    expect(() => mannWhitneyU([], [1])).toThrow()
  })
})

describe('participant slopes and arm comparison', () => {
  const rows = (user: string, condition: StudyRow['condition'], rates: (number | null)[]): StudyRow[] =>
    rates.map((r, i) => ({ userId: user, condition, endedAt: `2026-12-0${i + 1}T10:00:00Z`, flaggedPer10: r }))

  it('one slope per participant, skipping sessions with no orders', () => {
    const s = participantSlopes([...rows('a', 'coached', [6, null, 4, 2]), ...rows('b', 'control', [3]), ...rows('c', 'control', [2, 2, 2])])
    expect(s).toEqual([
      { userId: 'a', condition: 'coached', sessions: 3, slope: -2 },
      { userId: 'c', condition: 'control', sessions: 3, slope: 0 },
    ])
  })

  it('a participant in two arms is a data error', () => {
    expect(() => participantSlopes([...rows('a', 'coached', [1, 2]), ...rows('a', 'control', [1])])).toThrow(/more than one arm/)
  })

  it('compares arms and words the result no stronger than the numbers', () => {
    const data = [
      ...rows('c1', 'coached', [6, 4, 2]), ...rows('c2', 'coached', [5, 4, 2]), ...rows('c3', 'coached', [6, 3, 1]), ...rows('c4', 'coached', [7, 3, 1]),
      ...rows('k1', 'control', [3, 3, 3]), ...rows('k2', 'control', [2, 3, 3]), ...rows('k3', 'control', [4, 4, 3]), ...rows('k4', 'control', [3, 3, 5]),
    ]
    const cmp = compareArms(participantSlopes(data))
    expect(cmp.coached.n).toBe(4)
    expect(cmp.test!.pLess).toBeCloseTo(1 / 70, 6)          // complete separation, 4 vs 4
    expect(cmp.verdict).toMatch(/fell faster/)
    expect(compareArms(participantSlopes(rows('c1', 'coached', [1, 2, 3]))).test).toBeNull()
  })

  it('median', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeNull()
  })
})
