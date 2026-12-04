import { describe, it, expect, beforeAll } from 'vitest'
import { createTestDb, USER_A as A, USER_B as B } from '@/test/pglite'

// Migration 20261204100000_study_consent.sql
let t: Awaited<ReturnType<typeof createTestDb>>
beforeAll(async () => {
  t = await createTestDb()
  for (const u of [A, A, B]) {
    await t.rows(`insert into public.sessions (user_id, scenario_id, engine_version) values ($1, 'COV-20', 'v2.4')`, [u])
  }
  const [{ id }] = await t.rows(`select id from public.sessions where user_id = $1 limit 1`, [A]) as { id: string }[]
  await t.rows(`insert into public.session_actions (session_id, seq, sim_minute, action) values ($1, 0, 0, '{"type":"START"}')`, [id])
})

describe('study consent', () => {
  it('records consent with its version, only for the caller', async () => {
    await t.as(A, () => t.rows(`select public.give_study_consent('v1')`))
    const [p] = await t.as(A, () => t.rows('select consent_at, consent_version from public.profiles')) as { consent_at: Date | null; consent_version: string }[]
    expect(p.consent_version).toBe('v1')
    expect(p.consent_at).not.toBeNull()
    expect(await t.as(B, () => t.rows('select * from public.profiles'))).toEqual([])
    await expect(t.as(A, () => t.rows(`select public.give_study_consent('')`))).rejects.toThrow(/version required/)
    await expect(t.as('anon', () => t.rows(`select public.give_study_consent('v1')`))).rejects.toThrow(/permission denied/)
  })

  it('withdrawing without deletion keeps data; with deletion removes only my sessions and their log', async () => {
    expect(await t.as(A, () => t.rows('select public.withdraw_from_study(false) as n'))).toEqual([{ n: 0 }])
    const [p] = await t.as(A, () => t.rows('select consent_at from public.profiles')) as { consent_at: unknown }[]
    expect(p.consent_at).toBeNull()
    expect(await t.as(A, () => t.rows('select public.withdraw_from_study(true) as n'))).toEqual([{ n: 2 }])
    expect(await t.rows(`select count(*)::int as n from public.sessions where user_id = $1`, [A])).toEqual([{ n: 0 }])
    expect(await t.rows(`select count(*)::int as n from public.session_actions`)).toEqual([{ n: 0 }])
    expect(await t.rows(`select count(*)::int as n from public.sessions where user_id = $1`, [B])).toEqual([{ n: 1 }])
  })
})
