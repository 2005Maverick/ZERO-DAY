import { describe, it, expect } from 'vitest'
import { buy, drive, findMoment, px, qtyFor, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { ModelCallError, scriptedModel, type ScriptedTurn } from '../model'
import type { ToolContext } from '../types'
import { clock } from '../research/tools'
import { debateFacts, describeSetup, runDebate, type DebateInput } from './debate'
import { SUBMIT_TOOL_NAME } from '../types'

// ADR-017: the Bull/Bear/Judge debate with scripted models (no live LLM).
// Written by Claude (2026-12-04).

const m = findMoment('a held stock', (s, min) => min > 60 && min < 120 && px(s, min) > 0)
const session = drive([m.minute, buy(m.symbol, qtyFor(m.symbol, m.minute, 20_000)), 10, { type: 'PAUSE' }])
const simMinute = session.entries.at(-1)!.simMinute
const ctx: Omit<ToolContext, 'signal'> = { session: { source: 'server_replay', scenarioId: 'COV-20', simMinute, state: session.live }, scenario: COV20_DATASET }

async function input(rounds: 2 | 3 = 2): Promise<DebateInput> {
  return { rounds, setup: { symbol: m.symbol, scenarioLabel: 'Covid Day Zero', simMinute, facts: await debateFacts(m.symbol, ctx) } }
}

const toolTurn: ScriptedTurn = { toolCalls: [{ name: 'get_price_window', args: { symbol: m.symbol, lookbackMinutes: 15 } }] }
const submit = (argument: string): ScriptedTurn => ({ toolCalls: [{ name: SUBMIT_TOOL_NAME, args: { argument, evidence: [{ fact: 'the price moved over the window', tool: 'get_price_window' }] } }] })
const rebut = (rebuttal: string): ScriptedTurn => ({ text: JSON.stringify({ rebuttal, concession: '' }) })
const verdict = { verdict: 'balanced', summary: 'Both cases rest on the same short window; neither is decisive here.', strongestBull: 'The thesis may hold.', strongestBear: 'Risk is concentrated.', watch: 'Whether the index keeps falling.', question: 'Would you open this position now?' }
const judge: ScriptedTurn = { text: JSON.stringify(verdict) }
const BULL = 'Holding is reasonable: the recent move is within the normal range for this stock.'
const BEAR = 'Exiting is reasonable: the position concentrates risk in one falling stock.'

describe('runDebate', () => {
  it('starting facts come from the no-lookahead tools at the decision minute', async () => {
    const i = await input()
    expect((i.setup.facts.window as { to: string }).to).toBe(clock(simMinute))
    expect((i.setup.facts.position as { qty: number }).qty).toBeGreaterThan(0)
    expect(describeSetup(i.setup)).toContain(`session minute ${simMinute}`)
  })

  it('full path: two tool-using openings, rebuttals, a judge; full trace kept', async () => {
    const model = scriptedModel([toolTurn, submit(BULL), toolTurn, submit(BEAR), rebut('The bear ignores that the position is still small.'), rebut('Small or not, it is all in one stock.'), judge])
    const run = await runDebate(await input(2), { model, ctx, newId: () => 'd1' })
    expect(run.path).toBe('full')
    expect(run.transcript.map(t => `${t.round}${t.side}${t.kind}`)).toEqual(['1bullopening', '1bearopening', '2bullrebuttal', '2bearrebuttal'])
    expect(run.verdict).toEqual(verdict)
    expect(run.verdictSource).toBe('agent')
    expect(run.runs.map(r => r.agent)).toEqual(['bull', 'bear', 'bull', 'bear', 'judge'])
    // The openings really used the Research tools.
    expect(run.runs[0].steps.some(s => s.type === 'tool' && s.name === 'get_price_window' && s.result)).toBe(true)
    // Rebuttals and judge see the transcript.
    expect(JSON.stringify(model.requests[6].messages)).toContain(BULL)
  })

  it('3 rounds → two rebuttals per side', async () => {
    const model = scriptedModel([toolTurn, submit(BULL), toolTurn, submit(BEAR), rebut('Bull round two point here.'), rebut('Bear round two point here.'), rebut('Bull round three point here.'), rebut('Bear round three point here.'), judge])
    const run = await runDebate(await input(3), { model, ctx })
    expect(run.transcript).toHaveLength(6)
    expect(run.path).toBe('full')
  })

  it('grounding: an invented number is rejected and repaired', async () => {
    const model = scriptedModel([toolTurn, submit('It will rise 87.5% by the close.'), submit(BULL), toolTurn, submit(BEAR), rebut('A rebuttal without numbers.'), rebut('Another rebuttal without numbers.'), judge])
    const run = await runDebate(await input(2), { model, ctx })
    const bull = run.runs[0]
    expect(bull.status).toBe('ok')
    expect(bull.steps.some(s => s.type === 'tool' && s.errorKind === 'failed_check' && /87\.5/.test(s.error ?? ''))).toBe(true)
    expect(run.transcript[0].text).toBe(BULL)
  })

  it('grounding applies to the judge too: an invented number twice → template verdict, path degraded', async () => {
    const bad = { text: JSON.stringify({ ...verdict, summary: 'The stock will fall 42.42% tomorrow, so the bear wins this one.' }) }
    const model = scriptedModel([toolTurn, submit(BULL), toolTurn, submit(BEAR), rebut('A rebuttal without numbers.'), rebut('Another rebuttal without numbers.'), bad, bad])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.verdictSource).toBe('standard')
    expect(run.verdict.verdict).toBe('balanced')
    expect(run.path).toBe('degraded')
  })

  it('fallback ladder: a failed opening becomes the standard case; everything failing → template', async () => {
    const err = { error: new ModelCallError('http', 'boom', 500) }
    const degraded = await runDebate(await input(2), { model: scriptedModel([toolTurn, submit(BULL), err, rebut('Bull rebuttal without numbers.'), rebut('Bear rebuttal without numbers.'), judge]), ctx })
    expect(degraded.path).toBe('degraded')
    expect(degraded.transcript[1]).toMatchObject({ side: 'bear', source: 'standard' })
    expect(degraded.notes.join(' ')).toMatch(/bear opening failed/)

    const dead = await runDebate(await input(2), { model: scriptedModel(Array(12).fill(err)), ctx })
    expect(dead.path).toBe('template')
    expect(dead.transcript.every(t => t.source === 'standard')).toBe(true)
    expect(dead.verdictSource).toBe('standard')
  })

  it('a spent time budget skips the remaining steps, noted, without throwing', async () => {
    const run = await runDebate(await input(2), { model: scriptedModel([]), ctx, deadlineMs: 0 })
    expect(run.path).toBe('template')
    expect(run.notes.join(' ')).toMatch(/time budget spent/)
  })
})
