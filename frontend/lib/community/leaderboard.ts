// ============================================================================
// Request handling for the leaderboard and "how others did" (migration
// 20261204093000). Pure: the database call is injected, so it is unit-tested
// without Supabase. The routes in app/api are thin wrappers.
// Written by Claude (2026-12-04).
// ============================================================================

import { z } from 'zod'
import { SCENARIOS } from '@/lib/engine/scenarios'

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>

export interface LeaderboardRow {
  rank: number; displayName: string; isMe: boolean; sessions: number
  bestVsHoldPts: number; bestReturnPct: number; avgDiscipline: number | null
}
export interface Outcomes {
  n: number
  p10: number | null; p25: number | null; p50: number | null; p75: number | null; p90: number | null
  beatHoldPct: number | null; avgDiscipline: number | null
}

const scenarioId = z.string().refine(id => id in SCENARIOS, 'unknown scenario')
const num = (x: unknown) => (x === null || x === undefined ? null : Number(x))

export const leaderboardQuery = z.object({ scenario: scenarioId.nullish(), limit: z.coerce.number().int().min(1).max(200).default(50) })
export const outcomesQuery = z.object({ scenario: scenarioId })
export const optInBody = z.object({ show: z.boolean(), displayName: z.string().trim().max(40).optional().nullable() })

type Reply = { status: number; body: unknown }
const bad = (e: z.ZodError): Reply => ({ status: 400, body: { success: false, error: e.issues.map(i => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') } })
const fail = (msg: string): Reply => {
  console.error('[community]', msg)
  return { status: 502, body: { success: false, error: 'The leaderboard is unavailable right now.' } }
}

export async function getLeaderboard(rpc: Rpc, params: URLSearchParams): Promise<Reply> {
  const q = leaderboardQuery.safeParse({ scenario: params.get('scenario'), limit: params.get('limit') ?? undefined })
  if (!q.success) return bad(q.error)
  const { data, error } = await rpc('leaderboard', { p_scenario: q.data.scenario ?? null, p_limit: q.data.limit })
  if (error) return fail(error.message)
  const rows: LeaderboardRow[] = ((data ?? []) as Record<string, unknown>[]).map(r => ({
    rank: Number(r.rank), displayName: String(r.display_name), isMe: r.is_me === true, sessions: Number(r.sessions),
    bestVsHoldPts: Number(r.best_vs_hold_pts), bestReturnPct: Number(r.best_return_pct), avgDiscipline: num(r.avg_discipline),
  }))
  return { status: 200, body: { success: true, data: rows } }
}

export async function getOutcomes(rpc: Rpc, params: URLSearchParams): Promise<Reply> {
  const q = outcomesQuery.safeParse({ scenario: params.get('scenario') })
  if (!q.success) return bad(q.error)
  const { data, error } = await rpc('scenario_outcomes', { p_scenario: q.data.scenario })
  if (error) return fail(error.message)
  const r = ((data ?? []) as Record<string, unknown>[])[0] ?? { n: 0 }
  const out: Outcomes = {
    n: Number(r.n ?? 0), p10: num(r.p10), p25: num(r.p25), p50: num(r.p50), p75: num(r.p75), p90: num(r.p90),
    beatHoldPct: num(r.beat_hold_pct), avgDiscipline: num(r.avg_discipline),
  }
  return { status: 200, body: { success: true, data: out } }
}

export async function setOptIn(rpc: Rpc, raw: unknown): Promise<Reply> {
  const b = optInBody.safeParse(raw)
  if (!b.success) return bad(b.error)
  const { error } = await rpc('set_leaderboard_opt_in', { p_show: b.data.show, p_display_name: b.data.displayName ?? null })
  if (error) return fail(error.message)
  return { status: 200, body: { success: true, data: { show: b.data.show } } }
}

/** Where a return sits among everyone's, from the percentiles: "better than about X%". */
export function percentileBand(ret: number, o: Outcomes): string | null {
  if (o.p10 === null || o.p25 === null || o.p50 === null || o.p75 === null || o.p90 === null) return null
  if (ret >= o.p90) return 'top 10%'
  if (ret >= o.p75) return 'top 25%'
  if (ret >= o.p50) return 'above the median'
  if (ret >= o.p25) return 'below the median'
  if (ret >= o.p10) return 'bottom 25%'
  return 'bottom 10%'
}
