'use client'

// Settings, set as the setup sheet for your trading desk: a name plate (with a live
// preview), knowledge level, the room's clock speed as a three-position selector,
// hardware-style switches, the board opt-in, and burning the local records.
// Stored in the progress record (lib/progress); the leaderboard choice is also saved
// to the server profile when signed in.
// Written by Claude (2026-12-04); redesigned 2026-12-06.

import { useState, type ReactNode } from 'react'
import { Desk, Headline, Sheet, kicker, small, prose, actionStyle, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, RULE, PAPER_EDGE, DOWN } from '@/components/app/desk'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { setKnowledgeLevel } from '@/lib/utils/localStorage'
import { DEMO_MODE } from '@/lib/auth/demo'

const LEVELS = [
  ['Beginner', 'New to markets. Recommendations start from the basics.'],
  ['Intermediate', 'You know orders and charts. Practice targets habits.'],
  ['Advanced', 'You trade. Expect harder days and fewer hints.'],
] as const

export default function SettingsPage() {
  const p = useProgress()
  const { user, setUser } = useUser()
  const [name, setName] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const s = p.settings
  const draft = name ?? s.displayName
  const level = user?.stats?.knowledgeLevel ?? ''

  const flash = (msg: string) => { setSaved(msg); setTimeout(() => setSaved(null), 2500) }

  async function setLeaderboard(on: boolean) {
    p.setSettings({ showOnLeaderboard: on })
    if (DEMO_MODE) { flash('Saved on this device (the board needs sign-in)'); return }
    const res = await fetch('/api/leaderboard/opt-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ show: on, displayName: s.displayName }) })
    flash(res.ok ? 'Saved' : 'Saved on this device; the server could not be updated')
  }

  return (
    <Desk testId="settings" width={880}>
      <div style={kicker}>Setup sheet</div>
      <Headline lead="Set up your desk" turn="the way you trade." size={50} style={{ marginTop: 12 }} />
      <p style={{ ...prose, marginTop: 12 }}>Saved in this browser. Nothing here changes your past results.</p>

      <div role="status" aria-live="polite" data-testid={saved ? 'settings-saved' : undefined} style={{
        position: 'fixed', right: 24, bottom: 88, zIndex: 50, padding: '10px 16px', borderRadius: 2, fontFamily: F.mono, fontSize: 12, letterSpacing: '0.12em', textTransform: 'uppercase',
        background: '#120D09', border: `1px solid ${AMBER}`, color: AMBER, opacity: saved ? 1 : 0, transform: saved ? 'none' : 'translateY(8px)', transition: 'opacity .2s, transform .2s', pointerEvents: 'none',
      }}>{saved ?? ''}</div>

      <Part n="01" title="Name plate">
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ flex: 1, minWidth: 240 }}>
            <span style={small}>Display name · shown on your desk and, if you opt in, the board</span>
            <input data-testid="display-name" maxLength={40} value={draft} placeholder={user?.firstName ?? 'Your name'} onChange={e => setName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { p.setSettings({ displayName: draft.trim() }); setName(null); flash('Saved') } }}
              style={{ display: 'block', width: '100%', marginTop: 8, background: 'transparent', border: 0, borderBottom: `1px solid ${INK_FAINT}`, color: INK, fontFamily: F.serif, fontSize: 28, padding: '6px 0', outline: 'none' }} />
          </label>
          <button style={{ ...actionStyle('primary'), opacity: name === null ? 0.35 : 1, cursor: name === null ? 'default' : 'pointer' }} disabled={name === null} onClick={() => { p.setSettings({ displayName: draft.trim() }); setName(null); flash('Saved') }}>Engrave</button>
        </div>
        <div aria-hidden style={{ marginTop: 18, display: 'inline-block', padding: '10px 22px', border: `1px solid ${AMBER}55`, background: 'linear-gradient(180deg, rgba(255,184,48,0.10), rgba(255,184,48,0.02))', borderRadius: 2 }}>
          <span style={{ fontFamily: F.display, fontSize: 22, letterSpacing: '0.14em', textTransform: 'uppercase', color: AMBER }}>{draft.trim() || user?.firstName || 'Trader'}</span>
        </div>

        <div style={{ ...small, marginTop: 28 }}>Knowledge level · used for recommendations</div>
        <div role="radiogroup" data-testid="knowledge-level" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 10 }}>
          {LEVELS.map(([v, hint]) => {
            const on = level === v
            return (
              <button key={v} role="radio" aria-checked={on} data-testid={`knowledge-${v.toLowerCase()}`} onClick={() => { const u = setKnowledgeLevel(v); if (u) setUser(u); flash(u ? 'Saved' : 'Sign in or finish onboarding first') }} style={{
                textAlign: 'left', cursor: 'pointer', padding: '14px 16px', borderRadius: 2, background: on ? 'rgba(220,38,38,0.10)' : 'transparent',
                border: `1px solid ${on ? CRIMSON : PAPER_EDGE}`, color: INK,
              }}>
                <div style={{ fontFamily: F.serif, fontSize: 18, fontWeight: 600 }}>{v}</div>
                <div style={{ fontFamily: F.book, fontSize: 14.5, lineHeight: 1.4, color: INK_FAINT, marginTop: 4 }}>{hint}</div>
              </button>
            )
          })}
        </div>
      </Part>

      <Part n="02" title="The trading room">
        <Line title="Clock speed" hint="How fast the simulated clock runs when a session starts.">
          <Dial value={s.defaultSpeed} onChange={v => { p.setSettings({ defaultSpeed: v }); flash('Saved') }} />
        </Line>
        <Line title="Director agent" hint="Adds clearly labelled pressure moments aimed at your weakest habit.">
          <Switch id="director" on={s.directorEnabled} onChange={v => { p.setSettings({ directorEnabled: v }); flash('Saved') }} />
        </Line>
        <Line title="Reduce motion" hint="Fewer animations across the app.">
          <Switch id="motion" on={s.reduceMotion} onChange={v => { p.setSettings({ reduceMotion: v }); flash('Saved') }} />
        </Line>
      </Part>

      <Part n="03" title="The board">
        <Line title="Show me on the leaderboard" hint={DEMO_MODE ? 'Needs a signed-in account (this is demo mode).' : 'Off by default. Only your display name and best results are shown.'}>
          <Switch id="leaderboard" on={s.showOnLeaderboard} onChange={v => void setLeaderboard(v)} />
        </Line>
      </Part>

      <Part n="04" title="Burn the records" danger>
        <p style={{ ...prose, fontSize: 16, marginTop: 0 }}>Deletes everything this browser stores about your practice: sessions, streak, cases read, drills and settings. Copies on the server (when signed in) are not affected.</p>
        {!confirmReset ? (
          <button data-testid="reset-start" style={actionStyle('danger')} onClick={() => setConfirmReset(true)}>Delete local data…</button>
        ) : (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: F.serif, fontStyle: 'italic', fontSize: 17, color: DOWN }}>This cannot be undone.</span>
            <button data-testid="reset-confirm" style={{ ...actionStyle('danger'), background: DOWN, color: '#1A0505', borderColor: DOWN }} onClick={() => { p.resetAll(); setConfirmReset(false); flash('Local data deleted') }}>Delete</button>
            <button style={actionStyle('ghost')} onClick={() => setConfirmReset(false)}>Keep them</button>
          </div>
        )}
      </Part>
    </Desk>
  )
}

function Part({ n, title, children, danger }: { n: string; title: string; children: ReactNode; danger?: boolean }) {
  return (
    <Sheet style={{ marginTop: 28, padding: '26px 28px', ...(danger ? { border: `1px dashed ${DOWN}66`, background: 'rgba(248,113,113,0.03)' } : {}) }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginBottom: 18 }}>
        <span style={{ fontFamily: F.display, fontSize: 30, color: danger ? DOWN : CRIMSON, lineHeight: 1 }}>{n}</span>
        <h2 style={{ fontFamily: F.serif, fontSize: 24, fontWeight: 600, margin: 0, color: INK }}>{title}</h2>
      </div>
      {children}
    </Sheet>
  )
}

function Line({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, padding: '14px 0', borderTop: `1px solid ${RULE}` }}>
      <div>
        <div style={{ fontFamily: F.serif, fontSize: 18, color: INK }}>{title}</div>
        <div style={{ fontFamily: F.book, fontSize: 15, color: INK_FAINT, marginTop: 2 }}>{hint}</div>
      </div>
      {children}
    </div>
  )
}

/** A three-position selector with a sliding marker, like a speed knob's detents. */
function Dial({ value, onChange }: { value: 1 | 5 | 10; onChange: (v: 1 | 5 | 10) => void }) {
  const opts = [1, 5, 10] as const
  const i = opts.indexOf(value)
  return (
    <div role="radiogroup" aria-label="Clock speed" style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(3, 56px)', border: `1px solid ${PAPER_EDGE}`, borderRadius: 2, flexShrink: 0 }}>
      <span aria-hidden style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 56, transform: `translateX(${i * 56}px)`, background: CRIMSON, transition: 'transform .2s cubic-bezier(.3,.7,.2,1)' }} />
      {opts.map(v => (
        <button key={v} role="radio" aria-checked={v === value} data-testid={`speed-${v}`} onClick={() => onChange(v)} style={{
          position: 'relative', padding: '9px 0', background: 'transparent', border: 0, cursor: 'pointer', fontFamily: F.mono, fontSize: 13, color: v === value ? '#FFF5F0' : INK_SOFT,
        }}>{v}×</button>
      ))}
    </div>
  )
}

/** A hardware toggle: a recessed track with ON / OFF printed on it. */
function Switch({ id, on, onChange }: { id: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} data-testid={`toggle-${id}`} onClick={() => onChange(!on)} style={{
      position: 'relative', width: 84, height: 32, flexShrink: 0, borderRadius: 2, cursor: 'pointer', padding: 0,
      background: '#050403', border: `1px solid ${on ? AMBER : PAPER_EDGE}`, boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.8)',
    }}>
      <span style={{ position: 'absolute', left: 10, top: 9, fontFamily: F.mono, fontSize: 10, letterSpacing: '0.14em', color: on ? AMBER : 'transparent' }}>ON</span>
      <span style={{ position: 'absolute', right: 9, top: 9, fontFamily: F.mono, fontSize: 10, letterSpacing: '0.14em', color: on ? 'transparent' : INK_FAINT }}>OFF</span>
      <span style={{
        position: 'absolute', top: 3, left: on ? 46 : 3, width: 33, height: 24, borderRadius: 1, transition: 'left .18s cubic-bezier(.3,.7,.2,1), background .18s',
        background: on ? `linear-gradient(180deg, ${AMBER}, #C98A14)` : 'linear-gradient(180deg, #3A3128, #241D16)', boxShadow: on ? `0 0 12px ${AMBER}66` : 'none',
      }} />
    </button>
  )
}
