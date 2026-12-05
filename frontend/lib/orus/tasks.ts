import 'server-only'
import type { z } from 'zod'
import type { DebriefRequest } from '@/lib/behavior/types'
import { ChatBody, CopilotBody, DebriefBody, FeedbackBody, PortfolioFeedbackBody, SentimentBody, TutorBody, describeIssues } from './schemas'
import { runChat, runCopilot, runFeedback, runPortfolioFeedback, runSentiment, runTutor } from './specialists'
import { runDebrief } from './debrief'
import type { OrusModelDeps } from './groq-v1'

// ============================================================================
// Structured ORUS tasks (ADR-017): one entry per V1 route. The old routes are now
// thin wrappers over handleOrusTask, and the supervisor dispatches structured
// requests through runTask, so both validate the same way.
// Written by Claude (2026-12-04).
// ============================================================================

interface Task<S extends z.ZodType> {
  schema: S
  run(input: z.infer<S>, model: OrusModelDeps): Promise<Response>
}
const task = <S extends z.ZodType>(t: Task<S>) => t as unknown as Task<z.ZodType>

export const TASKS = {
  chat: task({ schema: ChatBody, run: runChat }),
  copilot: task({ schema: CopilotBody, run: runCopilot }),
  tutor: task({ schema: TutorBody, run: runTutor }),
  sentiment: task({ schema: SentimentBody, run: runSentiment }),
  feedback: task({ schema: FeedbackBody, run: runFeedback }),
  'portfolio-feedback': task({ schema: PortfolioFeedbackBody, run: runPortfolioFeedback }),
  debrief: task({ schema: DebriefBody, run: (input, model) => runDebrief(input as unknown as DebriefRequest, model) }),
} as const
export type TaskName = keyof typeof TASKS
export const TASK_NAMES = Object.keys(TASKS) as TaskName[]

const json = (body: unknown, status = 200) => Response.json(body, { status })

/** Validate, then run. A bad body → 400 with what is wrong; a crash inside → 500, logged. */
export async function runTask(name: TaskName, raw: unknown, model: OrusModelDeps): Promise<Response> {
  const spec = TASKS[name]
  const parsed = spec.schema.safeParse(raw)
  if (!parsed.success) {
    return json({ error: `Invalid request to ${name}: ${describeIssues(parsed.error)}` }, 400)
  }
  try {
    return await spec.run(parsed.data, model)
  } catch (err) {
    console.error(`[orus/${name}] unexpected error:`, err)
    return json({ error: `ORUS ${name} failed unexpectedly. Please try again.` }, 500)
  }
}

export interface OrusRouteDeps {
  /** user id, or a Response to return as-is (401 / 429) */
  auth(): Promise<string | Response>
  model: OrusModelDeps
}

/** What each old /api/<name> route does now: auth, parse JSON, validate, run. */
export async function handleOrusTask(name: TaskName, req: Request, deps: OrusRouteDeps): Promise<Response> {
  const who = await deps.auth()
  if (who instanceof Response) return who
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  return runTask(name, raw, deps.model)
}
