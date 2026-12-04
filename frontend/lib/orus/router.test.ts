import { describe, it, expect } from 'vitest'
import { routeMessage } from './router'
import { createConversationMemory } from './memory'

// ADR-017: the supervisor's deterministic router and its memory. Written by Claude (2026-12-04).

const help = { surface: 'help' as const }

describe('routeMessage', () => {
  it.each([
    ['Is "Reliance shares surge after record quarterly profit" bullish or bearish?', 'sentiment'],
    ['what is the sentiment of “Fed signals an emergency rate cut tonight”', 'sentiment'],
    ['How did I do in my last session?', 'debrief'],
    ['what should I practise next', 'debrief'],
    ['What is RSI?', 'tutor'],
    ['explain averaging down to me', 'tutor'],
    ['how do I read a doji candle', 'tutor'],
    ['vwap vs sma, which matters more intraday', 'tutor'],
    ['Where is the progress page?', 'chat'],
    ['how do I start a scenario', 'chat'],
    ['hello', 'chat'],
  ])('%s → %s', (msg, specialist) => {
    expect(routeMessage(msg, help).specialist).toBe(specialist)
  })

  it('sentiment needs a quoted headline; the headline is extracted', () => {
    expect(routeMessage('is the market bullish today?', help).specialist).not.toBe('sentiment')
    expect(routeMessage('Is "Infosys cuts its revenue guidance for the year" bearish?', help).headline).toBe('Infosys cuts its revenue guidance for the year')
  })

  it('short follow-ups go back to the last specialist (not to one-shot sentiment)', () => {
    expect(routeMessage('why?', { ...help, lastSpecialist: 'tutor' }).specialist).toBe('tutor')
    expect(routeMessage('tell me more', { ...help, lastSpecialist: 'debrief' }).specialist).toBe('debrief')
    expect(routeMessage('why?', { ...help, lastSpecialist: 'sentiment' }).specialist).toBe('chat')
    expect(routeMessage('why?', help).specialist).toBe('chat')
  })

  it('the copilot surface defaults to the tutor, but product questions still go to chat', () => {
    expect(routeMessage('the price keeps falling', { surface: 'copilot' }).specialist).toBe('tutor')
    expect(routeMessage('where is the academy page', { surface: 'copilot' }).specialist).toBe('chat')
  })

  it('every decision carries a reason', () => {
    expect(routeMessage('What is RSI?', help).reason).toMatch(/tutor/)
  })
})

describe('createConversationMemory', () => {
  it('keeps turns per (user, conversation): one user cannot read another user\'s conversation', () => {
    const m = createConversationMemory()
    m.append('u1', 'c1', [{ role: 'user', content: 'hi' }])
    expect(m.get('u1', 'c1')).toHaveLength(1)
    expect(m.get('u2', 'c1')).toEqual([])
  })
  it('bounded turns, bounded conversations, idle expiry', () => {
    let t = 0
    const m = createConversationMemory({ maxTurns: 3, maxConversations: 2, ttlMs: 100, now: () => t })
    m.append('u', 'a', [1, 2, 3, 4].map(n => ({ role: 'user' as const, content: String(n) })))
    expect(m.get('u', 'a').map(x => x.content)).toEqual(['2', '3', '4'])
    m.append('u', 'b', [{ role: 'user', content: 'b' }])
    m.append('u', 'c', [{ role: 'user', content: 'c' }])
    expect(m.size()).toBe(2)
    expect(m.get('u', 'a')).toEqual([])   // least recently used, evicted
    t = 1000
    expect(m.get('u', 'c')).toEqual([])   // expired
  })
  it('returns a copy', () => {
    const m = createConversationMemory()
    m.append('u', 'c', [{ role: 'user', content: 'x' }])
    m.get('u', 'c').push({ role: 'user', content: 'y' })
    expect(m.get('u', 'c')).toHaveLength(1)
  })
})
