import { describe, it, expect, vi } from 'vitest'

// The supabase server client needs Next's request scope; stub it as "nobody signed in".
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))

import { requireUser } from './require-user'

describe('requireUser demo bypass', () => {
  it('lets the demo identity through only outside production', async () => {
    expect(await requireUser(undefined, { NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'development' })).toBe('demo')
  })
  it('refuses anonymous callers in a production build or Vercel production, even with the demo flag', async () => {
    for (const env of [{ NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'production' }, { NEXT_PUBLIC_DEMO_MODE: 'true', NODE_ENV: 'development', VERCEL_ENV: 'production' }, { NODE_ENV: 'development' }]) {
      const r = await requireUser(undefined, env)
      expect(r).toBeInstanceOf(Response)
      expect((r as Response).status).toBe(401)
    }
  })
})
