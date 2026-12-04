import 'server-only'
import { z } from 'zod'
import { V1_MODEL_PARAMS, REASONING_HEADROOM } from '@/lib/ai/v1-model'
import { ungroundedNumbers } from '@/lib/agents/research/grounding'
import { PATTERN_LABELS } from '@/lib/monitor/templates'
import { ChatTurn, describeIssues } from './schemas'
import { chatReply, classifySentiment, teacherPrompt } from './specialists'
import { completeText, type OrusModelDeps } from './groq-v1'
import { routeMessage, type RouteDecision, type RoutedSpecialist } from './router'
import type { ConversationMemory, MemoryTurn } from './memory'
import { TASK_NAMES, runTask, type TaskName } from './tasks'

// ============================================================================
// POST /api/orus: the ORUS SUPERVISOR (ADR-017, "Way 5"). One entry point that
//   - for a free-text MESSAGE: routes it to a specialist (router.ts: chat, tutor,
//     sentiment, debrief), with per-conversation memory (memory.ts), and says who
//     answered and why;
//   - for a structured TASK (the V1 routes' bodies): validates it against that
//     specialist's schema and runs it (tasks.ts), so old and new callers share one path.
// It never invents session facts: the debrief specialist answers only from the
// numbers the browser sent, checked with the same grounding matcher Research uses.
// Written by Claude (2026-12-04).
// ============================================================================

const SessionFacts = z.object({
  scenarioId: z.string().max(64),
  returnPct: z.number().finite(),
  flags: z.record(z.string().max(40), z.number().int().min(0).max(1000)),
  endedAt: z.string().max(40).optional(),
  archetype: z.string().max(40).optional(),
})
export type SessionFacts = z.infer<typeof SessionFacts>

const MessageBody = z.object({
  kind: z.literal('message'),
  conversationId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'conversationId must be 8-64 letters, digits, _ or -'),
  message: z.string().trim().min(1, 'message is empty').max(2000),
  surface: z.enum(['help', 'copilot']).default('help'),
  /** the browser's last turns: seed the memory when this instance has none */
  history: z.array(ChatTurn).max(12).optional(),
  context: z.object({
    availableImages: z.array(z.string().max(60)).max(200).optional(),
    marketContext: z.object({ price: z.union([z.number(), z.string().max(40)]).optional(), rsi: z.union([z.number(), z.string().max(40)]).optional(), macd: z.union([z.number(), z.string().max(40)]).optional(), news: z.string().max(500).optional() }).optional(),
    lastSession: SessionFacts.optional(),
    sessionsPlayed: z.number().int().min(0).max(10_000).optional(),
  }).optional(),
})

const TaskBody = z.object({
  kind: z.literal('task'),
  task: z.enum(TASK_NAMES as [TaskName, ...TaskName[]]),
  payload: z.unknown(),
})

export const SupervisorBody = z.discriminatedUnion('kind', [MessageBody, TaskBody])

export interface SupervisorDeps {
  auth(): Promise<string | Response>
  model: OrusModelDeps
  memory: ConversationMemory
}

export interface SupervisorReply {
  reply: string
  routedTo: RoutedSpecialist
  reason: string
  conversationId: string
  /** true when the answer is a fallback (model unavailable, or an ungrounded answer replaced) */
  fallback?: boolean
}

const json = (body: unknown, status = 200) => Response.json(body, { status })

export async function handleSupervisor(req: Request, deps: SupervisorDeps): Promise<Response> {
  const who = await deps.auth()
  if (who instanceof Response) return who
  let raw: unknown
  try { raw = await req.json() } catch { return json({ error: 'Invalid JSON body' }, 400) }
  const body = SupervisorBody.safeParse(raw)
  if (!body.success) return json({ error: `Invalid request: ${describeIssues(body.error)}` }, 400)
  if (body.data.kind === 'task') return runTask(body.data.task, body.data.payload, deps.model)
  return json(await answerMessage(who, body.data, deps))
}

async function answerMessage(userId: string, body: z.infer<typeof MessageBody>, deps: SupervisorDeps): Promise<SupervisorReply> {
  let turns = deps.memory.get(userId, body.conversationId)
  if (turns.length === 0 && body.history?.length) {
    deps.memory.append(userId, body.conversationId, body.history)   // cold instance: seed from the browser
    turns = deps.memory.get(userId, body.conversationId)
  }
  const lastSpecialist = [...turns].reverse().find(t => t.role === 'assistant' && t.specialist)?.specialist
  const decision = routeMessage(body.message, { surface: body.surface, lastSpecialist })

  let answer: { reply: string; fallback?: boolean }
  try {
    answer = await dispatch(decision, body, turns, deps.model)
  } catch (err) {
    console.error(`[orus/supervisor] ${decision.specialist} failed:`, err instanceof Error ? err.message : err)
    answer = { reply: `Couldn't reach the ${decision.specialist} specialist just now. Please try again in a moment.`, fallback: true }
  }
  deps.memory.append(userId, body.conversationId, [
    { role: 'user', content: body.message },
    { role: 'assistant', content: answer.reply, specialist: decision.specialist },
  ])
  return { reply: answer.reply, routedTo: decision.specialist, reason: decision.reason, conversationId: body.conversationId, ...(answer.fallback ? { fallback: true } : {}) }
}

const asMessages = (turns: readonly MemoryTurn[]) => turns.map(t => ({ role: t.role, content: t.content }))

async function dispatch(d: RouteDecision, body: z.infer<typeof MessageBody>, turns: MemoryTurn[], model: OrusModelDeps): Promise<{ reply: string; fallback?: boolean }> {
  const conversation = [...asMessages(turns), { role: 'user' as const, content: body.message }]
  switch (d.specialist) {
    case 'chat':
      return { reply: (await chatReply(conversation, body.context?.availableImages, model)) || "I couldn't generate a response for that — try rephrasing?" }
    case 'tutor': {
      const reply = await completeText(model, {
        ...V1_MODEL_PARAMS,
        messages: [{ role: 'system', content: teacherPrompt(body.context?.marketContext) }, ...conversation.slice(-12)],
        temperature: 0.5, max_tokens: 700 + REASONING_HEADROOM,
      })
      return { reply: reply || "I couldn't generate an explanation for that — try rephrasing?" }
    }
    case 'sentiment': {
      const s = await classifySentiment(d.headline!, model)
      return { reply: `That headline reads **${s.type}** (score ${Math.round(s.score)} on a 0–100 scale, where 50 is neutral). That is a model's reading of its tone, not a prediction of the price: the same headline can move a market either way depending on what was already expected.` }
    }
    case 'debrief':
      return debriefAnswer(body, conversation, model)
  }
}

/** Plain facts about the player's last session; every number in a debrief answer must come from here. */
export function describeSessionFacts(s: SessionFacts, sessionsPlayed?: number): string {
  const flags = Object.entries(s.flags).filter(([, n]) => n > 0)
  return [
    `Scenario: ${s.scenarioId}. Return: ${s.returnPct}%.`,
    flags.length
      ? `Patterns the monitor flagged: ${flags.map(([k, n]) => `${PATTERN_LABELS[k] ?? k} ${n} time${n === 1 ? '' : 's'}`).join(', ')}.`
      : 'The monitor flagged none of the six patterns.',
    ...(s.archetype ? [`Behaviour archetype: ${s.archetype}.`] : []),
    ...(sessionsPlayed !== undefined ? [`Sessions played on this device: ${sessionsPlayed}.`] : []),
  ].join(' ')
}

async function debriefAnswer(body: z.infer<typeof MessageBody>, conversation: { role: 'user' | 'assistant'; content: string }[], model: OrusModelDeps): Promise<{ reply: string; fallback?: boolean }> {
  const last = body.context?.lastSession
  if (!last) {
    return { reply: "I don't have a finished session from you on this device yet. Play a scenario to the closing bell (or end it), and I can talk you through what the monitor saw. Your debrief page also shows it." }
  }
  const facts = describeSessionFacts(last, body.context?.sessionsPlayed)
  const reply = await completeText(model, {
    ...V1_MODEL_PARAMS,
    messages: [
      { role: 'system', content: `You are ORUS's debrief specialist in a trading simulator. Answer the player's question about their own trading using ONLY these facts:\n${facts}\nRules: second person, 2-4 short sentences, name the most frequent pattern and one concrete thing to practise next. Use no numbers other than the ones in the facts. No emoji, no headings.` },
      ...conversation.slice(-6),
    ],
    temperature: 0.3, max_tokens: 300 + REASONING_HEADROOM,
  })
  const bad = ungroundedNumbers(reply, facts)
  if (!reply || bad.length) {
    console.warn(`[orus/debrief-chat] replaced an answer with ungrounded numbers: ${bad.join(', ')}`)
    return { reply: `Here is what the record shows. ${facts} The debrief page lists the drills picked for your most frequent pattern.`, fallback: true }
  }
  return { reply }
}
