import { createClient } from '@/lib/supabase/server'
import { createGroqCaller, ModelCallError, type ModelCaller } from '@/lib/agents/model'
import { withRetry } from '@/lib/agents/retry'
import { consumeQuota, QUOTAS, type RpcClient } from '@/lib/db/quota'
import { PIPELINE_BUDGET } from '@/lib/agents/budgets'
import { runResearch } from '@/lib/agents/research/research'
import { runCoach } from '@/lib/agents/coach/coach'
import { createMemoryLimiter } from '@/lib/agents/memory-limiter'
import { clientKey, demoAgentsEnabled } from '@/lib/auth/demo-agents'
import { groqKeysFromEnv } from '@/lib/orus/groq-v1'
import { runLab } from '@/lib/agents/lab'

// POST /api/agent-lab: one decision, answered by a plain LLM call and by the agent
// pipeline, side by side (lib/agents/lab.ts). Signed-in users only, except local demo
// mode; each run uses one unit of the user's hourly pipeline allowance. Writes nothing.
// Written by Claude (2026-12-06).
export const maxDuration = 45

const demoLimiter = createMemoryLimiter({ max: QUOTAS.pipeline.max, windowMs: QUOTAS.pipeline.windowSeconds * 1000 })

function modelCaller(): ModelCaller {
  const keys = groqKeysFromEnv()
  return keys.length
    ? withRetry(createGroqCaller({ keys }))
    : async () => { throw new ModelCallError('http', 'No GROQ_API_KEY_* is configured on the server', 500) }
}

export async function POST(req: Request) {
  let body: unknown
  try { body = await req.json() } catch { return Response.json({ error: 'body must be JSON' }, { status: 400 }) }
  const model = modelCaller()
  const common = {
    model,
    research: (input: Parameters<typeof runResearch>[0], ctx: Parameters<typeof runResearch>[1]['ctx']) => runResearch(input, { model, ctx }),
    coach: (input: Parameters<typeof runCoach>[0]) => runCoach(input, { model }),
    budget: PIPELINE_BUDGET,
  }

  if (demoAgentsEnabled()) {
    const key = clientKey(req)
    return runLab(body, { ...common, beforeSpend: async () => (demoLimiter.take(key) ? null : Response.json({ error: 'rate_limited' }, { status: 429 })) })
  }

  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return Response.json({ error: 'not signed in' }, { status: 401 })
  return runLab(body, {
    ...common,
    beforeSpend: async () => {
      const q = await consumeQuota(supabase as unknown as RpcClient, 'pipeline')
      if (q === 'exceeded') return Response.json({ error: 'rate_limited' }, { status: 429 })
      return null
    },
  })
}
