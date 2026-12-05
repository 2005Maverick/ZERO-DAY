import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, it, expect } from 'vitest'
import { scriptedModel, ModelCallError } from '@/lib/agents/model'
import { buildScenario, type DailyFile } from '@/lib/data/scenarios/manifest'
import { runFactory, dateLabelOf } from './pipeline'
import { StageError } from './llm'
import { reconstructionProblems, validateScenario } from './validator'
import { registerScenarioSource, renderManifest, renderReview, writeScenario, ENTRIES_MARKER, IMPORTS_MARKER } from './writer'
import { anyDateFetch, fixtureFetch, FIXTURE_NOW } from './fixtures/fixture-fetch'
import type { FetchLike } from './yahoo'
import { NFLX_SPEC, NFLX_TIMELINE } from './fixtures/scripted'

// The scenario factory end to end (ADR-016), offline: a scripted model and
// recorded Yahoo responses. Covers the happy path (a dry run whose output passes
// the per-scenario QA) and each stage's failure path.

const text = (x: unknown) => ({ text: typeof x === 'string' ? x : JSON.stringify(x) })
const deps = (turns: Parameters<typeof scriptedModel>[0], fetchImpl: FetchLike = fixtureFetch()) => ({ model: scriptedModel(turns), fetchImpl, now: FIXTURE_NOW })

describe('runFactory: dry run, end to end', async () => {
  const model = scriptedModel([text(NFLX_SPEC), text(NFLX_TIMELINE)])
  const result = await runFactory({ eventName: 'Netflix subscriber shock, July 2019' }, { model, fetchImpl: fixtureFetch(), now: FIXTURE_NOW })
  const { draft, validation } = result
  const m = draft.manifest

  it('makes two model calls with strict JSON schemas', () => {
    expect(model.requests).toHaveLength(2)
    for (const r of model.requests) expect(r.responseFormat?.json_schema.strict).toBe(true)
    // The timeline writer saw the REAL numbers, not invented ones.
    expect(model.requests[1].messages[1].content).toMatch(/NFLX \(Netflix\): previous close \d+/)
  })

  it('drops the ticker Yahoo has no data for, and says so', () => {
    expect(m.stocks.map(s => s.symbol)).toEqual(['NFLX', 'DIS', 'AMZN', 'AAPL'])
    expect(draft.rejected.map(r => r.ticker)).toEqual(['ROKU'])
    expect(validation.warnings.join()).toMatch(/dropped ROKU/)
  })

  it('assembles a NASDAQ manifest with honest labels', () => {
    expect(m.market.exchange).toBe('NASDAQ')
    expect(m.dateLabel).toBe('18 July 2019')
    expect(m.label).toBe('Netflix subscriber shock: 18 July 2019, NASDAQ (US)')
    expect(m.category).toBe('Earnings')
    expect(m.news[0]).toMatchObject({ id: 'n1', fireAt: 0, source: 'NASDAQ · 09:30' })
    expect(m.news[1].source).toBe('Market wire · time approximate')
    expect(m.news[2]).toMatchObject({ source: 'Illustrative (not a historical headline)', classification: 'noise' })
  })

  it('passes validation, and the reconstruction keeps every real daily number', () => {
    expect(validation.errors).toEqual([])
    expect(reconstructionProblems(m, draft.daily as unknown as DailyFile)).toEqual([])
    const built = buildScenario(m, draft.daily as unknown as DailyFile)
    expect(built.dataset.timeline.NFLX.prevClose).toBe(draft.daily.bars.NFLX.prevClose)
    expect(built.dataset.timeline.NFLX.bars).toHaveLength(390 / 5)
  })

  it('the generated manifest.ts compiles back to the same manifest', async () => {
    const dir = path.join(__dirname, '__generated_test__')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'manifest.ts')
    // The generated file imports '../manifest' (a type only) and '@/lib/engine/markets'.
    // Hints are added by a reviewer, but must survive a re-render too.
    const withHints = { ...m, hints: { NASDAQ: { lowAt: [1, 30] as [number, number] }, NFLX: { highAt: [0, 5] as [number, number], lowAt: [200, 380] as [number, number] } } }
    fs.writeFileSync(file, renderManifest(withHints, { eventName: 'x', modelId: 'scripted', generatedOn: '2026-12-04' }))
    const mod = await import(/* @vite-ignore */ file)
    expect(mod.NFLX19_MANIFEST).toEqual({ ...withHints, pendingReview: true })   // new scenarios start unreviewed
  })
  afterAll(() => fs.rmSync(path.join(__dirname, '__generated_test__'), { recursive: true, force: true }))

  it('REVIEW.md lists every documented headline and model claim for a human to tick', () => {
    const review = renderReview(draft, validation, { eventName: 'Netflix', modelId: 'scripted', generatedOn: '2026-12-04' })
    for (const x of m.news) expect(review).toContain(x.headline)
    for (const c of NFLX_TIMELINE.claimsToVerify) expect(review).toContain(`- [ ] Model-listed claim: ${c}`)
    expect(review).toMatch(/dropped ROKU/)
  })

  it('--id overrides the researched id', async () => {
    const r = await runFactory({ eventName: 'Netflix', id: 'NFX-19' }, deps([text(NFLX_SPEC), text(NFLX_TIMELINE)]))
    expect(r.draft.manifest.id).toBe('NFX-19')
  })
})

describe('runFactory: failure paths', () => {
  it('malformed LLM output → one repair → success', async () => {
    const d = deps([text('{"id": "NFLX-19", "date": '), text(NFLX_SPEC), text(NFLX_TIMELINE)])
    const r = await runFactory({ eventName: 'Netflix' }, d)
    expect(r.validation.errors).toEqual([])
    expect(d.model.requests[1].messages.at(-1)!.content).toMatch(/rejected: not valid JSON/)
  })

  it('malformed LLM output twice → the stage fails, nothing downstream runs', async () => {
    const f = fixtureFetch()
    const d = deps([text('not json'), text({ id: 'NFLX-19' })], f)
    await expect(runFactory({ eventName: 'Netflix' }, d)).rejects.toThrow(/factory_researcher: invalid_output/)
    expect(f.urls).toEqual([])
  })

  it('a briefing that reveals the outcome is sent back for repair', async () => {
    const leaky = { ...NFLX_SPEC, briefing: 'Netflix is set for its worst day in years after missing subscriber targets.' }
    const d = deps([text(leaky), text(NFLX_SPEC), text(NFLX_TIMELINE)])
    await runFactory({ eventName: 'Netflix' }, d)
    expect(d.model.requests[1].messages.at(-1)!.content).toMatch(/briefing describes the day's outcome/)
  })

  it('a headline that leaks the close, twice → the timeline stage fails', async () => {
    const leak = { ...NFLX_TIMELINE, headlines: NFLX_TIMELINE.headlines.map((x, i) => (i === 1 ? { ...x, headline: 'Netflix on track for its worst day of the year' } : x)) }
    await expect(runFactory({ eventName: 'Netflix' }, deps([text(NFLX_SPEC), text(leak), text(leak)]))).rejects.toThrow(/factory_timeline: invalid_output[^]*not known yet/)
  })

  it('a non-trading day fails at the price stage with that reason', async () => {
    // The model insists on a Saturday... the check catches the weekend first:
    const sat = { ...NFLX_SPEC, date: '2019-07-20' }
    await expect(runFactory({ eventName: 'Netflix' }, deps([text(sat), text(sat)]))).rejects.toThrow(/weekend/)
    // ...and a weekday with no session (a holiday) is caught by the data.
    const holiday = { ...NFLX_SPEC, date: '2019-07-04', id: 'NFLX-19' }
    await expect(runFactory({ eventName: 'Netflix' }, deps([text(holiday)], anyDateFetch()))).rejects.toThrow(/prices: 2019-07-04 is not a trading day/)
  })

  it('too few stocks with data → the price stage fails, naming the bad tickers', async () => {
    const bad = { ...NFLX_SPEC, stocks: [...NFLX_SPEC.stocks.slice(0, 3), { symbol: 'ZZZ', ticker: 'NOSUCHTICKERZZ', name: 'Nothing', sector: 'None' }] }
    await expect(runFactory({ eventName: 'Netflix' }, deps([text(bad)]))).rejects.toThrow(/only 2 stocks [^]*ROKU[^]*NOSUCHTICKERZZ/)
  })

  it('a model error (e.g. rate limit) surfaces as a stage error', async () => {
    const d = deps([{ error: new ModelCallError('rate_limited', 'All 1 Groq keys returned 429') }])
    await expect(runFactory({ eventName: 'Netflix' }, d)).rejects.toBeInstanceOf(StageError)
  })

  it('rejects a malformed --id before calling the model', async () => {
    const d = deps([])
    await expect(runFactory({ eventName: 'x', id: 'bad id' }, d)).rejects.toThrow(/must look like/)
    expect(d.model.requests).toHaveLength(0)
  })
})

describe('writer', () => {
  it('registers a scenario at the markers, once', () => {
    const src = `import a from 'a'\n${IMPORTS_MARKER}\nconst X = [\n${ENTRIES_MARKER}\n]\n`
    const next = registerScenarioSource(src, 'BRX-16')!
    expect(next).toContain(`import { BRX16_MANIFEST } from '@/lib/data/scenarios/brx-16/manifest'`)
    expect(next).toContain(`import brx16Daily from '@/lib/data/scenarios/brx-16/daily.json'`)
    expect(next).toContain(`  { manifest: BRX16_MANIFEST, daily: brx16Daily as DailyFile, vol: brx16Vol },\n${ENTRIES_MARKER}`)
    expect(registerScenarioSource(next, 'BRX-16')).toBeNull()
    expect(() => registerScenarioSource('no markers', 'BRX-16')).toThrow(/markers/)
  })

  it('the real registry still has its markers', () => {
    const src = fs.readFileSync(path.join(__dirname, '../engine/scenarios.ts'), 'utf8')
    expect(src).toContain(IMPORTS_MARKER)
    expect(src).toContain(ENTRIES_MARKER)
  })

  it('refuses to write a draft that failed validation', async () => {
    const r = await runFactory({ eventName: 'Netflix' }, deps([text(NFLX_SPEC), text(NFLX_TIMELINE)]))
    const broken = { ...r.draft, manifest: { ...r.draft.manifest, briefing: 'Netflix closed the day down 10%.' } }
    const v = validateScenario(broken)
    expect(v.errors.join()).toMatch(/briefing describes/)
    expect(() => writeScenario(broken, v, { eventName: 'x', modelId: 'x', generatedOn: 'x' }, { root: '/nonexistent' })).toThrow(/refusing to write/)
  })

  it('writes the four files into a scenario folder', async () => {
    const r = await runFactory({ eventName: 'Netflix' }, deps([text(NFLX_SPEC), text(NFLX_TIMELINE)]))
    const root = fs.mkdtempSync(path.join(__dirname, '__root_test__'))
    try {
      const w = writeScenario(r.draft, r.validation, { eventName: 'x', modelId: 'x', generatedOn: '2026-12-04' }, { root, register: false })
      expect(w.files.map(f => path.basename(f)).sort()).toEqual(['REVIEW.md', 'daily.json', 'manifest.ts', 'volatility.json'])
      expect(JSON.parse(fs.readFileSync(path.join(w.dir, 'daily.json'), 'utf8')).bars.NFLX.close).toBe(r.draft.daily.bars.NFLX.close)
      expect(() => writeScenario(r.draft, r.validation, { eventName: 'x', modelId: 'x', generatedOn: 'x' }, { root, register: false })).toThrow(/already exists/)
    } finally { fs.rmSync(root, { recursive: true, force: true }) }
  })
})

describe('dateLabelOf', () => {
  it('formats like the hand-written manifests', () => {
    expect(dateLabelOf('2016-06-24')).toBe('24 June 2016')
  })
})
