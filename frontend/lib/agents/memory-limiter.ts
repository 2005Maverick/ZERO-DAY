// ============================================================================
// In-memory sliding-window rate limiter (ADR-017), for demo mode ONLY, where
// there is no signed-in user and so no database quota (ADR-012). It is per
// server instance: fine for `next dev` on one machine, useless across serverless
// instances, which is one more reason demo agents are disabled in production.
// Written by Claude (2026-12-04).
// ============================================================================

export interface MemoryLimiter {
  /** Records one use for `key`; false = over the limit (the use is not recorded). */
  take(key: string): boolean
  /** Uses left in the current window. */
  remaining(key: string): number
}

export function createMemoryLimiter(opts: { max: number; windowMs: number; now?: () => number; maxKeys?: number }): MemoryLimiter {
  const now = opts.now ?? Date.now
  const maxKeys = opts.maxKeys ?? 5_000
  const hits = new Map<string, number[]>()

  const recent = (key: string): number[] => {
    const cutoff = now() - opts.windowMs
    const kept = (hits.get(key) ?? []).filter(t => t > cutoff)
    if (kept.length) hits.set(key, kept)
    else hits.delete(key)
    return kept
  }

  return {
    take(key) {
      const list = recent(key)
      if (list.length >= opts.max) return false
      if (!hits.has(key) && hits.size >= maxKeys) {
        // Bounded memory: drop the oldest key rather than grow without limit.
        const oldest = hits.keys().next().value
        if (oldest !== undefined) hits.delete(oldest)
      }
      hits.set(key, [...list, now()])
      return true
    },
    remaining(key) {
      return Math.max(0, opts.max - recent(key).length)
    },
  }
}
