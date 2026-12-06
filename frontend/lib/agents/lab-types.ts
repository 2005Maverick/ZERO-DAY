// Types and constants shared by the Agent Lab API (lib/agents/lab.ts, server-only)
// and the /lab page. No server imports here. Written by Claude (2026-12-06).

import type { CheckedSentence } from '@/lib/orus/market-facts'

export type ResearchFault = 'none' | 'error' | 'slow'
export type CoachFault = 'none' | 'error'

/** What each Monitor rule looks for, in plain words (thresholds from lib/monitor/thresholds.ts). */
export const RULE_TEXT: Record<string, { label: string; rule: string }> = {
  panic_sell: { label: 'Panic sell', rule: 'Selling a stock that is ≥5% below yesterday’s close, ≥2× its normal daily move, and still falling over the last 15 minutes.' },
  revenge_trade: { label: 'Revenge trade', rule: 'A BUY within 10 minutes of a loss-making SELL, at ≥1.5× that sell’s size.' },
  averaging_down: { label: 'Averaging down', rule: 'Buying more of a position that is already ≥2% underwater.' },
  news_reflex: { label: 'News reflex', rule: 'An order within 2 minutes of a headline, with no pause in between.' },
  oversized_position: { label: 'Oversized position', rule: 'A BUY worth more than 30% of the account in one order.' },
  overtrading: { label: 'Overtrading', rule: '5 or more orders within 15 minutes.' },
}

export interface LabStepView {
  type: 'model' | 'tool'
  /** model: text and tool calls requested; tool: name, args, result or error */
  name?: string
  args?: unknown
  result?: unknown
  error?: string
  text?: string
  toolCalls?: { name: string; arguments: string }[]
  promptTokens?: number
  completionTokens?: number
  latencyMs: number
}

export interface LabAgentRunView {
  agent: string
  model?: string
  status: string
  error?: string
  output: unknown
  steps: LabStepView[]
  usage: { promptTokens: number; completionTokens: number; latencyMs: number }
}

export interface LabScore {
  sentences: CheckedSentence[]
  /** sentences that quote a number or time */
  withFigures: number
  /** of those, how many quote something not in the data at decision time */
  unsupported: number
  tokens: number
  latencyMs: number
  modelCalls: number
  toolCalls: number
}

export interface LabResult {
  decision: {
    scenarioId: string; label: string; time: string; tz: string; minute: number
    side: 'BUY' | 'SELL'; symbol: string; quantity: number; price: number
    notional: number; equity: number; pctOfEquity: number; holdingBefore: number
    question: string
  }
  /** the data both answers are judged against: what existed at the decision minute */
  groundTruth: { note: string; facts: unknown }
  monitor: {
    latencyMs: number
    rules: { kind: string; label: string; rule: string; fired: boolean }[]
    event: { kind: string; summary: string; facts: Record<string, string | number | boolean> } | null
  }
  plain: {
    model: string
    system: string
    prompt: string
    text: string | null
    error?: string
    score: LabScore
  }
  agent: {
    path: 'full' | 'monitor_only' | 'template' | 'rejected'
    feedback: { message: string; severity: string; question: string } | null
    research: LabAgentRunView | null
    coach: LabAgentRunView | null
    notes: string[]
    timings: { monitorMs: number; researchMs: number; coachMs: number; totalMs: number }
    faults: { research: ResearchFault; coach: CoachFault }
    score: LabScore
  }
}
