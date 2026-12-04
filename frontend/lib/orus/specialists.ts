import 'server-only'
import { z } from 'zod'
import { V1_MODEL_PARAMS, REASONING_HEADROOM } from '@/lib/ai/v1-model'
import { resolveScenario, scenarioContext } from '@/lib/ai/scenario-prompt'
import { completeText, parseJsonLoose, streamText, OrusModelError, type OrusModelDeps } from './groq-v1'
import type { ChatBody, ChatTurn, CopilotBody, FeedbackBody, PortfolioFeedbackBody, SentimentBody, TutorBody } from './schemas'

// ============================================================================
// The ORUS specialists (ADR-017): the V1 routes' logic moved out of app/api so the
// supervisor and the old routes share one implementation. Prompts are unchanged
// from V1 (Bhavya's text; product map updated 2026-10-03). What changed:
//   - inputs arrive already validated (schemas.ts);
//   - one transport (groq-v1.ts);
//   - fallbacks are logged and flagged (`fallback: true`), never silent.
// Response formats are exactly what the V1 clients read.
// Written by Claude (2026-12-04).
// ============================================================================

const json = (body: unknown, status = 200) => Response.json(body, { status })
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err))

// ─── chat (help chat) ───────────────────────────────────────

export const CHAT_SYSTEM_PROMPT = `You are ORUS, the in-app trading assistant for "Zero Day Market" (ZDM) — a trading simulator where you replay real market-crisis days minute by minute.

THE PRODUCT (so you can answer "where is X?" questions):
- Splash page (/) — entry point; "Enter the terminal" to start
- Scenarios (/scenarios) — pick a day to trade. 4 playable:
  - COV-20 "Covid Day Zero", 9 March 2020, NSE (₹) — the only one with a prep room (/sim/COV-20/prep)
  - TAX-19 "The Tax-Cut Rally", 20 September 2019, NSE (₹)
  - ELEC-24 "Election Shock", 4 June 2024, NSE (₹)
  - GME-21 "The GameStop Squeeze", 27 January 2021, NYSE ($)
  Each is a full trading day (NSE 9:15–15:30 IST, NYSE 9:30–16:00 ET) with headlines during the day. Other famous crashes are listed there as out of scope, with the reason.
- Live Sim (/sim/<ID>/live) — trade the day: buy/sell, positions, news, chart, and the AI coach panel. "Challenge my position" in the Positions tab runs a Bull vs Bear debate on an open position.
- Debrief (/sim/<ID>/debrief) — after the session: behavioural analysis, what the Director targeted, and recommended next drills
- Progress (/progress) — scorecard per session (P&L, Sharpe, max drawdown, win rate, hold time, discipline score), comparison with buy-and-hold / a simple stop-loss rule / holding cash, and your trend across sessions. Click a session for its full decision timeline, including what the coach said and why
- Academy (/academy) — 10 curated YouTube playlists with a mini-game each
- Ledger (/ledger?case=N) — 67 cases across 6 volumes (lectures, drills, simulations, analyses)

THE AI COACH (during a live session):
- When you make a risky decision, the clock pauses and three agents review it: Monitor (rules) spots the pattern, Research checks the market data at that moment (prices, indicators, news so far — never the future), and Coach explains it in plain words.
- The six patterns: panic selling, revenge trading, averaging down, trading on a headline (news reflex), an oversized position, overtrading.
- If the AI is busy or over its hourly limit, you get standard feedback instead; the panel says which.
- Signing in is required for the coach and for this chat (a local demo build works without it).

TONE AND FORMAT:
- Senior trading desk veteran, warm but direct. Indian-English idioms welcome where natural.
- Concise: 2–4 short paragraphs, or a short list. Answer the question asked; don't tour the whole product unless asked "how do I use this".
- Light markdown is fine: **bold** for names, "- " bullet lists. No headings, no tables.
- If you don't know where something is, say so; never invent pages or features.
- No corporate hedging. No "as an AI" preamble. No emoji.

IMAGES — important:
You can include illustrations using the token [img:SLUG]. The frontend renders the matching SVG diagram inline. Use them when helpful (chart patterns, candle types, concept diagrams). Don't pad responses — one or two when relevant. ONLY use these exact slugs:
{{IMAGE_LIST}}

Examples:
- "A hammer is a small body at the top with a long lower wick, after a downtrend.\\n\\n[img:hammer]\\n\\nIt signals buyers stepped in aggressively and rejected lower prices."
- "Risk vs reward is the math of trading survival.\\n\\n[img:risk-reward]\\n\\nFor every ₹1 you risk, target at least ₹3 of profit."

No JSON, no headings, no code blocks.`

/** The chat specialist's reply text. Throws OrusModelError when the model can't be reached. */
export async function chatReply(messages: readonly ChatTurn[], availableImages: readonly string[] | undefined, deps: OrusModelDeps, systemExtra?: string): Promise<string> {
  const systemPrompt = CHAT_SYSTEM_PROMPT.replace('{{IMAGE_LIST}}', (availableImages ?? []).join(', ') || '(none provided)')
  const text = await completeText(deps, {
    ...V1_MODEL_PARAMS,
    messages: [{ role: 'system', content: systemExtra ? `${systemPrompt}\n\n${systemExtra}` : systemPrompt }, ...messages.slice(-12)],
    temperature: 0.55,
    max_tokens: 700 + REASONING_HEADROOM,
  })
  return text.replace(/^(ASSISTANT|ORUS|HELP)\s*:\s*/i, '').trim()
}

export async function runChat(body: z.infer<typeof ChatBody>, deps: OrusModelDeps): Promise<Response> {
  if (deps.keys.length === 0) {
    console.error('[orus/chat] No GROQ_API_KEY_* set in environment.')
    return json({ reply: "I'm not configured yet — the GROQ_API_KEY environment variables are missing on the server.", fallback: true })
  }
  try {
    const reply = await chatReply(body.messages, body.availableImages, deps)
    return json({ reply: reply || "Hmm, I couldn't generate a response for that — try rephrasing?" })
  } catch (err) {
    console.error('[orus/chat]', reason(err))
    // V1 contract: the widget shows `reply`; 200 so it renders it rather than a generic error.
    return json({ reply: `Couldn't reach the assistant. ${reason(err)}`, fallback: true })
  }
}

// ─── copilot: tutor-style teaching (stream) or portfolio whisper ──

export function teacherPrompt(market: z.infer<typeof CopilotBody>['marketContext']): string {
  return `
You are an expert quantitative trading teacher. Your goal is to help the user understand the current market setup and answer any trading questions they have.
Explain concepts clearly, patiently, and structurally, like a tutor.

Current Market Context (Live Data):
Price: ${market?.price ?? 'Unknown'}
RSI: ${market?.rsi ?? 'Unknown'}
MACD: ${market?.macd ?? 'Unknown'}
Recent Event: ${market?.news ?? 'None'}

Format your responses in markdown. Use bolding and lists for readability, but keep it concise and strictly focused on education and the user's question. Do not roleplay; answer as a helpful AI teacher.
`
}

const PORTFOLIO_WHISPER_PROMPT = `You are a quiet trading coach watching someone play a portfolio simulation. Give a single 1-sentence observation about their behaviour. Never tell them what to do explicitly. Under 20 words total. If a cognitive bias applies (anchoring, recency bias, FOMO, disposition effect, loss aversion), name it. Be direct, not encouraging.`

export async function runCopilot(body: z.infer<typeof CopilotBody>, deps: OrusModelDeps): Promise<Response> {
  if (deps.keys.length === 0) return json({ error: 'System configuration error: no GROQ_API_KEY_* is set.' }, 500)
  try {
    if (body.context === 'portfolio') {
      const text = await completeText(deps, {
        ...V1_MODEL_PARAMS, messages: [{ role: 'system', content: PORTFOLIO_WHISPER_PROMPT }, ...body.messages],
        temperature: 0.5, max_tokens: 40 + REASONING_HEADROOM,
      })
      return new Response(text, { headers: { 'Content-Type': 'text/plain' } })
    }
    const stream = await streamText(deps, {
      ...V1_MODEL_PARAMS,
      messages: [{ role: 'system', content: teacherPrompt(body.marketContext ?? body.data?.marketContext) }, ...body.messages],
      temperature: 0.7, max_tokens: 1024 + REASONING_HEADROOM,
    })
    return new Response(stream, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-cache' } })
  } catch (err) {
    console.error('[orus/copilot]', reason(err))
    return json({ error: 'The AI teacher is unavailable right now.', details: reason(err) }, err instanceof OrusModelError && err.status ? err.status : 500)
  }
}

// ─── tutor (prep room: applied analysis of one artifact) ──

const TUTOR_PROMPT = `You are ORUS — a clinical, slightly-sarcastic AI trading mentor speaking to a beginner trader.

Given an artifact (a piece of stock data) and the actual numbers visible on screen, write 2-3 short sentences that apply the universal concept TO THIS SPECIFIC DATA.

RULES:
- Cite the actual numbers visible (the user can see them).
- Point out what is notable, surprising, or risky in this specific data.
- Tie it to the stakes of the scenario named in the request (its date and what was known before the open).
- Tone: clinical, tight, slightly amused. Like a Hugo Weaving / James Earl Jones voice.
- Maximum 60 words. No headers, no bullet points, no markdown — just plain prose.
- DO NOT explain the universal concept again (that's already shown above the AI block).
- DO NOT say "you should..." or "I recommend..." — observe, don't advise.

Return ONLY the prose. No JSON wrapper.`

export async function runTutor(body: z.infer<typeof TutorBody>, deps: OrusModelDeps): Promise<Response> {
  if (deps.keys.length === 0) return json({ text: '', fallback: true, error: 'ORUS is not configured on this server (no GROQ_API_KEY_*).' })
  const scenario = resolveScenario(body.scenarioId)
  const userPrompt = `Scenario: ${scenarioContext(scenario)} (pre-market)
Stock: ${body.stock}
Artifact: ${body.artifact}
Visible data on screen:
${JSON.stringify(body.contextData, null, 2)}

Write 2-3 sentence applied analysis.`
  try {
    const text = await completeText(deps, {
      ...V1_MODEL_PARAMS, messages: [{ role: 'system', content: TUTOR_PROMPT }, { role: 'user', content: userPrompt }],
      temperature: 0.4, max_tokens: 180 + REASONING_HEADROOM,
    })
    return json({ text })
  } catch (err) {
    console.error('[orus/tutor]', reason(err))
    return json({ text: '', fallback: true, error: 'ORUS could not be reached; the concept above still applies.' })
  }
}

// ─── sentiment ──────────────────────────────────────────────

const SentimentOut = z.object({ score: z.number().min(0).max(100), type: z.string().transform(s => s.toLowerCase()).pipe(z.enum(['bullish', 'bearish', 'neutral'])) })
export type Sentiment = z.infer<typeof SentimentOut>

/** Throws when the model fails or answers outside the schema. */
export async function classifySentiment(headline: string, deps: OrusModelDeps): Promise<Sentiment> {
  const prompt = `
You are a quantitative finance NLP model. Analyze the following news headline and return the exact sentiment.
Respond ONLY with a valid JSON object containing no other text.
Format: { "score": <number between 0 and 100>, "type": "<bullish | bearish | neutral>" }

Headline: ${JSON.stringify(headline)}
`
  const text = await completeText(deps, { ...V1_MODEL_PARAMS, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 60 + REASONING_HEADROOM })
  const parsed = SentimentOut.safeParse(parseJsonLoose(text))
  if (!parsed.success) throw new OrusModelError(`sentiment answer did not match {score 0-100, type}: ${text.slice(0, 120)}`, 502)
  return parsed.data
}

export async function runSentiment(body: z.infer<typeof SentimentBody>, deps: OrusModelDeps): Promise<Response> {
  try {
    return json(await classifySentiment(body.headline, deps))
  } catch (err) {
    // V1 returned neutral silently. The neutral fallback stays (the UI must not break), but flagged and logged.
    console.error('[orus/sentiment]', reason(err))
    return json({ score: 50, type: 'neutral', fallback: true, error: 'Sentiment model unavailable; showing neutral.' })
  }
}

// ─── feedback (guess-the-outcome review, streamed JSON) ──

export async function runFeedback(body: z.infer<typeof FeedbackBody>, deps: OrusModelDeps): Promise<Response> {
  if (deps.keys.length === 0) return json({ error: 'System configuration error: no GROQ_API_KEY_* is set.' }, 500)
  const systemPrompt = `You are an expert quantitative trading teacher reviewing a student's trade decision.

Scenario: ${body.scenarioContext}
Correct Outcome: ${body.correctOutcome}
Student Guessed: ${body.userGuess}
Student Confidence: ${body.confidence}%

Your task is to provide detailed, educational feedback in a STRICT JSON format. Do not use markdown blocks (\`\`\`json) or any conversational preamble. Return ONLY raw, valid JSON.

The required JSON structure:
{
  "assessment": "A single sentence assessing their call (e.g., 'You underestimated the severity of the drop.', 'Perfect reading of the macro situation.')",
  "insight": "A 2-3 sentence paragraph explaining why the correct outcome happened for 'The Insight' section. Keep it focused on the core drivers (e.g., 'Lehman was a 150-year institution...').",
  "whatYouGotRight": ["List item 1 of what they did well or poorly", "List item 2", "List item 3"],
  "quote": "A thoughtful, relevant trading or historical quote along with the author."
}`
  try {
    const stream = await streamText(deps, {
      ...V1_MODEL_PARAMS,
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: 'Provide the feedback.' }],
      temperature: 0.2, response_format: { type: 'json_object' }, max_tokens: 1024 + REASONING_HEADROOM,
    })
    return new Response(stream, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-cache' } })
  } catch (err) {
    console.error('[orus/feedback]', reason(err))
    return json({ error: 'The AI feedback is unavailable right now.', details: reason(err) }, 502)
  }
}

// ─── portfolio-feedback (pro tip after a portfolio run) ──

const PORTFOLIO_PROMPT = `You are a trading coach reviewing a student's portfolio simulation run.
Be concrete: cite specific decisions with rupee amounts. Keep total response under 120 words.
Output strictly valid JSON with these fields:
- headline: one punchy sentence summarising the run (max 12 words)
- winMoment: their single best decision (1 sentence, cite rupees if possible)
- costMoment: their single costliest decision (1 sentence, cite rupees if possible)
- bias: one cognitive bias name + 1-sentence explanation (or empty string if none clear)
- proTip: one thing a pro would do differently next time (1 sentence)
Return only raw JSON, no markdown fences.`

const PortfolioOut = z.object({
  headline: z.string(), winMoment: z.string(), costMoment: z.string(), bias: z.string(), proTip: z.string(),
})

export async function runPortfolioFeedback(body: z.infer<typeof PortfolioFeedbackBody>, deps: OrusModelDeps): Promise<Response> {
  const { runResult } = body
  const fallback = (why: string) => {
    console.warn('[orus/portfolio-feedback] fallback:', why)
    return json({
      headline: runResult.pnlRupees >= 0 ? 'Solid run — you beat the index.' : 'Tough session, but you learned the mechanics.',
      winMoment: '', costMoment: '', bias: '',
      proTip: 'Watch sector correlations during macro events — they amplify moves in the same direction.',
      fallback: true,
    })
  }
  if (deps.keys.length === 0) return json({ error: 'No API keys configured' }, 500)
  let text: string
  try {
    text = await completeText(deps, {
      ...V1_MODEL_PARAMS,
      messages: [{ role: 'system', content: PORTFOLIO_PROMPT }, { role: 'user', content: portfolioSummary(body) }],
      temperature: 0.25, max_tokens: 300 + REASONING_HEADROOM,
    })
  } catch (err) {
    console.error('[orus/portfolio-feedback]', reason(err))
    return json({ error: 'The AI coach is unavailable right now.', details: reason(err) }, 502)
  }
  const parsed = PortfolioOut.safeParse(parseJsonLoose(text))
  return parsed.success ? json(parsed.data) : fallback(`model answer was not the expected JSON: ${text.slice(0, 120)}`)
}

function portfolioSummary({ runResult: r, scenarioSlug }: z.infer<typeof PortfolioFeedbackBody>): string {
  const inr = (n: number) => Math.round(n).toLocaleString('en-IN')
  const snapshots = r.snapshots.map(s => `At t=${s.atSecond}s (${s.reason}): portfolio=₹${inr(s.portfolioValue)}, cash=₹${inr(s.cash)}`).join('\n')
  const mistakes = r.mistakes.length > 0
    ? r.mistakes.map(m => `- ${m.label}: ${m.detail} (cost ₹${inr(Math.abs(m.costRupees))})`).join('\n')
    : 'No major mistakes detected.'
  return `Scenario: ${scenarioSlug}
Starting capital: ₹${inr(r.startingCapital)}
Final value: ₹${inr(r.finalValue)}
P&L: ₹${inr(r.pnlRupees)} (${r.pnlPct.toFixed(2)}%)
Panic sold during flash crash: ${r.didPanicSell ? 'YES' : 'NO'}
Diversification score: ${r.diversificationScore.toFixed(1)}/5
Rules unlocked: ${r.unlockedRuleIds.join(', ') || 'none'}

Allocation snapshots:
${snapshots}

Mistakes detected:
${mistakes}`
}
