import 'server-only'

// ============================================================================
// One Groq transport for the ORUS specialists (ADR-017). The seven V1 routes each
// carried their own copy of "rotate keys on 429, retry on error"; this is that
// loop once, with the fetch injectable so specialists are tested with a fake.
// Failures are thrown as OrusModelError with a reason; callers decide the fallback
// and LOG it (the V1 routes swallowed some silently).
// Written by Claude (2026-12-04).
// ============================================================================

export interface OrusModelDeps {
  keys: string[]
  fetch: typeof fetch
}

export class OrusModelError extends Error {
  constructor(message: string, public status?: number) {
    super(message)
    this.name = 'OrusModelError'
  }
}

/** All GROQ_API_KEY_<n> variables, in order. */
export function groqKeysFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  return Object.keys(env).filter(k => /^GROQ_API_KEY_\d+$/.test(k)).sort().map(k => env[k]!).filter(Boolean)
}

export function defaultModelDeps(): OrusModelDeps {
  return { keys: groqKeysFromEnv(), fetch: (...args) => fetch(...args) }
}

let keyIndex = 0
const URL = 'https://api.groq.com/openai/v1/chat/completions'

/** POSTs `body` (an OpenAI-format request) with key rotation. Returns the first OK response. */
async function post(deps: OrusModelDeps, body: Record<string, unknown>): Promise<Response> {
  if (deps.keys.length === 0) throw new OrusModelError('No GROQ_API_KEY_* is configured on the server', 500)
  let last = 'unknown error'
  for (let attempt = 0; attempt < deps.keys.length; attempt++) {
    const key = deps.keys[keyIndex % deps.keys.length]
    let res: Response
    try {
      res = await deps.fetch(URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch (err) {
      last = `network: ${err instanceof Error ? err.message : String(err)}`
      keyIndex++
      continue
    }
    if (res.ok) return res
    last = res.status === 429 ? 'rate limited (429)' : `HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`
    keyIndex++
  }
  throw new OrusModelError(`All ${deps.keys.length} Groq key(s) failed: ${last}`, 502)
}

/** One non-streaming completion; returns the trimmed message text. */
export async function completeText(deps: OrusModelDeps, body: Record<string, unknown>): Promise<string> {
  const res = await post(deps, { ...body, stream: false })
  const data = await res.json().catch(() => null) as { choices?: { message?: { content?: string | null } }[] } | null
  const text = data?.choices?.[0]?.message?.content
  if (typeof text !== 'string') throw new OrusModelError('Groq returned no message content', 502)
  return text.trim()
}

/** A streaming completion as a plain-text stream (the SSE envelope removed), as the V1 clients expect. */
export async function streamText(deps: OrusModelDeps, body: Record<string, unknown>): Promise<ReadableStream<Uint8Array>> {
  const res = await post(deps, { ...body, stream: true })
  const reader = res.body?.getReader()
  if (!reader) throw new OrusModelError('Groq returned no stream', 502)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffered = ''
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read()
      if (done) { controller.close(); return }
      buffered += decoder.decode(value, { stream: true })
      const lines = buffered.split('\n')
      buffered = lines.pop() ?? ''   // keep a partial line for the next chunk
      for (const line of lines) {
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
        try {
          const delta = (JSON.parse(line.slice(6)) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content
          if (delta) controller.enqueue(encoder.encode(delta))
        } catch (err) {
          console.warn('[orus] skipped an unparseable stream line:', err instanceof Error ? err.message : err)
        }
      }
    },
    cancel() { void reader.cancel() },
  })
}

/** Strips ``` fences, then parses; falls back to the first {...} block. null if nothing parses. */
export function parseJsonLoose(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim()
  for (const candidate of [cleaned, cleaned.match(/\{[\s\S]*\}/)?.[0]]) {
    if (!candidate) continue
    try {
      const v = JSON.parse(candidate)
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
    } catch { /* try the next candidate */ }
  }
  return null
}
