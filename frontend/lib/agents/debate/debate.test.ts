import { describe, it, expect } from 'vitest'
import { buy, drive, qtyFor, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { ModelCallError, scriptedModel, type ScriptedTurn } from '../model'
import type { ToolContext } from '../types'
import { clock } from '../research/tools'
import { copiedShare, COPY_LIMIT, debateFacts, debateTools, describeSetup, runDebate, EVIDENCE_MODEL, JUDGE_MODEL, WRITER_MODEL, type DebateInput } from './debate'

// ADR-017: the Bull/Bear/Judge debate with scripted models (no live LLM). The "regression"
// tests reproduce each failure shape seen in the real app on 2026-12-04 (path 'template').
// Written by Claude (2026-12-04).

// The reported case: COV-20, an INDIGO position, debate at minute 62.
const session = drive([50, buy('INDIGO', qtyFor('INDIGO', 50, 20_000)), 12, { type: 'PAUSE' }])
const simMinute = session.entries.at(-1)!.simMinute
const ctx: Omit<ToolContext, 'signal'> = { session: { source: 'server_replay', scenarioId: 'COV-20', simMinute, state: session.live }, scenario: COV20_DATASET }

async function input(rounds: 2 | 3 = 2): Promise<DebateInput> {
  return { rounds, setup: { symbol: 'INDIGO', scenarioLabel: 'Covid Day Zero', simMinute, facts: await debateFacts('INDIGO', ctx) } }
}

const toolTurn = (args: unknown = { symbol: 'INDIGO', lookbackMinutes: 15 }, name = 'get_price_window'): ScriptedTurn => ({ toolCalls: [{ name, args }] })
const opening = (argument: string): ScriptedTurn => ({ text: JSON.stringify({ argument, evidence: [{ fact: 'the price moved over the window', tool: 'get_price_window' }] }) })
const rebut = (rebuttal: string, stance: 'bull' | 'bear' = 'bull', concession = ''): ScriptedTurn => ({ text: JSON.stringify({ stance, rebuttal, concession }) })
const verdict = { verdict: 'balanced', summary: 'Both cases rest on the same short window; neither is decisive here.', strongestBull: 'The thesis may hold.', strongestBear: 'Risk is concentrated.', watch: 'Whether the index keeps falling.', question: 'Would you open this position now?' }
const judge: ScriptedTurn = { text: JSON.stringify(verdict) }
const BULL = 'Holding is reasonable: the recent move is within the normal range for this stock.'
const BEAR = 'Exiting is reasonable: the position concentrates risk in one falling stock.'
const http400 = (msg: string, kind: 'tool_use_failed' | 'json_validate_failed') => ({ error: new ModelCallError(kind, `Groq 400: ${msg}`, 400) })
const happy = (): ScriptedTurn[] => [toolTurn(), opening(BULL), toolTurn(), opening(BEAR), rebut('The bear ignores that the position is still small.'), rebut('Small or not, it is all in one stock.', 'bear'), judge]

describe('runDebate', () => {
  it('starting facts come from the no-lookahead tools at the decision minute', async () => {
    const i = await input()
    expect((i.setup.facts.window as { to: string }).to).toBe(clock(simMinute))
    expect((i.setup.facts.position as { qty: number }).qty).toBeGreaterThan(0)
    expect(describeSetup(i.setup)).toContain(`session minute ${simMinute}`)
  })

  it('full path: tool turn + writer per side, rebuttals, a judge; models split; full trace kept', async () => {
    const model = scriptedModel(happy())
    const run = await runDebate(await input(2), { model, ctx, newId: () => 'd1' })
    expect(run.path).toBe('full')
    expect(run.transcript.map(t => `${t.round}${t.side}${t.kind}`)).toEqual(['1bullopening', '1bearopening', '2bullrebuttal', '2bearrebuttal'])
    expect(run.verdict).toEqual(verdict)
    expect(run.runs.map(r => r.agent)).toEqual(['bull', 'bull', 'bear', 'bear', 'bull', 'bear', 'judge'])
    expect(model.requests.map(r => r.model)).toEqual([EVIDENCE_MODEL, WRITER_MODEL, EVIDENCE_MODEL, WRITER_MODEL, WRITER_MODEL, WRITER_MODEL, JUDGE_MODEL])
    // The tool turn really ran the Research tool, and the writer saw its result.
    expect(run.runs[0].steps.some(s => s.type === 'tool' && s.name === 'get_price_window' && s.result)).toBe(true)
    expect(JSON.stringify(model.requests[1].messages)).toContain('get_price_window(')
    expect(JSON.stringify(model.requests[6].messages)).toContain(BULL)
  })

  it('3 rounds → two rebuttals per side', async () => {
    const model = scriptedModel([toolTurn(), opening(BULL), toolTurn(), opening(BEAR), rebut('The bear overstates a single weak half hour.'), rebut('One position this large is still concentrated risk.', 'bear'), rebut('Concentration matters less when the cost basis is close.'), rebut('A close cost basis does not protect against a falling index.', 'bear'), judge])
    const run = await runDebate(await input(3), { model, ctx })
    expect(run.transcript).toHaveLength(6)
    expect(run.path).toBe('full')
  })

  it('grounding: an invented number in an opening is rejected and repaired', async () => {
    const model = scriptedModel([toolTurn(), opening('It will rise 87.5% by the close.'), opening(BULL), ...happy().slice(2)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.runs[1].status).toBe('ok')
    expect(JSON.stringify(model.requests[2].messages)).toMatch(/87\.5[\s\S]*Do not calculate new numbers/)
    expect(run.transcript[0].text).toBe(BULL)
  })

  it('grounding applies to the judge too: invented numbers on every attempt → template verdict, path degraded', async () => {
    const bad = { text: JSON.stringify({ ...verdict, summary: 'The stock will fall 42.42% tomorrow, so the bear wins this one.' }) }
    const model = scriptedModel([...happy().slice(0, 6), bad, bad, bad])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.verdictSource).toBe('standard')
    expect(run.path).toBe('degraded')
  })

  it('everything failing → template, never throws; a spent budget is noted', async () => {
    const err = { error: new ModelCallError('http', 'boom', 500) }
    const dead = await runDebate(await input(2), { model: scriptedModel(Array(20).fill(err)), ctx })
    expect(dead.path).toBe('template')
    expect(dead.transcript.every(t => t.source === 'standard')).toBe(true)
    const late = await runDebate(await input(2), { model: scriptedModel([]), ctx, deadlineMs: 0 })
    expect(late.path).toBe('template')
    expect(late.notes.join(' ')).toMatch(/time budget spent/)
  })
})

describe('regressions from the real app (2026-12-04, path "template")', () => {
  it('1. the wire schema has no enum/min/max, so Groq cannot reject a call on a symbol value', () => {
    const wire = JSON.stringify(debateTools())
    expect(wire).not.toMatch(/"enum"|"minimum"|"maximum"|"additionalProperties"/)
    expect(debateTools().map(t => t.function.name)).toEqual(['get_price_window', 'get_indicators', 'get_news', 'get_market', 'get_position'])
  })

  it('1. a symbol in another case reaches our tool and works; an unknown one is a recorded tool error, not a dead run', async () => {
    const model = scriptedModel([{ toolCalls: [{ name: 'get_position', args: { symbol: 'indigo' } }, { name: 'get_position', args: { symbol: 'INDIGO.NS' } }] }, opening(BULL), ...happy().slice(2)])
    const run = await runDebate(await input(2), { model, ctx })
    const tools = run.runs[0].steps.filter(s => s.type === 'tool')
    expect(tools.map(t => (t.type === 'tool' ? t.errorKind ?? 'ok' : ''))).toEqual(['ok', 'tool_threw'])
    expect(run.path).toBe('full')
  })

  it('1. Groq rejects the tool turn twice (400 tool_use_failed): the side still argues, by AI, from the starting facts', async () => {
    const rejected = http400('tool call validation failed: parameters for tool get_position did not match schema: errors: [`/symbol`: value must be one of …]', 'tool_use_failed')
    const model = scriptedModel([rejected, rejected, opening(BULL), ...happy().slice(2)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.transcript[0]).toMatchObject({ source: 'agent', text: BULL })
    expect(JSON.stringify(model.requests[2].messages)).toContain('argue from the starting facts')
    expect(run.path).toBe('degraded')
    expect(run.notes.join(' ')).toMatch(/bull tool turn failed/)
  })

  it('2. no call ever forces a specific tool (gpt-oss called other tools on a forced submit); a non-existent tool name is a recorded error', async () => {
    const model = scriptedModel([toolTurn(), opening(BULL), { toolCalls: [{ name: 'get_indicator', args: { symbol: 'INDIGO' } }] }, opening(BEAR), ...happy().slice(4)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(model.requests.every(r => r.toolChoice === undefined || r.toolChoice === 'required')).toBe(true)
    expect(run.runs[2].steps.some(s => s.type === 'tool' && s.errorKind === 'unknown_tool')).toBe(true)
    expect(run.transcript[1]).toMatchObject({ source: 'agent', text: BEAR })
  })

  it('3. a rebuttal hit by a strict-decoding failure retries in plain JSON mode and succeeds', async () => {
    const turns = happy()
    const model = scriptedModel([...turns.slice(0, 4), http400('Failed to generate JSON (json_validate_failed)', 'json_validate_failed'), ...turns.slice(4)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.path).toBe('full')
    expect(model.requests[4].responseFormat?.type).toBe('json_schema')
    expect(model.requests[5].responseFormat?.type).toBe('json_object')
    expect(JSON.stringify(model.requests[5].messages)).toMatch(/matches this JSON Schema/)
  })

  it('3. a rebuttal that computes a new number (a difference) is repaired', async () => {
    const turns = happy()
    const model = scriptedModel([...turns.slice(0, 4), rebut('It is only 10.86 below the 30-minute high.'), ...turns.slice(4)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.path).toBe('full')
    expect(JSON.stringify(model.requests[5].messages)).toMatch(/10\.86/)
  })

  it('4. the judge recovers from a strict-decoding failure via plain JSON mode', async () => {
    const fail = http400('json_validate_failed', 'json_validate_failed')
    const model = scriptedModel([...happy().slice(0, 6), fail, judge])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.verdictSource).toBe('agent')
  })

  it('5. an opening with 6 evidence items (live: failed maxItems 4) is accepted; the transcript keeps 4', async () => {
    const six = { text: JSON.stringify({ argument: BULL, evidence: Array.from({ length: 6 }, () => ({ fact: 'the price moved', tool: 'get_price_window' })) }) }
    const run = await runDebate(await input(2), { model: scriptedModel([toolTurn(), six, ...happy().slice(2)]), ctx })
    expect(run.transcript[0].source).toBe('agent')
    expect(run.transcript[0].evidence).toHaveLength(4)
  })

  it('6. a malformed tool call (400 tool_use_failed, "Failed to call a function") is retried once', async () => {
    const model = scriptedModel([http400('Failed to call a function.', 'tool_use_failed'), toolTurn(), ...happy().slice(1)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(run.path).toBe('full')
    expect(run.runs[0].steps.some(s => s.type === 'tool' && s.name === 'get_price_window' && s.result)).toBe(true)
  })
})

describe('rebuttal guard (2026-12-05, debate 8f6de16b: the Bear restated the Bull and argued bullish)', () => {
  const BULL_TEXT = 'However, the last 30 minutes show a gain and the price is above its hourly average, indicating a short-term upward bias. The RSI signals oversold conditions, suggesting further upside for the position.'
  const copyOfBull = 'However, the last 30 minutes show a gain and the price is above its hourly average, indicating a short-term upward bias. The RSI signals oversold conditions, suggesting further upside.'

  it('a Bear rebuttal that copies the Bull is rejected with a reason, and the repaired one is kept', async () => {
    const turns = happy()
    const model = scriptedModel([...turns.slice(0, 4), rebut(BULL_TEXT), rebut(copyOfBull, 'bear'), rebut('A short bounce inside a falling day is not a reason to keep the risk.', 'bear'), judge])
    const run = await runDebate(await input(2), { model, ctx })
    expect(JSON.stringify(model.requests[6].messages)).toMatch(/repeats the BULL's own words/)
    expect(run.transcript[3]).toMatchObject({ side: 'bear', text: 'A short bounce inside a falling day is not a reason to keep the risk.' })
    expect(run.path).toBe('full')
  })

  it('a rebuttal with the wrong stance is rejected; still wrong after the repairs → skipped, noted, path degraded', async () => {
    const turns = happy()
    const wrong = rebut('Holding is the better choice because the stock looks oversold now.', 'bull')
    const model = scriptedModel([...turns.slice(0, 5), wrong, wrong, wrong, judge])
    const run = await runDebate(await input(2), { model, ctx })
    expect(JSON.stringify(model.requests[6].messages)).toMatch(/stance[^a-z]+to[^a-z]+bear/)
    expect(run.transcript.filter(t => t.kind === 'rebuttal').map(t => t.side)).toEqual(['bull'])
    expect(run.notes.join(' ')).toMatch(/round 2 bear rebuttal failed \(invalid_output/)
    expect(run.path).toBe('degraded')
  })

  it('a concession identical to one already made is rejected', async () => {
    const turns = happy()
    const same = 'The position is only up a little and the stock has fallen hard today.'
    const model = scriptedModel([...turns.slice(0, 4), rebut('The bear ignores that the position is still small.', 'bull', same), rebut('Small or not, it is all in one stock.', 'bear', same), rebut('Small or not, it is all in one stock.', 'bear', 'The thesis may still hold.'), judge])
    const run = await runDebate(await input(2), { model, ctx })
    expect(JSON.stringify(model.requests[6].messages)).toMatch(/concession repeats one already made/)
    expect(run.transcript[3].concession).toBe('The thesis may still hold.')
  })

  it("each side is told who it is and gets the opponent's latest point to rebut", async () => {
    const model = scriptedModel(happy())
    await runDebate(await input(2), { model, ctx })
    const bear = JSON.stringify(model.requests[5].messages)
    expect(bear).toMatch(/You are the BEAR. You argue for reducing or exiting/)
    expect(bear).toMatch(/The BULL's latest point \(rebut it; do not repeat it\)/)
    expect(bear).toContain('The bear ignores that the position is still small.')
  })

  it('copiedShare: a restatement scores high, a real rebuttal low', () => {
    expect(copiedShare(copyOfBull, BULL_TEXT)).toBeGreaterThanOrEqual(COPY_LIMIT)
    expect(copiedShare('A short bounce inside a falling day is not a reason to keep the risk; the RSI only says how fast it fell.', BULL_TEXT)).toBeLessThan(0.2)
  })

  it('2026-12-05: an opening that puts a real number on the wrong side of a comparison is repaired', async () => {
    const wrong = opening('The price of 1137.64 is below the 20-minute SMA of 1137.08, a bearish sign.')
    const model = scriptedModel([toolTurn(), opening(BULL), toolTurn(), wrong, opening(BEAR), ...happy().slice(4)])
    const run = await runDebate(await input(2), { model, ctx })
    expect(JSON.stringify(model.requests[4].messages)).toMatch(/wrong direction/)
    expect(run.transcript[1]).toMatchObject({ source: 'agent', text: BEAR })
    expect(run.path).toBe('full')
  })

  it('2026-12-05: the judge and rebuttals get the same direction check', async () => {
    const turns = happy()
    const badRebut = rebut('The day low of 1134.48 is above the price of 1137.64, so the floor already broke.', 'bear')
    const model = scriptedModel([...turns.slice(0, 5), badRebut, rebut('Small or not, it is all in one stock.', 'bear'), judge])
    const run = await runDebate(await input(2), { model, ctx })
    expect(JSON.stringify(model.requests[6].messages)).toMatch(/wrong direction/)
    expect(run.transcript[3].text).toBe('Small or not, it is all in one stock.')
  })
})
