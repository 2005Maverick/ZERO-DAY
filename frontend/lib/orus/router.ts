// ============================================================================
// ORUS supervisor: the ROUTER (ADR-017, "Way 5"). Decides which specialist answers
// a free-text message. Deterministic rules, not an LLM classifier, for the reason
// ADR-001 gives for Monitor: the decision must be cheap (every message),
// reproducible (tests pin it) and explainable (the reply says who answered and why).
// An LLM router would add a model call per message on a free tier that already
// limits us (ADR-008). Its known weakness: phrasing the rules don't anticipate
// falls through to the generalist (`chat`), which can still answer.
// No 'server-only': pure, so it is unit-tested directly.
// Written by Claude (2026-12-04).
// ============================================================================

export const ROUTED_SPECIALISTS = ['chat', 'tutor', 'sentiment', 'debrief'] as const
export type RoutedSpecialist = (typeof ROUTED_SPECIALISTS)[number]

export interface RouteDecision {
  specialist: RoutedSpecialist
  /** one plain sentence, shown in the UI and kept in memory */
  reason: string
  /** sentiment only: the headline to classify */
  headline?: string
}

export interface RouteContext {
  /** where the message came from: the help chat defaults to product help, the copilot to teaching */
  surface: 'help' | 'copilot'
  /** the specialist that answered the previous turn, for follow-ups */
  lastSpecialist?: RoutedSpecialist
}

const SENTIMENT = /\b(sentiment|bullish|bearish|positive or negative|good or bad news|good news or bad|how (?:will|would|does) (?:the )?market (?:take|read|react))/i
const QUOTED = /["“”'‘’]([^"“”‘’]{12,400})["“”'‘’]/
const DEBRIEF = /\b(?:my|last) (?:session|trades?|trading day|debrief|performance|results?|mistakes?|pattern)s?\b|\bhow did i do\b|\bwhat did i do wrong\b|\bwhere did i go wrong\b|\bwhat (?:should|do) i (?:practi[cs]e|work on)\b/i
const TEACH = /\b(?:what(?:'s| is| are| does)|explain|define|definition of|meaning of|teach me|how (?:do|does|to|can) (?:i |you |one )?(?:read|use|calculate|interpret|trade|spot|size))\b/i
const CONCEPT = /\b(rsi|macd|vwap|candlesticks?|doji|hammer|engulfing|stop[- ]?loss|moving averages?|sma|ema|support|resistance|position siz\w*|risk[- ]reward|circuit breakers?|short[- ]sell\w*|limit orders?|market orders?|volatility|drawdown|sharpe|liquidity|bid|ask|spread|averaging down|panic sell\w*|revenge trad\w*|fomo|loss aversion|disposition effect|overtrading)\b/i
const PRODUCT = /\b(where|how do i (?:start|open|find|get to|sign|reset)|page|button|screen|scenario|academy|ledger|progress|prep room|live room|sign ?in|log ?in|account)\b/i
const FOLLOW_UP = /^(?:why\??|how so\??|and\b|more\b|go on|elaborate|explain (?:that|more|further)|example|for example|really\??|ok(?:ay)?,? (?:and|so|but)|what about|can you (?:expand|clarify)|tell me more|i don'?t (?:get|understand))/i

/** Picks the specialist for one message. Pure. */
export function routeMessage(message: string, ctx: RouteContext): RouteDecision {
  const text = message.trim()

  const quoted = text.match(QUOTED)?.[1]?.trim()
  if (quoted && SENTIMENT.test(text)) {
    return { specialist: 'sentiment', reason: 'You asked how a quoted headline reads, so the sentiment model scored it.', headline: quoted }
  }
  if (DEBRIEF.test(text)) {
    return { specialist: 'debrief', reason: 'You asked about your own trading, so the debrief specialist answered from your session record.' }
  }
  if (TEACH.test(text) && (CONCEPT.test(text) || !PRODUCT.test(text))) {
    return { specialist: 'tutor', reason: 'You asked about a trading concept, so the tutor answered.' }
  }
  if (CONCEPT.test(text) && !PRODUCT.test(text)) {
    return { specialist: 'tutor', reason: 'Your message is about a trading concept, so the tutor answered.' }
  }
  // A short follow-up ("why?", "tell me more") goes back to whoever answered last.
  if (ctx.lastSpecialist && ctx.lastSpecialist !== 'sentiment' && FOLLOW_UP.test(text) && text.split(/\s+/).length <= 8) {
    return { specialist: ctx.lastSpecialist, reason: `A follow-up, so the same specialist (${ctx.lastSpecialist}) continued.` }
  }
  if (ctx.surface === 'copilot' && !PRODUCT.test(text)) {
    return { specialist: 'tutor', reason: 'The copilot defaults to the tutor for market questions.' }
  }
  return { specialist: 'chat', reason: 'A general or product question, so the help assistant answered.' }
}
