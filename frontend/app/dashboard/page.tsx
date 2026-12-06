'use client'

// The home dashboard, set as a morning newspaper: "The Zero-Day Daily". The lead
// story is written from the player's latest session (lib/progress/front-page), the
// left column is their desk (level, streak, numbers), the right column the curriculum
// agent's picks, and the foot "the tape" of recent sessions. Everything comes from the
// progress record (lib/progress) and the scenario registry; nothing is invented.
// Written by Claude (2026-12-04); redesigned 2026-12-06.

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { Desk, Headline, Rule, Leader, Sheet, kicker, small, prose, linkStyle, actionStyle, tone, signedPct, signedPts, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, RULE, PAPER_EDGE } from '@/components/app/desk'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { loadResume } from '@/lib/session/resume'
import { clockAt } from '@/lib/engine/markets'
import { recommendNext } from '@/lib/curriculum'
import { frontPage } from '@/lib/progress/front-page'

const CSS = `
.zd-front { display: grid; grid-template-columns: 260px 1fr 280px; gap: 0; border-top: 3px double ${RULE}; }
.zd-front > * { padding: 26px 26px 8px; }
.zd-front > * + * { border-left: 1px solid ${RULE}; }
.zd-tape tr:hover td { background: rgba(232,223,200,0.03); }
.zd-index a:hover { color: ${CRIMSON} !important; }
@media (max-width: 980px) {
  .zd-front { grid-template-columns: 1fr; }
  .zd-front > * + * { border-left: 0; border-top: 1px solid ${RULE}; }
  .zd-front > .zd-lead { order: -1; }
}
`

export default function DashboardPage() {
  const p = useProgress()
  const { user } = useUser()
  const name = p.settings.displayName || user?.firstName || 'Trader'
  const [resumable, setResumable] = useState<{ id: string; minute: number }[]>([])
  const [today, setToday] = useState<string>('')

  useEffect(() => {
    const out: { id: string; minute: number }[] = []
    for (const id of Object.keys(SCENARIOS)) {
      const snap = loadResume(window.localStorage, id, Date.now())
      if (snap) out.push({ id, minute: snap.minute })
    }
    setResumable(out)
    setToday(new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
  }, [])

  const story = frontPage(p.sessions)
  const recent = [...p.sessions].reverse().slice(0, 6)
  const lvl = p.level
  const toNext = (p.xp - lvl.current) / Math.max(1, lvl.next - lvl.current)

  return (
    <Desk testId="dashboard">
      <style>{CSS}</style>

      {/* masthead */}
      <header style={{ textAlign: 'center', paddingBottom: 14 }}>
        <div style={{ ...small, display: 'flex', justifyContent: 'space-between', color: INK_FAINT }}>
          <span>Vol. I · No. {p.stats.sessions + 1}</span>
          <span>{today || ' '}</span>
          <span>Price: zero risk</span>
        </div>
        <div style={{ fontFamily: F.serif, fontWeight: 800, fontSize: 'clamp(44px, 7vw, 86px)', letterSpacing: '-0.03em', lineHeight: 1, margin: '14px 0 6px', color: INK }}>
          The Zero&#8209;Day <em style={{ color: CRIMSON, fontWeight: 600 }}>Daily</em>
        </div>
        <div style={{ ...small, color: INK_SOFT }}>Good morning, {name}. Every figure on this page comes from sessions you played.</div>
      </header>

      <section className="zd-front">
        {/* left: the desk */}
        <aside>
          <div style={kicker}>Your desk</div>
          <div data-testid="dash-level" style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontFamily: F.display, fontSize: 64, lineHeight: 0.9, color: INK }}>{lvl.level}</span>
              <span style={{ ...small }}>level · {p.xp} xp</span>
            </div>
            <Ruler value={toNext} />
            <div style={{ ...small, marginTop: 6 }}>{lvl.next - p.xp} xp to level {lvl.level + 1}</div>
          </div>
          <div style={{ marginTop: 18 }}>
            <Leader testId="dash-streak" label="Streak" value={`${p.streak} day${p.streak === 1 ? '' : 's'}`} color={p.streak ? AMBER : undefined} />
            <Leader testId="dash-sessions" label="Sessions" value={p.stats.sessions} />
            <Leader label="Avg discipline" value={p.stats.avgDiscipline === null ? '—' : `${p.stats.avgDiscipline}/100`} />
            <Leader label="Net return" value={p.stats.sessions ? signedPct(p.stats.totalReturnPct) : '—'} color={tone(p.stats.totalReturnPct)} />
          </div>
          <div style={{ ...small, marginTop: 20 }}>The last fortnight</div>
          <div data-testid="streak-calendar" style={{ display: 'grid', gridTemplateColumns: 'repeat(14, 1fr)', gap: 3, marginTop: 8 }}>
            {p.calendar.map(d => (
              <div key={d.day} title={`${d.day}${d.active ? ' · practised' : ''}`} style={{
                height: 22, borderRadius: 1, background: d.active ? AMBER : 'transparent',
                border: `1px solid ${d.active ? AMBER : PAPER_EDGE}`, boxShadow: d.active ? `0 0 10px ${AMBER}55` : 'none',
              }} />
            ))}
          </div>
        </aside>

        {/* centre: the lead story */}
        <article className="zd-lead">
          <div style={kicker}>{story.kicker}</div>
          <Headline lead={story.lead} turn={story.turn} size={44} style={{ marginTop: 12 }} />
          <p style={{ ...prose, marginTop: 14 }}>{story.deck}</p>
          {p.sessions.length > 0
            ? <Link href="/progress" style={linkStyle}>Read the full scorecard →</Link>
            : <Link href="/scenarios" style={actionStyle('primary')}>Choose your first day</Link>}

          <Sheet testId="daily-challenge" style={{ marginTop: 28, borderColor: `${CRIMSON}55`, position: 'relative' }}>
            <div style={{ ...kicker, color: AMBER }}>Order of the day</div>
            {p.challenge ? (
              <>
                <div style={{ fontFamily: F.serif, fontSize: 26, fontWeight: 600, marginTop: 8, color: INK }}>
                  {p.challenge.title}
                </div>
                <p style={{ ...prose, fontSize: 16, margin: '6px 0 14px' }}>{p.challenge.description}</p>
                {p.challenge.done
                  ? <Stamp>Filled</Stamp>
                  : <Link href={p.challenge.href} style={actionStyle('primary')}>Take the order</Link>}
              </>
            ) : <p style={prose}>Loading…</p>}
          </Sheet>

          {resumable.length > 0 && (
            <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {resumable.map(r => (
                <Link key={r.id} href={`/sim/${r.id}/live`} data-testid={`resume-${r.id}`} style={{ ...actionStyle('ghost'), borderColor: AMBER, color: AMBER }}>
                  Resume {SCENARIOS[r.id].title} at {clockAt(r.minute, SCENARIOS[r.id].market)}
                </Link>
              ))}
            </div>
          )}
        </article>

        {/* right: editor's picks */}
        <aside>
          <div style={kicker}>Editor&apos;s picks</div>
          <EditorsPicks />
        </aside>
      </section>

      {/* the tape */}
      <section style={{ marginTop: 40 }}>
        <Rule label="The tape" right={<Link href="/progress" style={{ color: INK_SOFT, textDecoration: 'none' }}>All sessions →</Link>} />
        {recent.length === 0 ? (
          <p style={{ ...prose, fontSize: 16, color: INK_FAINT, marginTop: 14 }}>Quiet tape. Play a day to the closing bell and it prints here.</p>
        ) : (
          <table className="zd-tape" data-testid="recent-sessions" style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontFamily: F.mono, fontSize: 13 }}>
            <thead>
              <tr style={{ ...small, textAlign: 'left' }}>
                {['Date', 'Day', 'Return', 'vs buy-and-hold', 'Discipline', 'Flags'].map(h => <th key={h} style={{ fontWeight: 400, padding: '8px 10px 8px 0' }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {recent.map(s => (
                <tr key={s.id} style={{ borderTop: `1px solid ${RULE}` }}>
                  <td style={{ padding: '11px 10px 11px 0', color: INK_FAINT }}>{new Date(s.ended_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</td>
                  <td style={{ color: INK, fontFamily: F.serif, fontSize: 15 }}>{SCENARIOS[s.result.scenarioId]?.title ?? s.result.scenarioId}</td>
                  <td style={{ color: tone(s.result.financial.returnPct) }}>{signedPct(s.result.financial.returnPct)}</td>
                  <td style={{ color: tone(s.result.vsBuyAndHoldPts) }}>{s.result.vsBuyAndHoldPts > 0 ? '▲' : s.result.vsBuyAndHoldPts < 0 ? '▼' : '·'} {signedPts(s.result.vsBuyAndHoldPts)}</td>
                  <td style={{ color: INK_SOFT }}>{s.result.behaviour.disciplineScore ?? '—'}</td>
                  <td style={{ color: s.result.behaviour.flaggedOrders ? CRIMSON : INK_FAINT }}>{s.result.behaviour.flaggedOrders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* inside this edition */}
      <nav className="zd-index" style={{ marginTop: 40 }}>
        <Rule label="Inside this edition" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0 32px', marginTop: 10 }}>
          {[
            ['/scenarios', 'Play a historic day', 2], ['/academy', 'The Academy', 3], ['/ledger', 'The Ledger', 4],
            ['/play/portfolio/covid-crash-day-zero', 'Portfolio mode', 5], ['/leaderboard', 'The Board', 6], ['/profile', 'Your record', 7], ['/lab', 'The Agent Lab', 8],
          ].map(([href, title, page]) => (
            <Link key={href as string} href={href as string} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '10px 0', color: INK_SOFT, textDecoration: 'none', fontFamily: F.serif, fontSize: 17, borderBottom: `1px dotted ${INK_FAINT}55` }}>
              <span>{title}</span><span style={{ ...small }}>p.{page}</span>
            </Link>
          ))}
        </div>
      </nav>
    </Desk>
  )
}

/** XP progress as a printed ruler: ticks every 10%, an amber fill. */
function Ruler({ value }: { value: number }) {
  const v = Math.max(0, Math.min(1, value))
  return (
    <div style={{ position: 'relative', height: 16, marginTop: 10 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, background: INK_FAINT }} />
      {Array.from({ length: 11 }, (_, i) => (
        <div key={i} style={{ position: 'absolute', bottom: 0, left: `${i * 10}%`, width: 1, height: i % 5 === 0 ? 10 : 5, background: INK_FAINT }} />
      ))}
      <div style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: `${v * 100}%`, background: AMBER, boxShadow: `0 0 10px ${AMBER}88` }} />
    </div>
  )
}

function Stamp({ children }: { children: string }) {
  return (
    <span style={{
      display: 'inline-block', transform: 'rotate(-6deg)', border: `2px solid ${CRIMSON}`, color: CRIMSON, padding: '4px 14px',
      fontFamily: F.display, fontSize: 22, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.9,
    }}>{children}</span>
  )
}

function EditorsPicks() {
  const p = useProgress()
  const recs = useMemo(() => recommendNext({
    sessions: p.sessions.map(s => ({
      scenarioId: s.result.scenarioId, endedAt: s.ended_at, returnPct: s.result.financial.returnPct,
      flags: { ...(s.result.behaviour.events as Record<string, number>) },
    })),
    completedDrills: p.data.drillsDone,
  }), [p.sessions, p.data.drillsDone])

  if (recs.length === 0) return <p style={{ ...prose, fontSize: 15, color: INK_FAINT, marginTop: 12 }}>Play a session and the curriculum agent picks what to practise next.</p>
  return (
    <div style={{ marginTop: 6 }}>
      {recs.slice(0, 3).map((r, i) => (
        <Link key={`${r.kind}:${r.id}`} href={r.href} data-testid="recommendation" style={{ display: 'block', textDecoration: 'none', padding: '14px 0', borderTop: i ? `1px solid ${RULE}` : 'none' }}>
          <div style={{ ...small, color: CRIMSON }}>{r.kind}</div>
          <div style={{ fontFamily: F.serif, fontSize: 19, fontWeight: 600, color: INK, marginTop: 4, lineHeight: 1.2 }}>{r.title.replace(/ \(drill\)$/, '')}</div>
          <p style={{ fontFamily: F.book, fontSize: 15, lineHeight: 1.45, color: INK_SOFT, margin: '6px 0 0' }}>{r.reason}</p>
        </Link>
      ))}
    </div>
  )
}
