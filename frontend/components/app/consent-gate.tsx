'use client'

// In study mode, sends a player who hasn't consented to /study/consent before a
// session starts (docs/STUDY.md "Ethics"). Off when study mode is off.
// Written by Claude (2026-12-04).

import { useEffect, useState, type ReactNode } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { STUDY_MODE } from '@/lib/study/condition'
import { CONSENT_VERSION, needsConsent, readLocalConsent } from '@/lib/study/consent'

export function ConsentGate({ children }: { children: ReactNode }) {
  const router = useRouter()
  const path = usePathname() ?? '/'
  const [ok, setOk] = useState(!STUDY_MODE)

  useEffect(() => {
    if (!STUDY_MODE) return
    let cancel = false
    fetch('/api/study/consent').then(async r => {
      const j = await r.json().catch(() => ({}))
      let version: string | null = null
      if (j.error === 'demo_mode') version = readLocalConsent(k => window.localStorage.getItem(k))?.version ?? null
      else if (r.ok && j.success) version = j.data.version
      if (cancel) return
      if (needsConsent(true, { version })) router.replace(`/study/consent?next=${encodeURIComponent(path)}`)
      else setOk(version === CONSENT_VERSION)
    }).catch(() => { if (!cancel) router.replace(`/study/consent?next=${encodeURIComponent(path)}`) })
    return () => { cancel = true }
  }, [router, path])

  return ok ? <>{children}</> : null
}
