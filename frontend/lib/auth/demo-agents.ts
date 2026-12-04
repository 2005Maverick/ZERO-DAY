// ============================================================================
// Demo-mode access to the AGENTS (ADR-017). Stricter than DEMO_MODE (ADR-004):
// demo mode alone only switches the login fallback; letting an anonymous caller
// spend model tokens additionally requires a NON-production build and a
// non-production Vercel environment. `next build`/`next start` and Vercel
// production therefore can never run the agents for an anonymous caller, even if
// NEXT_PUBLIC_DEMO_MODE=true is set by mistake. demo-agents.test.ts proves it.
// Written by Claude (2026-12-04).
// ============================================================================

export interface DemoEnv {
  NEXT_PUBLIC_DEMO_MODE?: string
  NODE_ENV?: string
  VERCEL_ENV?: string
}

/** The identity used for anonymous demo calls. Never written to the database. */
export const DEMO_AGENT_USER = 'demo-local'

/** True only for: demo flag on AND not a production build AND not Vercel production. */
export function demoAgentsEnabled(env: DemoEnv = readEnv()): boolean {
  return env.NEXT_PUBLIC_DEMO_MODE === 'true'
    && env.NODE_ENV !== 'production'
    && env.VERCEL_ENV !== 'production'
}

// Read each variable explicitly: Next inlines `process.env.NODE_ENV` at build time,
// so in a production bundle this check is the constant 'production'.
function readEnv(): DemoEnv {
  return {
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  }
}

/** Best-effort client address for the in-memory demo limiter (local dev: usually absent → 'local'). */
export function clientKey(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return fwd || req.headers.get('x-real-ip')?.trim() || 'local'
}
