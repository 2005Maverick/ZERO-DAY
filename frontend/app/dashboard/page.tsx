'use client'

// The home dashboard (Feb user-flow screen 4). /dashboard used to redirect to
// /ledger. Everything here comes from the player's progress record (lib/progress)
// and the scenario registry: level, streak calendar, today's challenge, a saved
// session to resume, recommended next steps and recent sessions.
// Written by Claude (2026-12-04).

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Page, Stat, Grid, Section, Bar, card, label, body, link, button, GOLD, MUTED, GREEN, tone, signedPct } from '@/components/app/ui'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { loadResume } from '@/lib/session/resume'
import { clockAt } from '@/lib/engine/markets'
import { Recommendations } from '@/components/app/recommendations'

export default function DashboardPage() {
  const p = useProgress()
  const { user } = useUser()
  const name = p.settings.displayName || user?.firstName || 'Trader'
  const [resumable, setResumable] = useState<{ id: string; minute: number }[]>([])

  useEffect(() => {
    const out: { id: string; minute: number }[] = []
    for (const id of Object.keys(SCENARIOS)) {
      const snap = loadResume(window.localStorage, id, Date.now())
      if (snap) out.push({ id, minute: snap.minute })
    }
    setResumable(out)
  }, [])

  const recent = [...p.sessions].reverse().slice(0, 5)
  const lvl = p.level

  return (
    <Page testId="dashboard" title={`Welcome back, ${name}`} intro="Your practice at a glance. Every number below comes from sessions you actually played.">
      <Grid>
        <Stat testId="dash-level" name="Level" value={<>{lvl.level} <span style={{ fontSize: 12, color: MUTED }}>{p.xp} XP</span></>} />
        <Stat testId="dash-streak" name="Streak" value={`${p.streak} day${p.streak === 1 ? '' : 's'}`} color={p.streak ? GOLD : undefined} />
        <Stat testId="dash-sessions" name="Sessions" value={p.stats.sessions} />
        <Stat name="Avg discipline" value={p.stats.avgDiscipline === null ? '—' : `${p.stats.avgDiscipline}/100`} color={GOLD} />
        <Stat name="Net return" value={p.stats.sessions ? signedPct(p.stats.totalReturnPct) : '—'} color={tone(p.stats.totalReturnPct)} />
      </Grid>
      <div style={{ marginTop: 10 }}>
        <Bar value={(p.xp - lvl.current) / (lvl.next - lvl.current)} />
        <div style={{ ...label, marginTop: 6 }}>{lvl.next - p.xp} XP to level {lvl.level + 1}</div>
      </div>

      <Grid min={320} style={{ marginTop: 24 }}>
        <div style={card} data-testid="daily-challenge">
          <div style={label}>Today&apos;s challenge</div>
          {p.challenge ? (
            <>
              <div style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: 20, marginTop: 6 }}>
                {p.challenge.title} {p.challenge.done && <span style={{ color: GREEN, fontSize: 14 }}>✓ done</span>}
              </div>
              <p style={{ ...body, margin: '6px 0 10px' }}>{p.challenge.description}</p>
              {!p.challenge.done && <Link href={p.challenge.href} style={link}>Go →</Link>}
            </>
          ) : <p style={body}>Loading…</p>}
          <div style={{ ...label, marginTop: 16 }}>Last 14 days</div>
          <div data-testid="streak-calendar" style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            {p.calendar.map(d => (
              <div key={d.day} title={`${d.day}${d.active ? ' — practised' : ''}`} style={{
                width: 18, height: 18, borderRadius: 4, background: d.active ? GOLD : '#1A1A1A', border: '1px solid #262626',
              }} />
            ))}
          </div>
        </div>

        <div style={card}>
          <div style={label}>Quick actions</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
            {resumable.map(r => (
              <Link key={r.id} href={`/sim/${r.id}/live`} style={{ ...button, textDecoration: 'none', borderColor: GREEN, color: GREEN }} data-testid={`resume-${r.id}`}>
                Resume {r.id} at {clockAt(r.minute, SCENARIOS[r.id].market)}
              </Link>
            ))}
            <Link href="/scenarios" style={{ ...button, textDecoration: 'none' }}>Play a day</Link>
            <Link href="/academy" style={{ ...button, textDecoration: 'none' }}>Learn</Link>
            <Link href="/ledger" style={{ ...button, textDecoration: 'none' }}>Ledger</Link>
            <Link href="/play/portfolio/covid-crash-day-zero" style={{ ...button, textDecoration: 'none' }}>Portfolio mode</Link>
            <Link href="/profile" style={{ ...button, textDecoration: 'none' }}>Profile</Link>
          </div>
        </div>
      </Grid>

      <Section title="Recommended next">
        <Recommendations sessions={p.sessions} completedDrills={p.data.drillsDone} />
      </Section>

      <Section title="Recent sessions" right={<Link href="/progress" style={link}>All progress →</Link>}>
        {recent.length === 0 ? (
          <div style={{ ...card, marginTop: 10 }}><p style={{ ...body, margin: 0 }}>No sessions yet. Play a day to the closing bell and it appears here.</p></div>
        ) : (
          <table data-testid="recent-sessions" style={{ width: '100%', marginTop: 10, borderCollapse: 'collapse', ...body, fontSize: 13 }}>
            <thead><tr style={{ ...label, textAlign: 'left' }}><th>Day</th><th>When</th><th>Return</th><th>vs buy-and-hold</th><th>Discipline</th><th>Flags</th></tr></thead>
            <tbody>
              {recent.map(s => (
                <tr key={s.id} style={{ borderTop: '1px solid #161616' }}>
                  <td style={{ padding: '7px 0' }}>{SCENARIOS[s.result.scenarioId]?.title ?? s.result.scenarioId}</td>
                  <td>{new Date(s.ended_at).toLocaleDateString()}</td>
                  <td style={{ color: tone(s.result.financial.returnPct) }}>{signedPct(s.result.financial.returnPct)}</td>
                  <td style={{ color: tone(s.result.vsBuyAndHoldPts) }}>{s.result.vsBuyAndHoldPts > 0 ? '+' : ''}{s.result.vsBuyAndHoldPts} pts</td>
                  <td>{s.result.behaviour.disciplineScore ?? '—'}</td>
                  <td>{s.result.behaviour.flaggedOrders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </Page>
  )
}
