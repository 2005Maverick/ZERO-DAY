'use client'

// "How others did" (Feb user-flow, results screen): where your return on a day
// sits among everyone's full-day sessions, from an anonymous aggregate that the
// database only releases once 5+ sessions exist. Written by Claude (2026-12-04).

import { useEffect, useState } from 'react'
import { card, label, body, GOLD, MUTED } from './ui'
import { percentileBand, type Outcomes } from '@/lib/community/leaderboard'

export function HowOthersDid({ scenarioId, myReturnPct }: { scenarioId: string; myReturnPct: number | null }) {
  const [o, setO] = useState<Outcomes | 'demo' | 'signed-out' | 'error' | null>(null)
  useEffect(() => {
    let cancel = false
    fetch(`/api/scenario-outcomes?scenario=${encodeURIComponent(scenarioId)}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}))
        if (cancel) return
        setO(j.error === 'demo_mode' ? 'demo' : r.status === 401 ? 'signed-out' : r.ok && j.success ? j.data : 'error')
      })
      .catch(() => { if (!cancel) setO('error') })
    return () => { cancel = true }
  }, [scenarioId])

  let content: React.ReactNode = <p style={{ ...body, margin: 0 }}>Loading…</p>
  if (o === 'demo') content = <p style={{ ...body, margin: 0 }}>Comparing with other players needs the shared database (not used in demo mode).</p>
  else if (o === 'signed-out') content = <p style={{ ...body, margin: 0 }}>Sign in to compare with other players.</p>
  else if (o === 'error') content = <p style={{ ...body, margin: 0 }}>The comparison is unavailable right now.</p>
  else if (o && o.p50 === null) content = <p style={{ ...body, margin: 0 }}>{o.n} full-day session{o.n === 1 ? '' : 's'} so far. The comparison appears once there are 5, so no single player&apos;s result can be read from it.</p>
  else if (o) {
    const band = myReturnPct === null ? null : percentileBand(myReturnPct, o)
    content = (
      <>
        <p style={{ ...body, margin: 0 }}>Across {o.n} full-day sessions the median return was <b style={{ color: GOLD }}>{o.p50}%</b> (middle half: {o.p25}% to {o.p75}%). {o.beatHoldPct}% beat buy-and-hold; average discipline {o.avgDiscipline}/100.</p>
        {band && <p style={{ ...body, margin: '8px 0 0' }}>Your {myReturnPct}% puts you <b style={{ color: GOLD }}>{band}</b>.</p>}
      </>
    )
  }
  return (
    <div style={card} data-testid="how-others-did">
      <div style={{ ...label, marginBottom: 8 }}>How others did</div>
      {content}
      <div style={{ ...label, color: MUTED, marginTop: 8, fontSize: 9 }}>Anonymous aggregate · full-day sessions only</div>
    </div>
  )
}
