'use client'

// Study information sheet and consent form (docs/STUDY.md "Ethics"). Shown before
// playing when study mode is on; also reachable any time to withdraw. Signed-in
// consent is stored on the server (profiles.consent_at); demo mode keeps it in
// this browser. Set as a paper form: initial each statement, then sign.
// Written by Claude (2026-12-04); redesigned 2026-12-06.

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Desk, Headline, Sheet, kicker, small, prose, actionStyle, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, RULE, PAPER_EDGE, DOWN } from '@/components/app/desk'
import { LocalTime } from '@/components/ui/local-time'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'

const CSS = `
.zd-info { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; }
.zd-statement { display: grid; grid-template-columns: 30px 1fr 64px; gap: 14px; align-items: center; padding: 14px 0; border-top: 1px solid ${RULE}; position: relative; }
.zd-initial { height: 46px; border: 1px solid ${INK_FAINT}; display: flex; align-items: center; justify-content: center; font-family: var(--font-fraunces), serif; font-style: italic; font-size: 22px; color: ${AMBER}; transition: border-color .15s, background .15s; }
.zd-initial[data-on="true"] { border-color: ${AMBER}; background: rgba(255,184,48,0.06); }
.zd-statement:hover .zd-initial[data-on="false"] { border-color: ${INK_SOFT}; }
.zd-sr { position: absolute; opacity: 0; width: 1px; height: 1px; }
.zd-statement:has(.zd-sr:focus-visible) .zd-initial { outline: 2px solid ${AMBER}; outline-offset: 2px; }
@media (max-width: 760px) { .zd-info { grid-template-columns: 1fr; } }
`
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
  const p = useProgress()
  const { user } = useUser()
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

  const signer = p.settings.displayName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Participant'
  const initials = signer.split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase()
  const signed = !!status?.at
  const ready = checks.every(Boolean)

  return (
    <Desk testId="consent" width={920}>
      <style>{CSS}</style>
      <div style={kicker}>Participant information sheet · version {CONSENT_VERSION}</div>
      <Headline lead="Before you take part," turn="read this." size={50} style={{ marginTop: 12 }} />
      <p style={{ ...prose, marginTop: 14, maxWidth: 700 }}>Zero Day Market is part of a university project testing whether feedback at the moment of a trading decision helps people make fewer risky decisions.</p>
      {!STUDY_MODE && (
        <div style={{ marginTop: 16, display: 'inline-block', padding: '8px 14px', border: `1px solid ${AMBER}66`, color: AMBER, fontFamily: F.mono, fontSize: 11.5, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          The study is not running at the moment. This page is shown for reference.
        </div>
      )}

      <div className="zd-info" style={{ marginTop: 34 }}>
        <InfoList title="What taking part involves" items={[
          'You play at least 4 simulated trading sessions (about 3–10 minutes each), ideally on different days. No real money is involved.',
          "You are placed in one of the study groups at random. Some groups see coaching feedback, some don't, and some get a pause without feedback. Everyone's decisions are scored the same way.",
          'We record the decisions you make in the simulator (orders, timings, written reasons) and the scores computed from them.',
        ]} />
        <InfoList title="Your data" items={[
          'Exports for analysis contain only a random account id, never your name or email.',
          'Data is kept until the project is assessed and for at most 12 months after, then deleted.',
          'You can withdraw at any time on this page, and delete your study data with one click.',
          `Questions or concerns: ${STUDY_CONTACT}.`,
        ]} />
      </div>

      <Sheet style={{ marginTop: 34, padding: '30px 32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ fontFamily: F.serif, fontSize: 28, fontWeight: 600, margin: 0, color: INK }}>Consent form</h2>
          <span style={small}>{signed ? 'Signed' : 'Initial each box, then sign'}</span>
        </div>
        <div style={{ marginTop: 18 }}>
          {STATEMENTS.map((text, i) => {
            const on = signed || checks[i]
            return (
              <label key={i} className="zd-statement" style={{ cursor: signed ? 'default' : 'pointer' }}>
                <span style={{ fontFamily: F.display, fontSize: 22, color: CRIMSON, lineHeight: 1 }}>{i + 1}</span>
                <span style={{ fontFamily: F.book, fontSize: 18, lineHeight: 1.5, color: on ? INK : INK_SOFT }}>{text}</span>
                <span className="zd-initial" data-on={on} aria-hidden>{on ? initials : ''}</span>
                <input type="checkbox" className="zd-sr" data-testid={`consent-check-${i}`} disabled={signed} checked={on}
                  onChange={e => setChecks(c => c.map((v, j) => (j === i ? e.target.checked : v)))} aria-label={`Statement ${i + 1}`} />
              </label>
            )
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 28, flexWrap: 'wrap', marginTop: 28 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ height: 52, display: 'flex', alignItems: 'flex-end', fontFamily: F.serif, fontStyle: 'italic', fontSize: 34, color: AMBER, opacity: signed || ready ? 1 : 0, transform: signed || ready ? 'none' : 'translateY(6px)', transition: 'opacity .3s, transform .3s' }}>{signer}</div>
            <div style={{ borderTop: `1px solid ${INK_FAINT}`, paddingTop: 6, ...small }}>Signature</div>
          </div>
          <div style={{ minWidth: 180 }}>
            <div data-testid={signed ? 'consent-status' : undefined} style={{ height: 52, display: 'flex', alignItems: 'flex-end', fontFamily: F.mono, fontSize: 15, color: INK }}>
              {signed ? <LocalTime iso={status!.at!} /> : ''}
            </div>
            <div style={{ borderTop: `1px solid ${INK_FAINT}`, paddingTop: 6, ...small }}>Date{status?.local ? ' · stored in this browser (demo mode)' : ''}</div>
          </div>
        </div>

        {!signed ? (
          <div style={{ marginTop: 26, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <button data-testid="consent-agree" disabled={busy || !ready} onClick={() => void agree()} style={{ ...actionStyle('primary'), opacity: ready ? 1 : 0.35, cursor: ready ? 'pointer' : 'not-allowed' }}>Sign and take part</button>
            <span style={{ fontFamily: F.book, fontSize: 15, color: INK_FAINT }}>{ready ? 'Signing records today\'s date.' : `${checks.filter(Boolean).length} of ${STATEMENTS.length} initialled.`}</span>
          </div>
        ) : (
          <div style={{ marginTop: 30, paddingTop: 20, borderTop: `1px dashed ${PAPER_EDGE}` }}>
            <div style={{ ...kicker, color: DOWN }}>Withdraw</div>
            <p style={{ fontFamily: F.book, fontSize: 16, color: INK_SOFT, margin: '8px 0 14px' }}>You can leave the study at any time, without giving a reason.</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <button data-testid="withdraw-keep" disabled={busy} style={actionStyle('ghost')} onClick={() => void withdraw(false)}>Withdraw, keep past data</button>
              {!confirmDelete ? (
                <button data-testid="withdraw-delete" disabled={busy} style={actionStyle('danger')} onClick={() => setConfirmDelete(true)}>Withdraw and delete my data…</button>
              ) : (
                <>
                  <span style={{ fontFamily: F.serif, fontStyle: 'italic', fontSize: 16, color: DOWN }}>Deletes all your sessions and their logs. Cannot be undone.</span>
                  <button data-testid="withdraw-delete-confirm" disabled={busy} style={{ ...actionStyle('danger'), background: DOWN, color: '#1A0505', borderColor: DOWN }} onClick={() => void withdraw(true)}>Delete</button>
                  <button style={actionStyle('ghost')} onClick={() => setConfirmDelete(false)}>Cancel</button>
                </>
              )}
            </div>
          </div>
        )}
        {msg && <p role="status" data-testid="consent-msg" style={{ fontFamily: F.book, fontSize: 16, color: AMBER, marginBottom: 0 }}>{msg}</p>}
      </Sheet>
    </Desk>
  )
}

function InfoList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div style={kicker}>{title}</div>
      <ol style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
        {items.map((t, i) => (
          <li key={i} style={{ display: 'grid', gridTemplateColumns: '28px 1fr', gap: 8, padding: '10px 0', borderTop: `1px solid ${RULE}`, fontFamily: F.book, fontSize: 17, lineHeight: 1.5, color: INK_SOFT }}>
            <span style={{ fontFamily: F.mono, fontSize: 12, color: CRIMSON, paddingTop: 4 }}>{String(i + 1).padStart(2, '0')}</span>{t}
          </li>
        ))}
      </ol>
    </div>
  )
}
