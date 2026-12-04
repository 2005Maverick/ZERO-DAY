'use client'

// "Recommended next": the Curriculum agent's picks (lib/curriculum, Way 7) from
// the player's scored sessions and finished drills. Written by Claude (2026-12-04).

import Link from 'next/link'
import { useMemo } from 'react'
import { recommendNext } from '@/lib/curriculum'
import type { SessionRecord } from '@/lib/progress/store'
import { card, label, body, link, Grid } from './ui'

export function Recommendations({ sessions, completedDrills }: { sessions: readonly SessionRecord[]; completedDrills: string[] }) {
  const recs = useMemo(() => recommendNext({
    sessions: sessions.map(s => ({
      scenarioId: s.result.scenarioId, endedAt: s.ended_at, returnPct: s.result.financial.returnPct,
      flags: { ...(s.result.behaviour.events as Record<string, number>) },
    })),
    completedDrills,
  }), [sessions, completedDrills])

  if (recs.length === 0) return <div style={{ ...card, marginTop: 10 }}><p style={{ ...body, margin: 0 }}>Play a session and the curriculum agent will suggest what to practise next.</p></div>
  return (
    <Grid min={240}>
      {recs.slice(0, 3).map(r => (
        <div key={`${r.kind}:${r.id}`} style={card} data-testid="recommendation">
          <div style={label}>{r.kind}</div>
          <div style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: 18, marginTop: 6 }}>{r.title}</div>
          <p style={{ ...body, fontSize: 13, margin: '6px 0 10px' }}>{r.reason}</p>
          <Link href={r.href} style={link}>Open →</Link>
        </div>
      ))}
    </Grid>
  )
}
