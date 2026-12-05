import 'server-only'
import { z } from 'zod'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { JournalSchema, unknownSymbols } from '@/lib/session/action-schema'
import type { MemoryLimiter } from './memory-limiter'
import { pipelineOnLog, toPipelineResponse, type PipelineRequestDeps } from './pipeline-request'

// ============================================================================
// POST /api/pipeline in LOCAL DEMO MODE (ADR-017). Without Supabase there is no
// signed-in user and no stored log, so the coach always fell back to "Standard
// feedback". Here the browser sends its own journal; the server still:
//   - validates every action (Zod) and the scenario's symbols;
//   - REPLAYS the journal and re-runs Monitor: the claimed event must reappear for
//     that exact action before any token is spent (same core as the signed-in path);
//   - limits each client address in memory (no database quota without a user).
// It writes nothing to the database. Only reachable when demoAgentsEnabled()
// (never in a production build or on Vercel production; see demo-agents.ts).
// A journal from the browser is the client's own word (ADR-002): replay stops it
// inventing prices or fills, not choosing which actions to send. Acceptable for
// a local demo; it is why this path never runs in production.
// Written by Claude (2026-12-04).
// ============================================================================

export const DemoPipelineBody = z.object({
  demo: z.literal(true),
  scenarioId: z.string().min(1).max(64),
  journal: JournalSchema,
  actionSeq: z.number().int().min(0),
  claimed: z.object({
    kind: z.string().min(1).max(40),
    simMinute: z.number().int().min(0),
    symbol: z.string().max(20).optional(),
  }),
})

export interface DemoPipelineDeps extends Pick<PipelineRequestDeps, 'research' | 'coach' | 'budget' | 'newId'> {
  limiter: MemoryLimiter
  clientKey: string
}

const json = (body: unknown, status = 200) => Response.json(body, { status })

export async function handleDemoPipelineRequest(raw: unknown, deps: DemoPipelineDeps): Promise<Response> {
  const body = DemoPipelineBody.safeParse(raw)
  if (!body.success) return json({ error: 'invalid body', details: z.prettifyError(body.error) }, 400)
  const { scenarioId, journal, actionSeq, claimed } = body.data

  const scenario = SCENARIOS[scenarioId]
  if (!scenario) return json({ error: `scenario ${scenarioId} is not supported yet` }, 400)
  const unknown = unknownSymbols(journal, Object.keys(scenario.dataset.timeline))
  if (unknown.length) return json({ error: `the journal uses symbols this scenario does not trade: ${unknown.join(', ')}` }, 400)
  if (journal.length <= actionSeq) return json({ error: `actionSeq ${actionSeq} is not in the journal (${journal.length} entries)` }, 400)

  const core = await pipelineOnLog({
    scenarioId, entries: journal.slice(0, actionSeq + 1), actionSeq, claimed,
    research: deps.research, coach: deps.coach,
    beforeSpend: async () => (deps.limiter.take(deps.clientKey) ? null : json({ error: 'rate_limited' }, 429)),
    budget: deps.budget, newId: deps.newId,
  })
  if (!core.ok) return core.response
  // Demo mode stores nothing (no database): audited is always false, and the response says why.
  return json({ ...toPipelineResponse(core.run, false), demo: true })
}

/**
 * Chooses the demo path or the signed-in path. The demo path is taken ONLY when
 * demo agents are enabled AND the body is a demo body; otherwise the signed-in
 * handler runs, which answers 401 to an anonymous caller.
 */
export async function routePipelineRequest(req: Request, opts: {
  demoEnabled: boolean
  demo: (body: unknown) => Promise<Response>
  signedIn: (req: Request) => Promise<Response>
}): Promise<Response> {
  if (!opts.demoEnabled) return opts.signedIn(req)
  let body: unknown
  try { body = await req.clone().json() } catch { body = null }
  const isDemo = typeof body === 'object' && body !== null && (body as { demo?: unknown }).demo === true
  return isDemo ? opts.demo(body) : opts.signedIn(req)
}
