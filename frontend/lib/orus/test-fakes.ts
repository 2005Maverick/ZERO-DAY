// Test helpers for lib/orus (imported only by *.test.ts files). Written by Claude (2026-12-04).
import type { OrusModelDeps } from './groq-v1'

/** A fake Groq: answers each call with the next scripted reply (text, an HTTP status, or an SSE stream). */
export function fakeGroq(replies: (string | number | { stream: string[] })[]): OrusModelDeps & { bodies: Record<string, unknown>[] } {
  const bodies: Record<string, unknown>[] = []
  const queue = [...replies]
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string))
    const next = queue.shift()
    if (next === undefined) throw new Error('fakeGroq: no reply scripted')
    if (typeof next === 'number') return new Response('{"error":{"message":"scripted"}}', { status: next })
    if (typeof next === 'object') {
      const sse = next.stream.map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n`).join('') + 'data: [DONE]\n'
      return new Response(sse, { status: 200 })
    }
    return Response.json({ choices: [{ message: { content: next } }] })
  }) as unknown as typeof fetch
  return { keys: ['k1'], fetch: fetchImpl, bodies }
}
