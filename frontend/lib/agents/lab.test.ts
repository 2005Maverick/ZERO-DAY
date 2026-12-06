import { describe, it, expect, vi } from 'vitest'
import { runLab, datasetAt, tidyMarkdown, type LabDeps } from './lab'
import { SCENARIOS } from '@/lib/engine/scenarios'
import type { LabResult } from './lab-types'
import type { ModelCaller } from './model'

const o = (symbol: string, side: 'BUY' | 'SELL', quantity: number) => ({ type: 'PLACE_ORDER', order: { symbol, side, type: 'MARKET', validity: 'DAY', quantity } })
const journal = (acts: [number, unknown][]) => [{ seq: 0, simMinute: 0, action: { type: 'START' } }, ...acts.map(([m, a], i) => ({ seq: i + 1, simMinute: m, action: a }))]

// Presets verified against the real Monitor (COV-20): see app/lab/presets.ts.
const PANIC = journal([[1, o('RELIANCE', 'BUY', 30)], [40, o('RELIANCE', 'SELL', 30)]])
const CALM = journal([[200, o('TCS', 'BUY', 3)]])

const PLAIN_TEXT = 'Selling here locked in the loss. NIFTY fell 12.5% over the following week, so the panic was understandable. RELIANCE is a quality stock.'

function deps(over: Partial<LabDeps> = {}): LabDeps & { modelCalls: number } {
  const state = { modelCalls: 0 }
  const model: ModelCaller = async () => {
    state.modelCalls++
    return { message: { role: 'assistant', content: PLAIN_TEXT }, step: { type: 'model', toolCalls: [], promptTokens: 80, completionTokens: 60, latencyMs: 5 }, finishReason: 'stop' }
  }
  const d: LabDeps = {
    model,
    research: async () => ({
      runId: 'r', agent: 'research', model: 'qwen', status: 'ok', usage: { promptTokens: 900, completionTokens: 120, latencyMs: 30 },
      output: { summary: 'RELIANCE was well below its previous close.', evidence: [{ fact: 'RELIANCE last price 1240.5', tool: 'get_price_window' }] },
      steps: [
        { type: 'model', toolCalls: [{ id: 'c1', name: 'get_price_window', arguments: '{"symbol":"RELIANCE"}' }], promptTokens: 400, completionTokens: 40, latencyMs: 10 },
        { type: 'tool', callId: 'c1', name: 'get_price_window', args: { symbol: 'RELIANCE' }, result: { last: 1240.5 }, latencyMs: 1 },
      ],
    }),
    coach: async () => ({
      runId: 'c', agent: 'coach', model: 'gpt-oss', status: 'ok', usage: { promptTokens: 300, completionTokens: 70, latencyMs: 20 },
      output: { message: 'You sold RELIANCE into a falling, red screen at 1240.5. Next time, write your exit rule before you enter.', severity: 'caution', question: 'What would have made you hold?' },
      steps: [{ type: 'model', toolCalls: [], promptTokens: 300, completionTokens: 70, latencyMs: 20 }],
    }),
    budget: { deadlineMs: 2_000, coachReserveMs: 500 },
    sleep: async () => {},
    ...over,
  }
  return Object.assign(d, { get modelCalls() { return state.modelCalls } })
}

const run = async (body: unknown, d = deps()) => {
  const res = await runLab(body, d)
  return { status: res.status, body: (await res.json()) as LabResult & { error?: string } }
}

describe('Agent Lab', () => {
  it('a calm decision: Monitor flags nothing, the agent spends no tokens, the plain LLM still answers', async () => {
    const research = vi.fn()
    const { status, body } = await run({ scenarioId: 'COV-20', journal: CALM }, deps({ research }))
    expect(status).toBe(200)
    expect(body.monitor.event).toBeNull()
    expect(body.monitor.rules.every(r => !r.fired)).toBe(true)
    expect(body.agent.path).toBe('rejected')
    expect(body.agent.score.tokens).toBe(0)
    expect(research).not.toHaveBeenCalled()
    expect(body.plain.text).toBe(PLAIN_TEXT)
  })

  it('a panic sell takes the full path, and the plain answer\'s hindsight figure is marked unsupported', async () => {
    const { body } = await run({ scenarioId: 'COV-20', journal: PANIC, question: 'Should I have sold?' })
    expect(body.monitor.event?.kind).toBe('panic_sell')
    expect(body.monitor.rules.find(r => r.fired)?.kind).toBe('panic_sell')
    expect(body.agent.path).toBe('full')
    expect(body.agent.score.toolCalls).toBe(1)
    expect(body.agent.score.unsupported).toBe(0)
    const bad = body.plain.score.sentences.filter(s => !s.supported).map(s => s.text)
    expect(bad).toEqual(['NIFTY fell 12.5% over the following week, so the panic was understandable.'])
    expect(body.decision).toMatchObject({ side: 'SELL', symbol: 'RELIANCE', quantity: 30, holdingBefore: 30, time: '09:55', question: 'Should I have sold?' })
    expect(body.plain.prompt).toContain('SELL 30 RELIANCE')
  })

  it('injected faults walk the fallback ladder', async () => {
    const r1 = await run({ scenarioId: 'COV-20', journal: PANIC, faults: { research: 'error' } })
    expect(r1.body.agent.path).toBe('monitor_only')
    expect(r1.body.agent.research?.error).toMatch(/Fault injected/)
    // Monitor's own facts are part of the yardstick: a coach quoting them is not "unsupported".
    const lossPct = String(r1.body.monitor.event?.summary.match(/(\d+\.\d+)% below the average cost/)?.[1])
    const coachQuotes = deps({ coach: async () => ({ runId: 'c', agent: 'coach', status: 'ok', usage: { promptTokens: 1, completionTokens: 1, latencyMs: 1 }, steps: [], output: { message: `You sold RELIANCE in a panic, cutting a ${lossPct}% loss. Pause before you sell next time.`, severity: 'caution', question: 'What would a pause change?' } }) })
    const r1b = await run({ scenarioId: 'COV-20', journal: PANIC, faults: { research: 'error' } }, coachQuotes)
    expect(r1b.body.agent.score.unsupported).toBe(0)
    const r2 = await run({ scenarioId: 'COV-20', journal: PANIC, faults: { coach: 'error' } })
    expect(r2.body.agent.path).toBe('template')
    expect(r2.body.agent.feedback?.message).toBeTruthy()
    const r3 = await run({ scenarioId: 'COV-20', journal: PANIC, faults: { research: 'slow' } }, deps({ sleep: () => new Promise(r => setTimeout(r, 1_800)) }))
    expect(r3.body.agent.path).toBe('monitor_only')
    expect(r3.body.agent.notes.join(' ')).toMatch(/research cut off/)
  })

  it('refuses a journal that does not end in an order, and stops when the quota says no', async () => {
    expect((await run({ scenarioId: 'COV-20', journal: journal([]) })).status).toBe(400)
    const d = deps({ beforeSpend: async () => Response.json({ error: 'rate_limited' }, { status: 429 }) })
    expect((await run({ scenarioId: 'COV-20', journal: PANIC }, d)).status).toBe(429)
    expect(d.modelCalls).toBe(0)
  })

  it('flattens a chat model\'s Markdown into sentences without losing words', () => {
    const md = '### Quick answer\n**Yes – selling was prudent.**\n---\n| Factor | What happened |\n|---|---|\n| **Mood** | NIFTY slumped |\n- hold on'
    expect(tidyMarkdown(md)).toBe('Quick answer.\nYes – selling was prudent.\nFactor — What happened.\nMood — NIFTY slumped.\nhold on.')
  })

  it('the yardstick never contains data from after the decision', () => {
    const cut = datasetAt(SCENARIOS['COV-20'].dataset, 40)
    expect(Object.values(cut.timeline).every(tl => tl.bars.every(b => b.minute <= 40))).toBe(true)
    expect(cut.news.every(n => n.fireAt <= 40)).toBe(true)
    expect(Object.values(cut.indices ?? {}).every(a => a.every(p => p.minute <= 40))).toBe(true)
  })
})
