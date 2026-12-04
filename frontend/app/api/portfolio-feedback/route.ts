import { requireUser } from '@/lib/auth/require-user'
import { defaultModelDeps } from '@/lib/orus/groq-v1'
import { handleOrusTask } from '@/lib/orus/tasks'

// V1 ORUS route, now a thin wrapper (ADR-017): the logic lives in lib/orus/ and is
// shared with the supervisor (/api/orus). The body is Zod-validated: a bad one gets 400.
// Response format unchanged for the existing clients.
export const maxDuration = 30

export async function POST(req: Request) {
  // P8 + 8.4: signed-in users only (demo mode excepted), within the hourly limit.
  return handleOrusTask('portfolio-feedback', req, { auth: () => requireUser('v1-ai'), model: defaultModelDeps() })
}
