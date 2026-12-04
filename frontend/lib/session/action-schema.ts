import { z } from 'zod'
import type { Action } from '@/lib/engine/live-reducer'
import type { JournalEntry } from './journal'

// ============================================================================
// Zod schema for a journal sent by the browser (ADR-017: demo-mode pipeline and
// debate). The signed-in path reads the journal from the database, where RLS and
// triggers already constrain it; a journal in a request body is untrusted input,
// and a malformed action could make the reducer throw. So every action is
// validated against the engine's Action union before replay.
// Written by Claude (2026-12-04).
// ============================================================================

const Sym = z.string().min(1).max(20)
const Price = z.number().finite().positive().max(1e9)

const OrderInput = z.object({
  symbol: Sym,
  side: z.enum(['BUY', 'SELL']),
  type: z.enum(['MARKET', 'LIMIT', 'SL', 'SL-M']),
  validity: z.enum(['DAY', 'IOC']),
  quantity: z.number().finite().max(1e9),
  price: Price.optional(),
  triggerPrice: Price.optional(),
  reason: z.string().max(500).optional(),
  origin: z.enum(['user', 'stop']).optional(),
})

export const ActionSchema: z.ZodType<Action> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('START') }),
  z.object({ type: z.literal('PAUSE') }),
  z.object({ type: z.literal('RESUME') }),
  z.object({ type: z.literal('END') }),
  z.object({ type: z.literal('SKIP_HALT') }),
  z.object({ type: z.literal('SET_SPEED'), speed: z.union([z.literal(1), z.literal(5), z.literal(10)]) }),
  z.object({ type: z.literal('SET_ACTIVE'), symbol: Sym }),
  z.object({ type: z.literal('PLACE_ORDER'), order: OrderInput }),
  z.object({ type: z.literal('CANCEL_ORDER'), id: z.string().min(1).max(20) }),
  z.object({ type: z.literal('SET_STOP'), symbol: Sym, stopPrice: Price.nullable() }),
  z.object({ type: z.literal('MARK_COACH_SHOWN'), coach: z.enum(['orderType', 'stopLoss', 'sizing']) }),
  z.object({ type: z.literal('DIRECTOR_PLAN'), planId: z.string().min(1).max(64), target: z.string().max(40).nullable() }),
]) as unknown as z.ZodType<Action>

/** A whole session's journal: contiguous seq from 0, minutes never going back, bounded size. */
export const JournalSchema = z.array(z.object({
  seq: z.number().int().min(0),
  simMinute: z.number().int().min(0).max(1000),
  action: ActionSchema,
})).max(3000).superRefine((entries, ctx) => {
  entries.forEach((e, i) => {
    if (e.seq !== i) ctx.addIssue({ code: 'custom', message: `entry ${i} has seq ${e.seq}; seq must be 0, 1, 2, …`, path: [i, 'seq'] })
    if (i > 0 && e.simMinute < entries[i - 1].simMinute) ctx.addIssue({ code: 'custom', message: `entry ${i} goes back in time`, path: [i, 'simMinute'] })
  })
}) as unknown as z.ZodType<JournalEntry<Action>[]>

/** Symbols referenced by the journal that the scenario does not trade (the reducer would price them at 0). */
export function unknownSymbols(entries: readonly JournalEntry<Action>[], known: readonly string[]): string[] {
  const out = new Set<string>()
  for (const { action: a } of entries) {
    const s = a.type === 'PLACE_ORDER' ? a.order.symbol : a.type === 'SET_STOP' || a.type === 'SET_ACTIVE' ? a.symbol : null
    if (s !== null && !known.includes(s)) out.add(s)
  }
  return [...out]
}
