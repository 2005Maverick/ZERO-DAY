// ============================================================================
// Study consent (docs/STUDY.md "Ethics"). The consent text is versioned so a
// change to it can require consenting again. Signed-in users consent on the
// server (profiles.consent_at, migration 20261204100000); in demo mode it is
// kept in this browser so the flow can be tried without Supabase.
// Written by Claude (2026-12-04).
// ============================================================================

import { z } from 'zod'

export const CONSENT_VERSION = '2026-12-04'
export const CONSENT_LOCAL_KEY = 'zdm-study-consent'
/** Contact shown on the consent sheet; set NEXT_PUBLIC_STUDY_CONTACT to a real address before recruiting. */
export const STUDY_CONTACT = process.env.NEXT_PUBLIC_STUDY_CONTACT || 'the project team, through your course coordinator'

export const consentBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('consent'), version: z.literal(CONSENT_VERSION), confirmations: z.array(z.boolean()).length(4).refine(a => a.every(Boolean), 'every statement must be confirmed') }),
  z.object({ action: z.literal('withdraw'), deleteData: z.boolean() }),
])

export interface LocalConsent { version: string; at: string }

export function readLocalConsent(get: (k: string) => string | null): LocalConsent | null {
  try {
    const c = JSON.parse(get(CONSENT_LOCAL_KEY) ?? 'null')
    return c && c.version === CONSENT_VERSION && typeof c.at === 'string' ? c : null
  } catch { return null }
}

/** Does this player need to see the consent sheet before playing? */
export function needsConsent(studyMode: boolean, consent: { version: string | null } | null): boolean {
  return studyMode && consent?.version !== CONSENT_VERSION
}
