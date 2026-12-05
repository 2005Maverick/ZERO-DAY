import { z } from 'zod'

// ============================================================================
// Input schemas for every ORUS route (ADR-017). Before this, the V1 routes cast
// `await req.json()` to a type and trusted it, so a bad body crashed inside the
// handler: /api/portfolio-feedback answered 500 "Cannot read properties of
// undefined (reading 'snapshots')". Now each body is validated first and a bad
// one gets 400 with a readable message. Limits keep prompts (and token spend)
// bounded. Written by Claude (2026-12-04).
// ============================================================================

const Text = (max: number) => z.string().max(max)
const Num = z.number().finite()

export const ChatTurn = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
})
export type ChatTurn = z.infer<typeof ChatTurn>

// ─── /api/chat ──────────────────────────────────────────────
export const ChatBody = z.object({
  messages: z.array(ChatTurn).min(1, 'messages must contain at least one message').max(60),
  availableImages: z.array(z.string().max(60)).max(200).optional(),
})

// ─── /api/copilot ───────────────────────────────────────────
const MarketContext = z.object({
  price: z.union([Num, Text(40)]).optional(),
  rsi: z.union([Num, Text(40)]).optional(),
  macd: z.union([Num, Text(40)]).optional(),
  news: Text(500).optional(),
}).partial()

export const CopilotBody = z.object({
  messages: z.array(ChatTurn).min(1, 'messages must contain at least one message').max(60),
  context: z.literal('portfolio').optional(),
  marketContext: MarketContext.optional(),
  data: z.object({ marketContext: MarketContext.optional() }).optional(),
})

// ─── /api/tutor ─────────────────────────────────────────────
export const TutorBody = z.object({
  stock: z.string().min(1).max(20),
  artifact: z.string().min(1).max(80),
  scenarioId: z.string().max(64).optional(),
  contextData: z.record(z.string(), z.unknown()).refine(v => JSON.stringify(v).length <= 4000, 'contextData is too large (max 4000 characters as JSON)'),
})

// ─── /api/sentiment ─────────────────────────────────────────
export const SentimentBody = z.object({
  headline: z.string().trim().min(1, 'headline is required').max(400),
})

// ─── /api/feedback ──────────────────────────────────────────
export const FeedbackBody = z.object({
  scenarioContext: z.string().min(1).max(2000),
  correctOutcome: z.string().min(1).max(500),
  userGuess: z.string().min(1).max(500),
  confidence: Num.min(0).max(100),
})

// ─── /api/portfolio-feedback ────────────────────────────────
const Mistake = z.object({
  label: z.string().max(120),
  detail: z.string().max(400),
  costRupees: Num,
}).loose()

const Snapshot = z.object({
  atSecond: Num,
  reason: z.string().max(80),
  portfolioValue: Num,
  cash: Num,
}).loose()

export const PortfolioFeedbackBody = z.object({
  runResult: z.object({
    startingCapital: Num,
    finalValue: Num,
    pnlRupees: Num,
    pnlPct: Num,
    snapshots: z.array(Snapshot).max(200),
    mistakes: z.array(Mistake).max(50),
    unlockedRuleIds: z.array(z.string().max(60)).max(50),
    diversificationScore: Num,
    didPanicSell: z.boolean(),
  }).loose(),
  scenarioSlug: z.string().min(1).max(64),
})

// ─── /api/debrief ───────────────────────────────────────────
const Trade = z.object({
  side: z.string().max(8), symbol: z.string().max(20), qty: Num, price: Num, sizingPct: Num,
  hasThesis: z.boolean(), thesisLength: Num, filledAtMin: Num, orderType: z.string().max(10), realizedPnL: Num,
}).loose()

export const DebriefBody = z.object({
  scenarioId: z.string().max(64).optional(),
  archetype: z.object({ archetype: z.string().max(40), confidence: Num, oneLiner: z.string().max(300), traits: z.array(z.string().max(300)).max(10) }).loose(),
  profile: z.object({
    tradeCount: Num, buyCount: Num, sellCount: Num, slUsageRate: Num, thesisRate: Num,
    avgPositionSizePct: Num, maxPositionSizePct: Num, newsViewedRate: Num, pauseMinutes: Num,
    timeBeforeFirstTradeMs: Num, realizedPnL: Num, dayPnL: Num, dayPnLPct: Num,
    winCount: Num, lossCount: Num, winRate: Num, dispositionRatio: Num,
    trades: z.array(Trade).max(300),
  }).loose(),
  mistakes: z.array(z.object({ id: z.string().max(40), severity: z.string().max(20), evidence: z.string().max(600) }).loose()).max(200),
  keyEvents: z.array(z.object({ simMinute: Num, kind: z.string().max(60), data: z.unknown().optional() }).loose()).max(500).optional(),
})

/** A body that failed its schema → one readable sentence for the 400 response. */
export function describeIssues(error: z.ZodError): string {
  return error.issues.slice(0, 5).map(i => `${i.path.length ? i.path.join('.') : 'body'}: ${i.message}`).join('; ')
}
