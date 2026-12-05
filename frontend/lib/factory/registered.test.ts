import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { MANIFEST_SCENARIOS } from '@/lib/engine/scenarios'
import { scenarioDir } from './writer'
import { validateScenario } from './validator'
import type { DailyFileOut, VolatilityFileOut } from './yahoo'

// Every factory-made scenario (one with a REVIEW.md) must still pass the factory's own
// validator after hand review: no outcome leaks, honest time/illustrative labels,
// provenance, and the reconstruction keeping each real daily number (ADR-016).

const dirOf = (id: string) => path.join(__dirname, '../data/scenarios', scenarioDir(id))
const FACTORY_MADE = MANIFEST_SCENARIOS.filter(x => fs.existsSync(path.join(dirOf(x.manifest.id), 'REVIEW.md')))

describe('factory-made scenarios', () => {
  it('include the three scenarios the project had cut for time', () => {
    expect(FACTORY_MADE.map(x => x.manifest.id).sort()).toEqual(expect.arrayContaining(['AAPL-20', 'BRX-16', 'NFLX-19']))
  })

  it.each(FACTORY_MADE.map(x => [x.manifest.id, x] as const))('%s passes the factory validator after review', (_id, x) => {
    const v = validateScenario({ manifest: x.manifest, daily: x.daily as unknown as DailyFileOut, vol: x.vol as VolatilityFileOut, claimsToVerify: [], rejected: [] })
    expect(v.errors).toEqual([])
  })

  it.each(FACTORY_MADE.map(x => [x.manifest.id, x] as const))('%s: REVIEW.md lists every headline now in the manifest', (id, x) => {
    const review = fs.readFileSync(path.join(dirOf(id), 'REVIEW.md'), 'utf8')
    for (const n of x.manifest.news) expect(review).toContain(n.headline)
  })
})
