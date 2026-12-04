'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Compass, Crosshair } from 'lucide-react'
import type { TraceEvent } from '@/lib/behavior/types'
import { recommendNext, type Recommendation } from '@/lib/curriculum'
import { TARGET_LABELS, type DirectorPlan } from '@/lib/director'
import { directorEnabled, readLastPlan, setDirectorEnabled } from '@/lib/director/storage'
import { readHistory } from '@/lib/player/history'

// Debrief panels for the Director and the Curriculum agent (ADR-017).
// Written by Claude (2026-12-04).

function Panel({ icon, label, color, children }: { icon: React.ReactNode; label: string; color: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: '24px 28px', background: 'linear-gradient(160deg, #0D0D0D 0%, #060606 100%)', border: `1px solid ${color}33`, borderRadius: '10px', marginBottom: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
        <span style={{ color }}>{icon}</span>
        <span style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '10px', fontWeight: 800, color, letterSpacing: '0.24em', textTransform: 'uppercase' }}>{label}</span>
        <div style={{ flex: 1, height: '1px', background: `linear-gradient(90deg, ${color}33, transparent)` }}/>
      </div>
      {children}
    </div>
  )
}

const body: React.CSSProperties = { fontFamily: 'var(--font-inter), sans-serif', fontSize: '13px', color: '#B0B0B0', lineHeight: 1.6, margin: 0 }

/** "The Director targeted: panic selling", what it did, and the on/off switch. */
export function DirectorPanel({ scenarioId, clock }: { scenarioId: string; clock: (minute: number) => string }) {
  const [plan, setPlan] = useState<DirectorPlan | null>(null)
  const [enabled, setEnabled] = useState(true)
  useEffect(() => {
    const p = readLastPlan()
    setPlan(p && p.scenarioId === scenarioId ? p : null)
    setEnabled(directorEnabled())
  }, [scenarioId])

  function toggle() {
    setDirectorEnabled(!enabled)
    setEnabled(!enabled)
  }

  return (
    <Panel icon={<Crosshair size={11}/>} label="The Director" color="#A855F7">
      {plan?.target ? (
        <>
          <p style={{ ...body, color: '#E0E0E0', fontSize: '15px' }}>The Director targeted: <strong>{TARGET_LABELS[plan.target]}</strong></p>
          <p style={{ ...body, marginTop: '6px' }}>{plan.basis}</p>
          <ul style={{ ...body, marginTop: '10px', paddingLeft: '18px' }}>
            {plan.items.map((item, i) => (
              <li key={i}>
                {clock(item.minute)}: {item.kind === 'pause' ? 'a coaching pause' : <>an <em>illustrative</em> pressure post (invented, not a real headline): {item.text}</>}
              </li>
            ))}
          </ul>
          <p style={{ ...body, marginTop: '8px', fontSize: '11px', color: '#707070' }}>
            Prices and real headlines were not changed. The plan was recorded in your session log (plan {plan.planId}).
          </p>
        </>
      ) : (
        <p style={body}>{plan?.basis ?? 'The Director did not run in this session.'}</p>
      )}
      <button onClick={toggle} aria-pressed={enabled} style={{
        marginTop: '14px', padding: '7px 12px', background: 'transparent', border: '1px solid #A855F766', borderRadius: '6px',
        color: '#D0D0D0', fontFamily: 'var(--font-inter), sans-serif', fontSize: '11px', cursor: 'pointer',
      }}>
        Director for next session: {enabled ? 'ON (click to switch off)' : 'OFF (click to switch on)'}
      </button>
    </Panel>
  )
}

/** The Curriculum agent's picks, from the local session history and completed drills. */
export function CurriculumPanel({ events }: { events: TraceEvent[] }) {
  const [recs, setRecs] = useState<Recommendation[] | null>(null)
  useEffect(() => {
    const sessions = readHistory().map(({ scenarioId, endedAt, returnPct, flags }) => ({ scenarioId, endedAt, returnPct, flags }))
    const completedDrills = events
      .filter(e => e.kind === 'game_completed' && e.data?.passed)
      .map(e => String(e.data?.gameSlug ?? ''))
      .filter(Boolean)
    setRecs(recommendNext({ sessions, completedDrills }))
  }, [events])

  return (
    <Panel icon={<Compass size={11}/>} label="Next Steps · Curriculum" color="#10B981">
      {!recs ? <p style={body}>Choosing your next steps…</p> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '10px' }}>
          {recs.map(r => (
            <Link key={`${r.kind}:${r.id}`} href={r.href} style={{
              display: 'block', padding: '12px 14px', textDecoration: 'none',
              background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.30)', borderLeft: '3px solid #10B981', borderRadius: '6px',
            }}>
              <div style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '8px', fontWeight: 800, color: '#10B981', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '4px' }}>{r.kind}</div>
              <div style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '13px', fontWeight: 700, color: '#E0E0E0' }}>{r.title}</div>
              <div style={{ ...body, fontSize: '11px', marginTop: '4px' }}>{r.reason}</div>
            </Link>
          ))}
        </div>
      )}
    </Panel>
  )
}
