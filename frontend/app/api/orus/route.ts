import { requireUser } from '@/lib/auth/require-user'
import { defaultModelDeps } from '@/lib/orus/groq-v1'
import { createConversationMemory } from '@/lib/orus/memory'
import { handleSupervisor } from '@/lib/orus/supervisor'

// The ORUS supervisor (ADR-017): routes a message to a specialist and keeps
// per-conversation memory; also runs any V1 task body. See lib/orus/supervisor.ts.
export const maxDuration = 30

// Per server instance (see memory.ts for why the browser also sends recent turns).
const memory = createConversationMemory()

export async function POST(req: Request) {
  return handleSupervisor(req, { auth: () => requireUser('v1-ai'), model: defaultModelDeps(), memory })
}
