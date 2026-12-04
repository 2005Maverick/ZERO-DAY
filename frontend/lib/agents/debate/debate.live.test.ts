import { describe, it, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { createGroqCaller } from '../model'
import { withRetry } from '../retry'
import type { ToolContext } from '../types'
import { buy, drive, qtyFor, COV20_DATASET } from '@/lib/monitor/test-helpers'
import { debateFacts, runDebate } from './debate'

// LIVE debate run in-process (ADR-017). Reproduces the reported real-app case: COV-20,
// an INDIGO position, debate at minute 62.
//   ZDM_DEBATE_OUT=<file> npx vitest run -c vitest.live.config.ts lib/agents/debate/debate.live.test.ts
// Observation, not a gate. Writes the full trace summary (statuses, full errors, tokens) to ZDM_DEBATE_OUT.
// Written by Claude (2026-12-04).

const env = { ...process.env, ...loadEnv('test', process.cwd(), ['GROQ_', 'ZDM_']) }
const keys = Object.keys(env).filter(k => /^GROQ_API_KEY_\d+$/.test(k)).sort().map(k => env[k]!).filter(Boolean)

describe.skipIf(keys.length === 0)('LIVE debate', () => {
  it('2 rounds on an INDIGO position at minute 62 (COV-20)', async () => {
    const s = drive([50, buy('INDIGO', qtyFor('INDIGO', 50, 20_000)), 12, { type: 'PAUSE' }])
    const simMinute = s.entries.at(-1)!.simMinute
    const ctx: Omit<ToolContext, 'signal'> = { session: { source: 'server_replay', scenarioId: 'COV-20', simMinute, state: s.live }, scenario: COV20_DATASET }
    const run = await runDebate({ rounds: 2, setup: { symbol: 'INDIGO', scenarioLabel: 'Covid Day Zero: 9 March 2020, NSE (India)', simMinute, facts: await debateFacts('INDIGO', ctx) } }, { model: withRetry(createGroqCaller({ keys })), ctx, deadlineMs: 55_000 })
    const summary = {
      simMinute, path: run.path, verdictSource: run.verdictSource, notes: run.notes, totalMs: run.timings.totalMs,
      runs: run.runs.map(r => ({
        agent: r.agent, model: r.model, status: r.status, error: r.error, tokens: r.usage.promptTokens + r.usage.completionTokens, ms: r.usage.latencyMs,
        steps: r.steps.map(st => (st.type === 'model' ? { model: st.toolCalls.map(c => `${c.name}(${c.arguments})`), text: st.text?.slice(0, 300) } : { tool: st.name, error: st.error?.slice(0, 300), kind: st.errorKind })),
      })),
      transcript: run.transcript, verdict: run.verdict,
    }
    if (env.ZDM_DEBATE_OUT) writeFileSync(env.ZDM_DEBATE_OUT, JSON.stringify(summary, null, 2))
    expect(['full', 'degraded', 'template']).toContain(run.path)
  }, 120_000)
})
