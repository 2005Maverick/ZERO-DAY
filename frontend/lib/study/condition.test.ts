import { describe, it, expect } from 'vitest'
import { fnv1a, studyCondition } from './condition'

describe('study condition (5.4)', () => {
  it('FNV-1a matches the reference values', () => {
    expect(fnv1a('')).toBe(0x811c9dc5)
    expect(fnv1a('a')).toBe(0xe40c292c)
    expect(fnv1a('foobar')).toBe(0xbf9cf968)
  })

  it('everyone is coached unless study mode is on', () => {
    expect(studyCondition('any-user', false)).toBe('coached')
  })

  it('study mode: stable per user and close to a 50/50 split', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    expect(studyCondition(ids[7], true)).toBe(studyCondition(ids[7], true))
    const control = ids.filter(id => studyCondition(id, true) === 'control').length
    expect(control).toBeGreaterThan(900)
    expect(control).toBeLessThan(1100)
  })

  it('three arms: roughly a third each, and two-arm assignment is unchanged', () => {
    const ids = Array.from({ length: 3000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
    const counts = { coached: 0, control: 0, pause_only: 0 }
    for (const id of ids) counts[studyCondition(id, true, 3)]++
    for (const n of Object.values(counts)) { expect(n).toBeGreaterThan(900); expect(n).toBeLessThan(1100) }
    for (const id of ids.slice(0, 50)) expect(studyCondition(id, true, 2)).toBe(fnv1a(id) % 2 === 0 ? 'coached' : 'control')
  })
})
