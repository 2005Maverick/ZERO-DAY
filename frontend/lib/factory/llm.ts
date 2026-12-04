import type { z } from 'zod'
import type { ModelCaller } from '@/lib/agents/model'
import { runSingleShot } from '@/lib/agents/single-shot'
import type { AgentName, AgentRun, AgentSpec } from '@/lib/agents/types'

// ============================================================================
// Scenario factory (ADR-016): one structured LLM call per stage, through the
// project's single-shot runner (strict json_schema + Zod check + one repair,
// ADR-001), so the factory gets the same guarantees as the Coach.
// The runner's `name` is typed as the three live agents (it names audit rows in
// the database); factory runs are offline and never stored, so their names are
// cast. Written by Claude (2026-12-04).
// ============================================================================

/** Groq model for the factory: the larger gpt-oss, for better recall of historical facts. */
export const FACTORY_MODEL = 'openai/gpt-oss-120b'

export interface StructuredCall<In, Out> {
  name: string
  system: string
  user: (input: In) => string
  output: z.ZodType<Out>
  /** content check beyond the schema: null = accept, else a message for the repair attempt */
  check?: (out: Out, input: In) => string | null
  maxTokens?: number
}

export class StageError extends Error {
  constructor(public stage: string, message: string, public run?: AgentRun<unknown>) {
    super(`${stage}: ${message}`)
    this.name = 'StageError'
  }
}

export async function callStructured<In, Out>(call: StructuredCall<In, Out>, input: In, model: ModelCaller, modelId = FACTORY_MODEL): Promise<Out> {
  const spec: AgentSpec<In, Out> = {
    name: call.name as unknown as AgentName,
    kind: 'single_shot',
    model: modelId,
    systemPrompt: call.system,
    buildUserMessage: call.user,
    tools: [],
    output: call.output,
    // 2 attempts = one repair, as for the Coach; reasoning tokens count against maxTokens.
    limits: { maxSteps: 2, maxTokens: call.maxTokens ?? 8000, timeoutMs: 120_000, toolTimeoutMs: 0 },
    check: call.check ? (out, _steps, inp) => call.check!(out, inp) : undefined,
    reasoningEffort: 'medium',
  }
  const run = await runSingleShot(spec, input, { model })
  if (run.status !== 'ok' || run.output === null) throw new StageError(call.name, `${run.status}: ${run.error ?? 'no output'}`, run as AgentRun<unknown>)
  return run.output
}
