import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/db/admin'
import { createGroqCaller, ModelCallError, type ModelCaller } from '@/lib/agents/model'
import { withRetry } from '@/lib/agents/retry'
import { consumeQuota, QUOTAS, type RpcClient } from '@/lib/db/quota'
import { createMemoryLimiter } from '@/lib/agents/memory-limiter'
import { routePipelineRequest as routeDemoOrSignedIn } from '@/lib/agents/pipeline-demo'
import { clientKey, demoAgentsEnabled } from '@/lib/auth/demo-agents'
import { runDebate } from '@/lib/agents/debate/debate'
import { handleDebateRequest, handleDemoDebateRequest, recordDebate, type InsertClient, type RunDebateFn } from '@/lib/agents/debate/debate-request'
import { groqKeysFromEnv } from '@/lib/orus/groq-v1'
import type { JournalEntry } from '@/lib/session/journal'
import type { Action } from '@/lib/engine/live-reducer'

// "Challenge my position" (ADR-017): Bull vs Bear over 2-3 rounds, then a Judge.
// See lib/agents/debate/. API routes answer 401 themselves (not covered by proxy.ts).
export const maxDuration = 60

const demoLimiter = createMemoryLimiter({ max: QUOTAS.debate.max, windowMs: QUOTAS.debate.windowSeconds * 1000 })

function runner(): RunDebateFn {
  const keys = groqKeysFromEnv()
  const model: ModelCaller = keys.length
    ? withRetry(createGroqCaller({ keys }))
    : async () => { throw new ModelCallError('http', 'No GROQ_API_KEY_* is configured on the server', 500) }
  return (input, ctx) => runDebate(input, { model, ctx, deadlineMs: 55_000 })
}

export async function POST(req: Request) {
  return routeDemoOrSignedIn(req, {
    demoEnabled: demoAgentsEnabled(),
    demo: body => handleDemoDebateRequest(body, { run: runner(), limiter: demoLimiter, clientKey: clientKey(req) }),
    signedIn: signedInDebate,
  })
}

async function signedInDebate(req: Request) {
  const supabase = await createClient()
  return handleDebateRequest(req, {
    async userId() {
      const { data } = await supabase.auth.getUser()
      return data.user?.id ?? null
    },
    async loadSession(sessionId) {
      const { data } = await supabase.from('sessions').select('scenario_id').eq('id', sessionId).maybeSingle()
      return data ? { scenarioId: (data as { scenario_id: string }).scenario_id } : null
    },
    async loadActions(sessionId, uptoSeq) {
      const { data, error } = await supabase.from('session_actions')
        .select('seq, sim_minute, action').eq('session_id', sessionId).lte('seq', uptoSeq).order('seq')
      if (error) return { error: error.message }
      return (data as { seq: number; sim_minute: number; action: Action }[])
        .map((r): JournalEntry<Action> => ({ seq: r.seq, simMinute: r.sim_minute, action: r.action }))
    },
    quota: () => consumeQuota(supabase as unknown as RpcClient, 'debate'),
    run: runner(),
    record: async input => {
      try {
        return await recordDebate(createAdminClient() as unknown as InsertClient, input)
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : String(err) }
      }
    },
  })
}
