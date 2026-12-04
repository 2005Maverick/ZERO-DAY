import { describe, it, expect, vi } from 'vitest'
import { handleSupervisor, describeSessionFacts, type SupervisorDeps } from './supervisor'
import { createConversationMemory } from './memory'
import { fakeGroq } from './test-fakes'

// ADR-017: the ORUS supervisor (routing + memory + task passthrough). Written by Claude (2026-12-04).

const post = (body: unknown) => new Request('http://x/api/orus', { method: 'POST', body: JSON.stringify(body) })
const msg = (message: string, over: Record<string, unknown> = {}) => ({ kind: 'message', conversationId: 'conv-0001', message, ...over })
function deps(replies: Parameters<typeof fakeGroq>[0], over: Partial<SupervisorDeps> = {}) {
  const model = fakeGroq(replies)
  const d: SupervisorDeps = { auth: async () => 'user-1', model, memory: createConversationMemory(), ...over }
  return { d, model }
}
const lastSession = { scenarioId: 'COV-20', returnPct: -3.2, flags: { panic_sell: 2, overtrading: 1, revenge_trade: 0 } }

describe('handleSupervisor: messages', () => {
  it('routes a concept question to the tutor and says so', async () => {
    const { d, model } = deps(['RSI measures momentum.'])
    const out = await (await handleSupervisor(post(msg('What is RSI?')), d)).json()
    expect(out).toMatchObject({ reply: 'RSI measures momentum.', routedTo: 'tutor', conversationId: 'conv-0001' })
    expect(JSON.stringify(model.bodies[0])).toContain('quantitative trading teacher')
  })

  it('keeps conversational memory: the second call sends the first exchange, and a follow-up sticks to the tutor', async () => {
    const { d, model } = deps(['RSI measures momentum.', 'Because it compares gains to losses.'])
    await handleSupervisor(post(msg('What is RSI?')), d)
    const out = await (await handleSupervisor(post(msg('why?')), d)).json()
    expect(out.routedTo).toBe('tutor')
    const sent = (model.bodies[1].messages as { content: string }[]).map(m => m.content)
    expect(sent).toContain('What is RSI?')
    expect(sent).toContain('RSI measures momentum.')
  })

  it('memory is per user: another user in the same conversation id sees nothing', async () => {
    const memory = createConversationMemory()
    const a = deps(['A1'], { memory })
    await handleSupervisor(post(msg('What is RSI?')), a.d)
    const b = deps(['B1'], { memory, auth: async () => 'user-2' })
    await handleSupervisor(post(msg('What is VWAP?')), b.d)
    const sent = (b.model.bodies[0].messages as { content: string }[]).map(m => m.content)
    expect(sent).not.toContain('What is RSI?')
  })

  it('a cold instance is seeded from the browser history', async () => {
    const { d, model } = deps(['ok'])
    await handleSupervisor(post(msg('and the academy?', { history: [{ role: 'user', content: 'where is progress' }, { role: 'assistant', content: 'At /progress.' }] })), d)
    expect((model.bodies[0].messages as { content: string }[]).map(m => m.content)).toContain('At /progress.')
  })

  it('sentiment: classifies only the quoted headline and explains the score honestly', async () => {
    const { d, model } = deps(['{"score": 18, "type": "bearish"}'])
    const out = await (await handleSupervisor(post(msg('Is "Yes Bank placed under moratorium by RBI" bullish or bearish?')), d)).json()
    expect(out.routedTo).toBe('sentiment')
    expect(out.reply).toMatch(/bearish[\s\S]*18[\s\S]*not a prediction/)
    expect(JSON.stringify(model.bodies[0])).toContain('Yes Bank placed under moratorium by RBI')
  })

  it('debrief without a finished session: a deterministic answer, no model call', async () => {
    const { d, model } = deps([])
    const out = await (await handleSupervisor(post(msg('How did I do in my last session?')), d)).json()
    expect(out.routedTo).toBe('debrief')
    expect(out.reply).toMatch(/don't have a finished session/)
    expect(model.bodies).toHaveLength(0)
  })

  it('debrief with session facts: a grounded answer passes; an invented number is replaced by the facts', async () => {
    const ok = deps(['You panic-sold 2 times; practise pausing before a sell.'])
    const good = await (await handleSupervisor(post(msg('how did I do?', { context: { lastSession } })), ok.d)).json()
    expect(good).toMatchObject({ routedTo: 'debrief', reply: expect.stringMatching(/panic-sold 2 times/) })
    expect(good.fallback).toBeUndefined()

    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = deps(['You lost 47% and panic-sold 9 times.'])
    const out = await (await handleSupervisor(post(msg('how did I do?', { context: { lastSession } })), bad.d)).json()
    expect(out.fallback).toBe(true)
    expect(out.reply).not.toMatch(/47|9 times/)
    expect(out.reply).toContain('Panic sell 2 times')
  })

  it('model down → a clear reply naming the specialist, flagged; never a 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { d } = deps([429])
    const res = await handleSupervisor(post(msg('What is RSI?')), d)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ fallback: true, routedTo: 'tutor', reply: expect.stringMatching(/tutor specialist/) })
  })

  it.each([
    ['no kind', { message: 'hi', conversationId: 'conv-0001' }],
    ['empty message', msg('   ')],
    ['bad conversation id', msg('hi', { conversationId: '../../etc' })],
    ['message too long', msg('x'.repeat(2001))],
    ['unknown task', { kind: 'task', task: 'drop-tables', payload: {} }],
  ])('400 on %s', async (_l, body) => {
    const { d, model } = deps([])
    const res = await handleSupervisor(post(body), d)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/Invalid request/)
    expect(model.bodies).toHaveLength(0)
  })

  it('auth refusal is returned as-is', async () => {
    const { d } = deps([], { auth: async () => Response.json({ error: 'not signed in' }, { status: 401 }) })
    expect((await handleSupervisor(post(msg('hi')), d)).status).toBe(401)
  })
})

describe('handleSupervisor: tasks (the V1 bodies)', () => {
  it('validates against the specialist schema: the portfolio-feedback crash input → 400', async () => {
    const { d } = deps([])
    const res = await handleSupervisor(post({ kind: 'task', task: 'portfolio-feedback', payload: { scenarioSlug: 'x' } }), d)
    expect(res.status).toBe(400)
  })
  it('runs a valid task with the V1 response format', async () => {
    const { d } = deps(['{"score": 70, "type": "bullish"}'])
    const res = await handleSupervisor(post({ kind: 'task', task: 'sentiment', payload: { headline: 'Profits beat estimates' } }), d)
    expect(await res.json()).toEqual({ score: 70, type: 'bullish' })
  })
})

describe('describeSessionFacts', () => {
  it('lists only flagged patterns, with plain names', () => {
    expect(describeSessionFacts(lastSession, 4)).toBe('Scenario: COV-20. Return: -3.2%. Patterns the monitor flagged: Panic sell 2 times, Overtrading 1 time. Sessions played on this device: 4.')
  })
})
