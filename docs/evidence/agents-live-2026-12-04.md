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

## Debate fix, 2026-12-05 (branch `feat/complete-system`)

Reported from the real app: COV-20, INDIGO position at minute 62, "Challenge my position" → path `template` (bull and bear openings 400 `tool_use_failed`, both rebuttals and the judge `invalid_output`). Reproduced in-process with the same position before the fix (`template`/`degraded` with every opening failing). Root causes and fixes are in the commit and in the `debate.ts` header. Raw traces: `debate-fix-live-2026-12-05.json` (org id redacted).

| Run (after the fix) | Path | Time | Tokens (prompt + completion) | Notes |
|---|---|---|---|---|
| in-process 1 | degraded | 7.5 s | ~10.6k | bull writer: gpt-oss sent 6 evidence items against max 4, then computed a number; standard case used. Fixed (max 8, one more repair). Every other step ok |
| in-process 2 | **full** | 5.5 s | ~8.9k | all 7 calls ok |
| real route (`/api/debate`, demo mode, dev server) 1 | degraded | 6.0 s | 6.0k + 1.5k | bull tool turn: qwen malformed call (400 "Failed to call a function"); the bull still argued by AI from the starting facts. Fixed (one retry) |
| real route 2 | **full** | 7.2 s | 7.3k + 1.5k | verdict `bear_stronger` |

**Still weak (not fixed): meaning.** Grounding checks where a number came from, not what it is used for. Seen live: a Bull calling "0.9% below its 60-minute SMA" a bullish sign, and in route run 2 the two rebuttals opened with the same sentence. n = 4 runs; a human-rated sample would be needed to say more about quality.

## Rebuttal side guard, 2026-12-05

Reported from the real app (debate 8f6de16b, COV-20 INDIGO minute 72): the round-2 Bear rebuttal restated the Bull's argument and argued bullish, and both rebuttals carried the same concession. Fix: each rebuttal prompt names the speaker, its goal and the opponent, and quotes the opponent's latest point to rebut. A deterministic guard rejects (one repair, else the rebuttal is skipped) a `stance` that differs from the speaker, a rebuttal whose word 3-grams are ≥ 50% the opponent's, or a concession already made. Regression tests: `lib/agents/debate/debate.test.ts` ("rebuttal guard").

One live run after the fix (in-process, same INDIGO minute-62 setup; `debate-guard-live-2026-12-05.json`): path **degraded**, 6.2 s. Both rebuttals argued their own side in different words, with different concessions. The Bear's rebuttal cost 3.45k tokens against about 1.2–1.5k for the others, which suggests a repair; the summary file does not record which check fired. The fallback was elsewhere: qwen called a non-existent tool ("get_indifiers") on the Bull's tool turn, so the Bull argued (by AI) from the starting facts. The judge said "balanced".
Still open (meaning, not provenance): the Bear opening wrote "1137.64 is below the 20-minute SMA of 1137.08", which is false. Grounding passes it because both numbers are real.
