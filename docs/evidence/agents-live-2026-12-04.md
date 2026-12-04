# ADR-017 live smoke runs, 2026-12-04

Groq free tier, one key, run from the laptop by Claude. Observations, not a benchmark (n = 1 per check).

## Route smoke against `next dev --webpack` in local demo mode (`agents-live-2026-12-04.json`)
Test: `frontend/lib/agents/adr017.live.test.ts`.

| Check | Result |
|---|---|
| `/api/portfolio-feedback` with no `runResult` | **400** "Invalid request to portfolio-feedback: runResult: Invalid input: expected object, received undefined" (was a 500) |
| `/api/pipeline` demo body, real revenge trade (COV-20) | 200, path **monitor_only** (Research failed: qwen rate limit after earlier runs), Coach feedback produced, `audited: false`, 5.7 s incl. first compile |
| `/api/orus` "What is VWAP…" | 200, routed to **tutor**, 1.2 s |
| `/api/orus` "How did I do in my last session?" + session facts | 200, routed to **debrief**, grounded answer (only the given numbers), 0.4 s |
| `/api/debate` demo, 2 rounds | 200, path **template**: both openings hit qwen's 429 (input-tokens/minute), rebuttals and judge `invalid_output`. Fallback ladder held. |

## Debate in-process, 4 runs while tuning (`frontend/lib/agents/debate/debate.live.test.ts`)

| Run | Change before the run | Bull opening | Bear opening | Rebuttals | Judge | Path |
|---|---|---|---|---|---|---|
| 1 | both openings on qwen | error: qwen called a non-existent tool twice | 429 qwen ITPM 7,000 | 1 invalid (grounding caught "80, 660.12", see note), 1 ok | ok | degraded |
| 2 | Bear on gpt-oss-120b | ok (4.0k tokens) | error: called a tool on the forced-submit step | 1 invalid (strict JSON), 1 ok | invalid (strict JSON) | degraded |
| 3 | openings 4 steps; more max_tokens | ok | 429 gpt-oss-120b TPM (runs back to back) | both invalid (strict JSON) | ok, grounded | degraded |
| 4 | looser length caps on rebuttal/judge schemas | ok (6.5k tokens) | budget_exceeded (6.3k > 5k, never submitted) | both ok | ok | degraded (`debate-live-2026-12-04.json`) |

**Not achieved: a `full` debate on the free tier.** Run 4 shows every stage except the Bear opening working live. The Bear opening is the open problem (model choice / token budget).

Note on "80, 660.12": the account cash 80,660.12 written with a thousands separator is split by the grounding matcher into two numbers. A false positive of the existing matcher (`research/grounding.ts`), which also applies to Research and Coach; not fixed here.
