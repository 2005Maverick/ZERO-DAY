'use client'

// Leaderboard, set as an exchange quote board. Global rankings come from the database
// (opt-in only, migration 20261204093000) and need sign-in. Ranked by the best gap to
// buy-and-hold on full-day sessions, so it rewards beating the market on the same day,
// not a lucky up-day. The player's own bests on this device are always shown.
// Written by Claude (2026-12-04); redesigned 2026-12-06.

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Desk, Headline, Rule, kicker, small, prose, linkStyle, actionStyle, tone, signedPct, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, PAPER_EDGE, UP, DOWN } from '@/components/app/desk'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { useProgress } from '@/lib/progress/use-progress'
import type { LeaderboardRow } from '@/lib/community/leaderboard'

type Load = { state: 'loading' } | { state: 'demo' } | { state: 'signed-out' } | { state: 'error'; msg: string } | { state: 'ok'; rows: LeaderboardRow[] }

const COLS = '64px minmax(140px, 1.6fr) 90px 1.1fr 1fr 110px'
const CSS = `
.zd-board-row { display: grid; grid-template-columns: ${COLS}; align-items: center; gap: 12px; padding: 14px 20px; }
.zd-board-row + .zd-board-row { border-top: 1px solid rgba(255,184,48,0.08); }
.zd-chip { transition: color .15s, border-color .15s; }
.zd-chip:hover { color: ${INK} !important; }
@media (max-width: 760px) {
  .zd-board-row { grid-template-columns: 44px 1fr 1fr; }
  .zd-board-row > .zd-hide { display: none; }
}
`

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
    <Desk testId="leaderboard">
      <style>{CSS}</style>
      <div style={kicker}>The Board · opt-in only</div>
      <Headline lead="Who beat the market" turn="on the same day." size={52} style={{ marginTop: 12 }} />
      <p style={{ ...prose, maxWidth: 720, marginTop: 14 }}>
        Ranked by the best gap to buy-and-hold on a full trading day. A rising market lifts everyone; this board only counts what you did better than holding.
      </p>

      {/* day selector */}
      <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 26 }}>
        {[['', 'ALL', 'All days'], ...Object.entries(SCENARIOS).map(([id, s]) => [id, id, s.title])].map(([id, code, title]) => {
          const on = scenario === id
          return (
            <button key={id} role="tab" aria-selected={on} className="zd-chip" data-testid={`lb-filter-${id || 'all'}`} onClick={() => setScenario(id)} title={title} style={{
              padding: '8px 12px', cursor: 'pointer', background: on ? 'rgba(220,38,38,0.12)' : 'transparent',
              border: `1px solid ${on ? CRIMSON : PAPER_EDGE}`, borderRadius: 2, color: on ? INK : INK_FAINT, textAlign: 'left',
            }}>
              <div style={{ fontFamily: F.mono, fontSize: 11, letterSpacing: '0.14em' }}>{code}</div>
              <div style={{ fontFamily: F.serif, fontSize: 13, marginTop: 2, color: on ? INK_SOFT : INK_FAINT }}>{title}</div>
            </button>
          )
        })}
      </div>

      {/* the board */}
      <section data-testid="lb-global" style={{
        marginTop: 22, background: 'linear-gradient(180deg, #0B0806, #050403)', border: `1px solid ${PAPER_EDGE}`, borderRadius: 4,
        boxShadow: 'inset 0 0 60px rgba(0,0,0,0.8), 0 24px 60px -30px rgba(220,38,38,0.25)', overflow: 'hidden',
      }}>
        <div className="zd-board-row" style={{ ...small, background: 'rgba(220,38,38,0.08)', borderBottom: `1px solid ${CRIMSON}44`, color: INK_SOFT }}>
          <span>Rank</span><span>Trader</span><span className="zd-hide">Sessions</span><span>Best vs hold</span><span className="zd-hide">Its return</span><span className="zd-hide">Discipline</span>
        </div>
        <BoardBody load={load} />
      </section>
      <p style={{ ...small, marginTop: 10, textTransform: 'none', letterSpacing: '0.04em', fontSize: 12 }}>
        Post your mark: <Link href="/settings" style={linkStyle}>Settings → Show me on the leaderboard</Link>. Only your display name and best results are shown.
      </p>

      {/* own bests */}
      <section data-testid="lb-mine" style={{ marginTop: 48 }}>
        <Rule label="Your marks on this device" />
        {myBests.length === 0 ? (
          <p style={{ ...prose, fontSize: 16, color: INK_FAINT, marginTop: 14 }}>Play a day to the closing bell to set your first mark.</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, marginTop: 16 }}>
            {myBests.map(b => (
              <div key={b.id} style={{ border: `1px solid ${PAPER_EDGE}`, borderRadius: 3, padding: '16px 18px', background: 'rgba(255,184,48,0.025)' }}>
                <div style={{ ...small, color: AMBER }}>{b.id} · {b.n} full day{b.n === 1 ? '' : 's'}</div>
                <div style={{ fontFamily: F.serif, fontSize: 17, fontWeight: 600, color: INK, marginTop: 4 }}>{SCENARIOS[b.id].title}</div>
                <div style={{ fontFamily: F.display, fontSize: 40, lineHeight: 1, marginTop: 10, color: tone(b.vs) }}>{b.vs > 0 ? '+' : ''}{b.vs}<span style={{ fontSize: 16, marginLeft: 4 }}>pts</span></div>
                <div style={{ ...small, marginTop: 6 }}>vs buy-and-hold · return <span style={{ color: tone(b.ret) }}>{signedPct(b.ret)}</span></div>
              </div>
            ))}
          </div>
        )}
      </section>
    </Desk>
  )
}

function BoardBody({ load }: { load: Load }) {
  const message = (text: React.ReactNode, action?: React.ReactNode) => (
    <div style={{ position: 'relative' }}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="zd-board-row" style={{ fontFamily: F.mono, color: '#2A2118' }}>
          <span style={{ fontFamily: F.display, fontSize: 28 }}>{i + 1}</span><span>— — — — —</span><span className="zd-hide">—</span><span>— —</span><span className="zd-hide">—</span><span className="zd-hide">—</span>
        </div>
      ))}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'radial-gradient(ellipse at center, rgba(5,4,3,0.92), rgba(5,4,3,0.55))', textAlign: 'center', padding: 20 }}>
        <div style={{ fontFamily: F.mono, fontSize: 13, letterSpacing: '0.2em', textTransform: 'uppercase', color: AMBER, textShadow: `0 0 12px ${AMBER}66` }}>{text}</div>
        {action}
      </div>
    </div>
  )
  if (load.state === 'loading') return message('Fetching quotes…')
  if (load.state === 'demo') return message('Demo mode: the shared board needs the live site', <span style={{ ...prose, fontSize: 15 }}>Your own marks are below.</span>)
  if (load.state === 'signed-out') return message('Sign in to see the board', <Link href="/login?next=/leaderboard" style={actionStyle('primary')}>Sign in</Link>)
  if (load.state === 'error') return message(<span style={{ color: DOWN }}>Board offline ({load.msg})</span>)
  if (load.rows.length === 0) return message('Awaiting the first mark', <Link href="/settings" style={actionStyle('primary')}>Be the first</Link>)
  return (
    <>
      {load.rows.map(r => (
        <div key={`${r.rank}-${r.displayName}`} className="zd-board-row" style={{
          background: r.isMe ? 'rgba(255,184,48,0.07)' : undefined, boxShadow: r.isMe ? `inset 3px 0 0 ${AMBER}` : undefined,
        }}>
          <span style={{ fontFamily: F.display, fontSize: 30, color: r.rank <= 3 ? AMBER : INK_SOFT, lineHeight: 1 }}>{r.rank}</span>
          <span style={{ fontFamily: F.mono, fontSize: 14, letterSpacing: '0.08em', textTransform: 'uppercase', color: r.isMe ? AMBER : INK }}>{r.displayName}{r.isMe ? ' · you' : ''}</span>
          <span className="zd-hide" style={{ fontFamily: F.mono, color: INK_SOFT }}>{r.sessions}</span>
          <span style={{ fontFamily: F.mono, fontSize: 18, color: r.bestVsHoldPts > 0 ? UP : r.bestVsHoldPts < 0 ? DOWN : INK, textShadow: `0 0 10px ${r.bestVsHoldPts >= 0 ? UP : DOWN}44` }}>
            {r.bestVsHoldPts > 0 ? '▲' : r.bestVsHoldPts < 0 ? '▼' : '·'} {r.bestVsHoldPts > 0 ? '+' : ''}{r.bestVsHoldPts}
          </span>
          <span className="zd-hide" style={{ fontFamily: F.mono, color: tone(r.bestReturnPct) }}>{signedPct(r.bestReturnPct)}</span>
          <span className="zd-hide" style={{ fontFamily: F.mono, color: INK_SOFT }}>{r.avgDiscipline ?? '—'}</span>
        </div>
      ))}
    </>
  )
}
