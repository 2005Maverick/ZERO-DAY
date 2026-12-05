import type { RoutedSpecialist } from './router'

// ============================================================================
// Per-conversation memory for the ORUS supervisor (ADR-017). Kept in server
// memory, keyed by (user, conversation), so one user can never read another's
// conversation. Bounded: at most `maxTurns` turns per conversation, `maxConversations`
// conversations, idle ones expire after `ttlMs`.
// Honest limit: serverless instances don't share memory. The browser therefore
// also sends its last few turns; when this instance has nothing for the
// conversation (cold start, another instance), those seed it. The help chat keeps
// its history in the browser anyway (ADR-005 addendum: privacy).
// Written by Claude (2026-12-04).
// ============================================================================

export interface MemoryTurn {
  role: 'user' | 'assistant'
  content: string
  /** assistant turns: who answered */
  specialist?: RoutedSpecialist
}

export interface ConversationMemory {
  get(userId: string, conversationId: string): MemoryTurn[]
  append(userId: string, conversationId: string, turns: MemoryTurn[]): void
  /** conversations currently held (for tests and diagnostics) */
  size(): number
}

export function createConversationMemory(opts: { maxTurns?: number; maxConversations?: number; ttlMs?: number; now?: () => number } = {}): ConversationMemory {
  const maxTurns = opts.maxTurns ?? 16
  const maxConversations = opts.maxConversations ?? 500
  const ttlMs = opts.ttlMs ?? 2 * 60 * 60 * 1000
  const now = opts.now ?? Date.now
  const store = new Map<string, { turns: MemoryTurn[]; touched: number }>()
  const key = (u: string, c: string) => `${u}\u0000${c}`

  const evictExpired = () => {
    const cutoff = now() - ttlMs
    for (const [k, v] of store) if (v.touched < cutoff) store.delete(k)
  }

  return {
    get(userId, conversationId) {
      evictExpired()
      return [...(store.get(key(userId, conversationId))?.turns ?? [])]
    },
    append(userId, conversationId, turns) {
      evictExpired()
      const k = key(userId, conversationId)
      const prev = store.get(k)?.turns ?? []
      store.delete(k)   // re-insert so Map order = least recently used first
      if (store.size >= maxConversations) {
        const oldest = store.keys().next().value
        if (oldest !== undefined) store.delete(oldest)
      }
      store.set(k, { turns: [...prev, ...turns].slice(-maxTurns), touched: now() })
    },
    size: () => store.size,
  }
}
