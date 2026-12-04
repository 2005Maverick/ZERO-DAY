import { z } from 'zod'
import type { Action } from '@/lib/engine/live-reducer'
import type { ScenarioDataset } from '@/lib/agents/types'
import type { JournalEntry } from '@/lib/session/journal'
import { scorecard } from '@/lib/scoring/scorecard'
import { loadProgress } from '@/lib/progress/store'

// ============================================================================
// The player model's memory on this device (ADR-017): one record per finished
// session, computed from the session's JOURNAL by replay (the same scorecard the
// server stores in sessions.result, 5.3), so the flags are Monitor's own counts,
// not the V1 trace heuristics. The Director, the Curriculum agent and the
// supervisor's debrief specialist read it. Local only (no account needed); a
// signed-in user's server scorecards are the authoritative copy.
// Written by Claude (2026-12-04).
// ============================================================================

export const SessionRecord = z.object({
  /** stable id for de-duplication: scenario + the journal length + last minute */
  key: z.string().max(120),
  scenarioId: z.string().max(64),
  endedAt: z.string().max(40),
  returnPct: z.number().finite(),
  /** Monitor event counts by kind (panic_sell, revenge_trade, …) */
  flags: z.record(z.string().max(40), z.number().int().min(0)),
  acceptedOrders: z.number().int().min(0),
  /** the Director's target for this session, if it ran */
  directorTarget: z.string().max(40).nullable().optional(),
})
export type SessionRecord = z.infer<typeof SessionRecord>

export const HISTORY_KEY = 'zdm-session-history'
const MAX_RECORDS = 100

type Store = Pick<Storage, 'getItem' | 'setItem'>
const browserStore = (): Store | null => (typeof window === 'undefined' ? null : window.localStorage)

/**
 * Oldest first: this store's records plus every scored session in the progress
 * record (lib/progress), which the dashboard, profile and /progress use. Without the
 * merge, the Director and Curriculum missed sessions recorded before they existed
 * (they said "No finished sessions yet" while the dashboard listed them).
 */
export function readHistory(store: Store | null = browserStore()): SessionRecord[] {
  const own = readOwnHistory(store)
  if (!store) return own
  const progress = loadProgress(store as Storage).sessions
  const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) < 3 * 60_000
  const extra: SessionRecord[] = progress
    .filter(p => !own.some(r => r.scenarioId === p.result.scenarioId && near(r.endedAt, p.ended_at)))
    .map(p => ({
      key: `progress:${p.id}`.slice(0, 120), scenarioId: p.result.scenarioId, endedAt: p.ended_at,
      returnPct: p.result.financial.returnPct, flags: { ...(p.result.behaviour.events as Record<string, number>) },
      acceptedOrders: p.result.behaviour.acceptedOrders, directorTarget: null,
    }))
  return [...own, ...extra].sort((a, b) => a.endedAt.localeCompare(b.endedAt))
}

/** Only this store's own records. Invalid stored data is reported and ignored, never thrown. */
function readOwnHistory(store: Store | null): SessionRecord[] {
  if (!store) return []
  const raw = store.getItem(HISTORY_KEY)
  if (!raw) return []
  try {
    const parsed = z.array(SessionRecord).safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data
    console.warn('[history] stored session history is invalid; ignoring it')
  } catch {
    console.warn('[history] stored session history is not JSON; ignoring it')
  }
  return []
}

/** Appends unless a record with the same key exists. Returns the new history. */
export function appendHistory(record: SessionRecord, store: Store | null = browserStore()): SessionRecord[] {
  const current = readOwnHistory(store)
  if (current.some(r => r.key === record.key)) return current
  const next = [...current, record].slice(-MAX_RECORDS)
  try {
    store?.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch (err) {
    console.warn('[history] could not save session history:', err instanceof Error ? err.message : err)
  }
  return next
}

/** A finished session's record, by replay of its journal. null for a session with no actions. */
export function recordFromJournal(
  entries: readonly JournalEntry<Action>[], dataset: ScenarioDataset, endedAt: Date, directorTarget: string | null = null,
): SessionRecord | null {
  if (entries.length === 0) return null
  const card = scorecard(entries, dataset)
  return {
    key: `${dataset.scenarioId}:${entries.length}:${entries.at(-1)!.simMinute}:${endedAt.toISOString().slice(0, 16)}`,
    scenarioId: dataset.scenarioId,
    endedAt: endedAt.toISOString(),
    returnPct: card.financial.returnPct,
    flags: { ...card.behaviour.events },
    acceptedOrders: card.behaviour.acceptedOrders,
    directorTarget,
  }
}
