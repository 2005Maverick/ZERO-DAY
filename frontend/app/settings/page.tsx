'use client'

// Settings (Feb user-flow screen 12): display name, knowledge level, default sim
// speed, the Director agent, leaderboard visibility, reduced motion, and deleting
// local data. Stored in the progress record (lib/progress); the leaderboard
// choice is also saved to the server profile when signed in. Written by Claude (2026-12-04).

import { useState } from 'react'
import { Page, Section, card, label, body, button, GOLD, MUTED, RED } from '@/components/app/ui'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { setKnowledgeLevel } from '@/lib/utils/localStorage'
import { DEMO_MODE } from '@/lib/auth/demo'

const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '12px 0', borderTop: '1px solid #161616' }
const input: React.CSSProperties = { background: '#111', border: '1px solid #2A2A2A', borderRadius: 6, color: '#E0E0E0', padding: '8px 10px', fontSize: 14, minWidth: 220 }

export default function SettingsPage() {
  const p = useProgress()
  const { user, setUser } = useUser()
  const [name, setName] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const s = p.settings

  const flash = (msg: string) => { setSaved(msg); setTimeout(() => setSaved(null), 2500) }

  async function setLeaderboard(on: boolean) {
    p.setSettings({ showOnLeaderboard: on })
    if (DEMO_MODE) { flash('Saved on this device (leaderboard needs sign-in)'); return }
    const res = await fetch('/api/leaderboard/opt-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ show: on, displayName: s.displayName }) })
    flash(res.ok ? 'Saved' : 'Saved on this device; the server could not be updated')
  }

  return (
    <Page testId="settings" title="Settings" intro="Preferences are saved in this browser. Nothing here changes your past results.">
      {saved && <div role="status" data-testid="settings-saved" style={{ ...body, color: GOLD, marginTop: 12 }}>{saved}</div>}

      <Section title="Profile">
        <div style={card}>
          <div style={row}>
            <div><div style={label}>Display name</div><div style={{ ...body, fontSize: 12, color: MUTED }}>Shown on your dashboard and, if you opt in, the leaderboard.</div></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input data-testid="display-name" maxLength={40} style={input} value={name ?? s.displayName} placeholder={user?.firstName ?? 'Your name'} onChange={e => setName(e.target.value)} />
              <button style={button} onClick={() => { p.setSettings({ displayName: (name ?? s.displayName).trim() }); setName(null); flash('Saved') }}>Save</button>
            </div>
          </div>
          <div style={row}>
            <div><div style={label}>Knowledge level</div><div style={{ ...body, fontSize: 12, color: MUTED }}>Used for recommendations.</div></div>
            <select data-testid="knowledge-level" style={input} value={user?.stats?.knowledgeLevel ?? ''} onChange={e => { const u = setKnowledgeLevel(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced'); if (u) setUser(u); flash(u ? 'Saved' : 'Sign in or finish onboarding first') }}>
              <option value="" disabled>Choose…</option>
              <option>Beginner</option><option>Intermediate</option><option>Advanced</option>
            </select>
          </div>
        </div>
      </Section>

      <Section title="Trading room">
        <div style={card}>
          <div style={row}>
            <div><div style={label}>Default speed</div><div style={{ ...body, fontSize: 12, color: MUTED }}>How fast the simulated clock runs when a session starts.</div></div>
            <div style={{ display: 'flex', gap: 6 }}>
              {([1, 5, 10] as const).map(v => (
                <button key={v} data-testid={`speed-${v}`} onClick={() => { p.setSettings({ defaultSpeed: v }); flash('Saved') }} style={{ ...button, background: s.defaultSpeed === v ? GOLD : 'transparent', color: s.defaultSpeed === v ? '#000' : GOLD }}>{v}×</button>
              ))}
            </div>
          </div>
          <Toggle id="director" title="Director agent" hint="Adds clearly labelled pressure moments aimed at your weakest habit." on={s.directorEnabled} onChange={v => { p.setSettings({ directorEnabled: v }); flash('Saved') }} />
          <Toggle id="motion" title="Reduce motion" hint="Fewer animations." on={s.reduceMotion} onChange={v => { p.setSettings({ reduceMotion: v }); flash('Saved') }} />
        </div>
      </Section>

      <Section title="Leaderboard">
        <div style={card}>
          <Toggle id="leaderboard" title="Show me on the leaderboard" hint={DEMO_MODE ? 'Needs a signed-in account (this is demo mode).' : 'Off by default. Only your display name and best results are shown.'} on={s.showOnLeaderboard} onChange={v => void setLeaderboard(v)} />
        </div>
      </Section>

      <Section title="Your data">
        <div style={card}>
          <p style={{ ...body, marginTop: 0 }}>Delete everything this browser has stored about your practice: sessions, streak, cases read, drills and settings. Server copies (when signed in) are not affected.</p>
          {!confirmReset ? (
            <button data-testid="reset-start" style={{ ...button, borderColor: RED, color: RED }} onClick={() => setConfirmReset(true)}>Delete local data…</button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ ...body, color: RED }}>This cannot be undone.</span>
              <button data-testid="reset-confirm" style={{ ...button, background: RED, color: '#000', borderColor: RED }} onClick={() => { p.resetAll(); setConfirmReset(false); flash('Local data deleted') }}>Delete</button>
              <button style={button} onClick={() => setConfirmReset(false)}>Cancel</button>
            </div>
          )}
        </div>
      </Section>
    </Page>
  )
}

function Toggle({ id, title, hint, on, onChange }: { id: string; title: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={row}>
      <div><div style={label}>{title}</div><div style={{ ...body, fontSize: 12, color: MUTED }}>{hint}</div></div>
      <button role="switch" aria-checked={on} data-testid={`toggle-${id}`} onClick={() => onChange(!on)} style={{
        width: 46, height: 24, borderRadius: 12, border: `1px solid ${on ? GOLD : '#333'}`, background: on ? GOLD : '#151515', position: 'relative', cursor: 'pointer',
      }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 24 : 2, width: 18, height: 18, borderRadius: 9, background: on ? '#000' : '#666', transition: 'left 0.15s' }} />
      </button>
    </div>
  )
}
