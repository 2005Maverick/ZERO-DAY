'use client'

// Leaderboard (Feb user-flow screen 10). Global rankings come from the database
// (opt-in only, migration 20261204093000) and need sign-in. Ranked by the best
// gap to buy-and-hold on full-day sessions, so it rewards beating the market on
// the same day, not just a lucky up-day. Your own bests on this device are always
// shown. Written by Claude (2026-12-04).

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Page, Section, card, label, body, link, GOLD, MUTED, tone, signedPct } from '@/components/app/ui'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { useProgress } from '@/lib/progress/use-progress'
import type { LeaderboardRow } from '@/lib/community/leaderboard'

type Load = { state: 'loading' } | { state: 'demo' } | { state: 'signed-out' } | { state: 'error'; msg: string } | { state: 'ok'; rows: LeaderboardRow[] }

export default function LeaderboardPage() {
  const [scenario, setScenario] = useState<string>('')
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const p = useProgress()

  useEffect(() => {
    let cancelled = false
    setLoad({ state: 'loading' })
    fetch(`/api/leaderboard${scenario ? `?scenario=${encodeURIComponent(scenario)}` : ''}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}))
        if (cancelled) return
        if (j.error === 'demo_mode') setLoad({ state: 'demo' })
        else if (r.status === 401) setLoad({ state: 'signed-out' })
        else if (!r.ok || !j.success) setLoad({ state: 'error', msg: j.error ?? `HTTP ${r.status}` })
        else setLoad({ state: 'ok', rows: j.data })
      })
      .catch(e => { if (!cancelled) setLoad({ state: 'error', msg: String(e) }) })
    return () => { cancelled = true }
  }, [scenario])

  const myBests = useMemo(() => Object.keys(SCENARIOS).map(id => {
    const mine = p.sessions.filter(s => s.result.scenarioId === id && s.result.reachedClose)
    if (!mine.length) return null
    const best = mine.reduce((a, b) => (b.result.vsBuyAndHoldPts > a.result.vsBuyAndHoldPts ? b : a))
    return { id, n: mine.length, vs: best.result.vsBuyAndHoldPts, ret: best.result.financial.returnPct }
  }).filter((x): x is NonNullable<typeof x> => !!x), [p.sessions])

  return (
    <Page testId="leaderboard" title="Leaderboard" intro="Ranked by the best gap to buy-and-hold on a full trading day: beating the market on the same day, not just catching a rising one. Only players who opt in appear.">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 20 }}>
        {[['', 'All days'], ...Object.entries(SCENARIOS).map(([id, s]) => [id, s.title])].map(([id, title]) => (
          <button key={id} data-testid={`lb-filter-${id || 'all'}`} onClick={() => setScenario(id)} style={{
            padding: '6px 12px', borderRadius: 16, cursor: 'pointer', fontSize: 12,
            border: `1px solid ${scenario === id ? GOLD : '#2A2A2A'}`, background: scenario === id ? 'rgba(212,160,77,0.12)' : 'transparent', color: scenario === id ? GOLD : '#BDBDBD',
          }}>{title}</button>
        ))}
      </div>

      <Section title="Global">
        <div style={{ ...card, marginTop: 10 }} data-testid="lb-global">
          {load.state === 'loading' && <p style={body}>Loading…</p>}
          {load.state === 'demo' && <p style={{ ...body, margin: 0 }}>The global leaderboard needs the shared database, which demo mode doesn&apos;t use. Sign in on the deployed site to see it. Your own bests are below.</p>}
          {load.state === 'signed-out' && <p style={{ ...body, margin: 0 }}>Sign in to see the leaderboard. <Link href="/login?next=/leaderboard" style={link}>Sign in →</Link></p>}
          {load.state === 'error' && <p style={{ ...body, margin: 0, color: '#E04A4A' }}>Couldn&apos;t load the leaderboard ({load.msg}).</p>}
          {load.state === 'ok' && (load.rows.length === 0 ? (
            <p style={{ ...body, margin: 0 }}>Nobody has opted in yet. <Link href="/settings" style={link}>Be the first →</Link></p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', ...body, fontSize: 13 }}>
              <thead><tr style={{ ...label, textAlign: 'left' }}><th>#</th><th>Trader</th><th>Sessions</th><th>Best vs buy-and-hold</th><th>Best return</th><th>Avg discipline</th></tr></thead>
              <tbody>
                {load.rows.map(r => (
                  <tr key={`${r.rank}-${r.displayName}`} style={{ borderTop: '1px solid #161616', color: r.isMe ? GOLD : undefined }}>
                    <td style={{ padding: '7px 0' }}>{r.rank}</td><td>{r.displayName}{r.isMe ? ' (you)' : ''}</td><td>{r.sessions}</td>
                    <td style={{ color: tone(r.bestVsHoldPts) }}>{r.bestVsHoldPts > 0 ? '+' : ''}{r.bestVsHoldPts} pts</td>
                    <td style={{ color: tone(r.bestReturnPct) }}>{signedPct(r.bestReturnPct)}</td><td>{r.avgDiscipline ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
          <p style={{ ...body, fontSize: 12, color: MUTED, marginBottom: 0 }}>Appear here: <Link href="/settings" style={link}>Settings → Show me on the leaderboard</Link>.</p>
        </div>
      </Section>

      <Section title="Your bests on this device">
        <div style={{ ...card, marginTop: 10 }} data-testid="lb-mine">
          {myBests.length === 0 ? <p style={{ ...body, margin: 0 }}>Play a day to the closing bell to set a best.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', ...body, fontSize: 13 }}>
              <thead><tr style={{ ...label, textAlign: 'left' }}><th>Day</th><th>Full-day sessions</th><th>Best vs buy-and-hold</th><th>Its return</th></tr></thead>
              <tbody>{myBests.map(b => (
                <tr key={b.id} style={{ borderTop: '1px solid #161616' }}>
                  <td style={{ padding: '7px 0' }}>{SCENARIOS[b.id].title}</td><td>{b.n}</td>
                  <td style={{ color: tone(b.vs) }}>{b.vs > 0 ? '+' : ''}{b.vs} pts</td><td style={{ color: tone(b.ret) }}>{signedPct(b.ret)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </Section>
    </Page>
  )
}
