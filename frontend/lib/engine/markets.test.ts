import { describe, it, expect } from 'vitest'
import { NSE, NYSE, NASDAQ, LSE, MARKETS, clockAt, formatMoney, signedMoney } from './markets'

describe('formatMoney', () => {
  it('uses the market currency and grouping', () => {
    expect(formatMoney(100000, NSE)).toBe('₹1,00,000')
    expect(formatMoney(100000, NYSE)).toBe('$100,000')
  })
})

describe('signedMoney', () => {
  it('prefixes gains with + in the market currency', () => {
    expect(signedMoney(1234.4, NYSE)).toBe('+$1,234')
    expect(signedMoney(0, NYSE)).toBe('+$0')
  })

  it('puts the minus sign before the currency symbol', () => {
    expect(signedMoney(-1500, NSE)).toBe('−₹1,500')
  })
})

describe('LSE and NASDAQ (ADR-016)', () => {
  it('LSE: pounds, UK clock from 08:00, 510-minute session, no LULD-style halts', () => {
    expect(formatMoney(100000, LSE)).toBe('£100,000')
    expect(clockAt(0, LSE)).toBe('08:00')
    expect(clockAt(LSE.sessionMinutes, LSE)).toBe('16:30')
    expect(LSE.volatilityHalts).toBeUndefined()
  })
  it('NASDAQ: NYSE hours and the same volatility-halt rule', () => {
    expect(clockAt(NASDAQ.sessionMinutes, NASDAQ)).toBe('16:00')
    expect(NASDAQ.volatilityHalts).toEqual(NYSE.volatilityHalts)
    expect(MARKETS.NASDAQ).toBe(NASDAQ)
  })
})
