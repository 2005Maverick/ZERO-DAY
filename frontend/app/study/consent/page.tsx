'use client'

// Study information sheet and consent form (docs/STUDY.md "Ethics"). Shown before
// playing when study mode is on; also reachable any time to withdraw. Signed-in
// consent is stored on the server (profiles.consent_at); demo mode keeps it in
// this browser. Written by Claude (2026-12-04).

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Page, Section, card, body, button, label, GOLD, RED, MUTED } from '@/components/app/ui'
import { CONSENT_VERSION, CONSENT_LOCAL_KEY, STUDY_CONTACT, readLocalConsent } from '@/lib/study/consent'
import { STUDY_MODE } from '@/lib/study/condition'
import { safeNext } from '@/lib/auth/redirect'

const STATEMENTS = [
  'I have read the information above and had the chance to ask questions.',
  'I understand taking part is voluntary and I can withdraw at any time without giving a reason.',
  'I agree that my anonymised trading decisions and scores can be used in the project report.',
  'I am 18 or older.',
]

export default function ConsentPage() {
  return <Suspense fallback={null}><Consent /></Suspense>
}

function Consent() {
  const router = useRouter()
  const next = safeNext(useSearchParams().get('next'), '/scenarios')
  const [checks, setChecks] = useState([false, false, false, false])
  const [status, setStatus] = useState<{ at: string | null; local: boolean } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    fetch('/api/study/consent').then(async r => {
      const j = await r.json().catch(() => ({}))
      if (j.error === 'demo_mode') {
        const c = readLocalConsent(k => window.localStorage.getItem(k))
        setStatus({ at: c?.at ?? null, local: true })
      } else if (r.ok && j.success) setStatus({ at: j.data.version === CONSENT_VERSION ? j.data.at : null, local: false })
      else setStatus({ at: null, local: false })
    }).catch(() => setStatus({ at: null, local: false }))
  }, [])

  async function post(body: unknown): Promise<boolean> {
    if (status?.local) return true
    const r = await fetch('/api/study/consent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (r.status === 401) { setMsg('Please sign in first.'); return false }
    if (!r.ok) { setMsg('Could not save. Please try again.'); return false }
    return true
  }

  async function agree() {
    setBusy(true)
    const ok = await post({ action: 'consent', version: CONSENT_VERSION, confirmations: checks })
    if (ok) {
      const at = new Date().toISOString()
      if (status?.local) window.localStorage.setItem(CONSENT_LOCAL_KEY, JSON.stringify({ version: CONSENT_VERSION, at }))
      setStatus(s => ({ local: s?.local ?? false, at }))
      router.push(next)
    }
    setBusy(false)
  }

  async function withdraw(deleteData: boolean) {
    setBusy(true)
    if (await post({ action: 'withdraw', deleteData })) {
      if (status?.local) window.localStorage.removeItem(CONSENT_LOCAL_KEY)
      setStatus(s => ({ local: s?.local ?? false, at: null }))
      setMsg(deleteData ? 'You have withdrawn and your study data has been deleted.' : 'You have withdrawn. Your past data is kept unless you ask to delete it.')
      setConfirmDelete(false)
    }
    setBusy(false)
  }

  return (
    <Page testId="consent" title="Study information and consent" intro={<>Zero Day Market is part of a university project testing whether feedback at the moment of a trading decision helps people make fewer risky decisions. {!STUDY_MODE && <b style={{ color: GOLD }}>The study is not running at the moment; this page is shown for reference.</b>}</>}>
      <Section title="What taking part involves">
        <div style={{ ...card, ...body }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>You play at least 4 simulated trading sessions (about 3–10 minutes each), ideally on different days. No real money is involved.</li>
            <li>You are placed in one of the study groups at random. Some groups see coaching feedback, some don&apos;t, and some get a pause without feedback. Everyone&apos;s decisions are scored the same way.</li>
            <li>We record the decisions you make in the simulator (orders, timings, written reasons) and the scores computed from them.</li>
          </ul>
        </div>
      </Section>
      <Section title="Your data">
        <div style={{ ...card, ...body }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>Exports for analysis contain only a random account id, never your name or email.</li>
            <li>Data is kept until the project is assessed and for at most 12 months after, then deleted.</li>
            <li>You can withdraw at any time on this page, and delete your study data with one click.</li>
            <li>Questions or concerns: {STUDY_CONTACT}.</li>
          </ul>
        </div>
      </Section>

      <Section title="Consent">
        <div style={card}>
          {status?.at ? (
            <p data-testid="consent-status" style={{ ...body, marginTop: 0 }}>You consented on {new Date(status.at).toLocaleString()} (version {CONSENT_VERSION}){status.local ? ', stored in this browser (demo mode)' : ''}.</p>
          ) : (
            <>
              {STATEMENTS.map((s, i) => (
                <label key={i} style={{ ...body, display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 8, cursor: 'pointer' }}>
                  <input type="checkbox" data-testid={`consent-check-${i}`} checked={checks[i]} onChange={e => setChecks(c => c.map((v, j) => (j === i ? e.target.checked : v)))} style={{ marginTop: 4 }} />
                  {s}
                </label>
              ))}
              <button data-testid="consent-agree" disabled={busy || !checks.every(Boolean)} onClick={() => void agree()} style={{ ...button, opacity: checks.every(Boolean) ? 1 : 0.4, marginTop: 6 }}>I agree to take part</button>
              <p style={{ ...body, fontSize: 12, color: MUTED }}>Consent text version {CONSENT_VERSION}.</p>
            </>
          )}
          {status?.at && (
            <div style={{ marginTop: 10 }}>
              <div style={label}>Withdraw</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <button data-testid="withdraw-keep" disabled={busy} style={button} onClick={() => void withdraw(false)}>Withdraw, keep past data</button>
                {!confirmDelete ? (
                  <button data-testid="withdraw-delete" disabled={busy} style={{ ...button, borderColor: RED, color: RED }} onClick={() => setConfirmDelete(true)}>Withdraw and delete my data…</button>
                ) : (
                  <>
                    <span style={{ ...body, color: RED }}>Deletes all your sessions and their logs. Cannot be undone.</span>
                    <button data-testid="withdraw-delete-confirm" disabled={busy} style={{ ...button, background: RED, color: '#000', borderColor: RED }} onClick={() => void withdraw(true)}>Delete</button>
                    <button style={button} onClick={() => setConfirmDelete(false)}>Cancel</button>
                  </>
                )}
              </div>
            </div>
          )}
          {msg && <p role="status" data-testid="consent-msg" style={{ ...body, color: GOLD }}>{msg}</p>}
        </div>
      </Section>
    </Page>
  )
}
