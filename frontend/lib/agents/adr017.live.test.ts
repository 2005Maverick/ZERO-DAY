import { describe, it, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { monitorSession } from '@/lib/monitor/monitor'
import { buy, drive, findMoment, px, qtyFor, sell, COV20_DATASET } from '@/lib/monitor/test-helpers'

// LIVE smoke run for ADR-017 against a running LOCAL DEV server in demo mode
// (`next dev`, NEXT_PUBLIC_DEMO_MODE=true). Real Groq calls; small on purpose:
// 1 demo pipeline run, 2 supervisor messages, 1 two-round debate, plus the
// portfolio-feedback validation check. Observation, not a gate: statuses and
// token counts are written to docs/evidence/agents-live-2026-12-04.json.
// Run: ZDM_BASE_URL=http://localhost:3123 npx vitest run -c vitest.live.config.ts lib/agents/adr017.live.test.ts
// Written by Claude (2026-12-04).

const env = { ...process.env, ...loadEnv('test', process.cwd(), ['GROQ_', 'ZDM_']) }
const base = env.ZDM_BASE_URL
const hasKeys = Object.keys(env).some(k => /^GROQ_API_KEY_\d+$/.test(k))
const out: Record<string, unknown> = { date: '2026-12-04', server: 'next dev (demo mode, local)' }

const post = async (path: string, body: unknown) => {
  const started = Date.now()
  const res = await fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const text = await res.text()
  let json: unknown = text
  try { json = JSON.parse(text) } catch { /* keep text */ }
  return { status: res.status, ms: Date.now() - started, json: json as Record<string, unknown> }
}

describe.skipIf(!base || !hasKeys)('LIVE ADR-017 smoke (local demo server)', () => {
  it('portfolio-feedback: a bad body is a 400, not a 500', async () => {
    const r = await post('/api/portfolio-feedback', { scenarioSlug: 'covid' })
    out.portfolioFeedbackBadBody = { status: r.status, error: r.json.error }
    expect(r.status).toBe(400)
  }, 30_000)

  it('demo pipeline: Monitor → Research → Coach on a real revenge trade', async () => {
    const loss = findMoment('a 5-minute loss', (s, m) => m > 20 && m + 5 < 70 && px(s, m + 5) < px(s, m) * 0.998)
    const q = qtyFor(loss.symbol, loss.minute, 15_000)
    const session = drive([loss.minute, buy(loss.symbol, q), 5, sell(loss.symbol, q), 2, buy('TCS', qtyFor('TCS', loss.minute + 7, 30_000))])
    const event = monitorSession(session.entries, COV20_DATASET).find(e => e.kind === 'revenge_trade')!
    const r = await post('/api/pipeline', { demo: true, scenarioId: 'COV-20', journal: session.entries, actionSeq: event.actionSeq, claimed: { kind: event.kind, simMinute: event.simMinute, symbol: event.symbol } })
    out.demoPipeline = { status: r.status, ms: r.ms, path: r.json.path, audited: r.json.audited, feedback: r.json.feedback }
    expect(r.status).toBe(200)
  }, 60_000)

  it('supervisor: a concept question and a debrief question', async () => {
    const id = `live${Date.now().toString(36)}`
    const a = await post('/api/orus', { kind: 'message', conversationId: id, message: 'What is VWAP, in two sentences?' })
    const b = await post('/api/orus', { kind: 'message', conversationId: id, message: 'How did I do in my last session?', context: { lastSession: { scenarioId: 'COV-20', returnPct: -2.4, flags: { panic_sell: 2, overtrading: 1 } } } })
    out.supervisor = [a, b].map(r => ({ status: r.status, ms: r.ms, routedTo: r.json.routedTo, fallback: r.json.fallback ?? false, reply: r.json.reply }))
    expect(a.json.routedTo).toBe('tutor')
    expect(b.json.routedTo).toBe('debrief')
  }, 60_000)

  it('debate: 2 rounds on an open position', async () => {
    // The reported real-app case (2026-12-04 fix): an INDIGO position, debate at minute 62.
    const m = { symbol: 'INDIGO' }
    const holding = drive([50, buy('INDIGO', qtyFor('INDIGO', 50, 20_000)), 12, { type: 'PAUSE' }])
    const r = await post('/api/debate', { demo: true, scenarioId: 'COV-20', journal: holding.entries, symbol: m.symbol, rounds: 2 })
    out.debate = { status: r.status, ms: r.ms, path: r.json.path, verdictSource: r.json.verdictSource, usage: r.json.usage, notes: r.json.notes, transcript: r.json.transcript, verdict: r.json.verdict }
    writeFileSync(env.ZDM_LIVE_OUT ?? '../docs/evidence/agents-live-2026-12-04.json', JSON.stringify(out, null, 2))
    expect(r.status).toBe(200)
  }, 90_000)
})
