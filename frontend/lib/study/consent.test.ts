import { describe, it, expect } from 'vitest'
import { consentBody, readLocalConsent, needsConsent, CONSENT_VERSION, CONSENT_LOCAL_KEY } from './consent'

describe('study consent', () => {
  it('consent requires the current version and all four confirmations', () => {
    expect(consentBody.safeParse({ action: 'consent', version: CONSENT_VERSION, confirmations: [true, true, true, true] }).success).toBe(true)
    expect(consentBody.safeParse({ action: 'consent', version: CONSENT_VERSION, confirmations: [true, true, false, true] }).success).toBe(false)
    expect(consentBody.safeParse({ action: 'consent', version: 'old', confirmations: [true, true, true, true] }).success).toBe(false)
    expect(consentBody.safeParse({ action: 'withdraw', deleteData: true }).success).toBe(true)
    expect(consentBody.safeParse({ action: 'nope' }).success).toBe(false)
  })
  it('local consent must match the current version', () => {
    const store = new Map<string, string>()
    const get = (k: string) => store.get(k) ?? null
    expect(readLocalConsent(get)).toBeNull()
    store.set(CONSENT_LOCAL_KEY, JSON.stringify({ version: 'old', at: 'x' }))
    expect(readLocalConsent(get)).toBeNull()
    store.set(CONSENT_LOCAL_KEY, JSON.stringify({ version: CONSENT_VERSION, at: '2026-12-04' }))
    expect(readLocalConsent(get)).toEqual({ version: CONSENT_VERSION, at: '2026-12-04' })
    store.set(CONSENT_LOCAL_KEY, '{bad')
    expect(readLocalConsent(get)).toBeNull()
  })
  it('only study mode asks for consent', () => {
    expect(needsConsent(false, null)).toBe(false)
    expect(needsConsent(true, null)).toBe(true)
    expect(needsConsent(true, { version: CONSENT_VERSION })).toBe(false)
    expect(needsConsent(true, { version: 'old' })).toBe(true)
  })
})
