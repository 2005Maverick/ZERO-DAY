'use client'

// Profile & achievements (Feb user-flow screen 9). All numbers are derived from
// the player's scored sessions and learning record (lib/progress); achievements
// show real progress toward each. Written by Claude (2026-12-04).

import Link from 'next/link'
import { Page, Stat, Grid, Section, Bar, card, label, body, link, GOLD, GREEN, MUTED, tone, signedPct } from '@/components/app/ui'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { PATTERN_LABELS } from '@/lib/monitor/templates'
import { SCENARIOS } from '@/lib/engine/scenarios'

export default function ProfilePage() {
  const p = useProgress()
  const { user } = useUser()
  const name = p.settings.displayName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Trader'
  const unlocked = p.achievements.filter(a => a.unlocked).length
  const flagRows = Object.entries(p.stats.flags).sort((a, b) => b[1] - a[1])
  const totalFlags = flagRows.reduce((a, [, n]) => a + n, 0)

  return (
    <Page testId="profile" title={name} intro={<>Level {p.level.level} · {p.xp} XP · {user?.stats?.knowledgeLevel ?? 'Knowledge level not set'} · <Link href="/settings" style={link}>Settings</Link></>}>
      <Grid>
        <Stat testId="profile-sessions" name="Sessions" value={p.stats.sessions} />
        <Stat name="Best return" value={signedPct(p.stats.bestReturnPct)} color={tone(p.stats.bestReturnPct)} />
        <Stat name="Profitable sessions" value={p.stats.profitableSessionPct === null ? '—' : `${p.stats.profitableSessionPct}%`} />
        <Stat name="Beat buy-and-hold" value={p.stats.beatMarketPct === null ? '—' : `${p.stats.beatMarketPct}%`} />
        <Stat name="Avg discipline" value={p.stats.avgDiscipline === null ? '—' : `${p.stats.avgDiscipline}/100`} color={GOLD} />
        <Stat name="Streak" value={`${p.streak} day${p.streak === 1 ? '' : 's'}`} />
        <Stat name="Cases read" value={p.data.casesRead.length} />
        <Stat name="Drills passed" value={p.data.drillsDone.length} />
      </Grid>

      <Section title={`Achievements · ${unlocked} of ${p.achievements.length}`}>
        <Grid min={240}>
          {p.achievements.map(a => (
            <div key={a.id} style={{ ...card, borderColor: a.unlocked ? GOLD : '#1F1F1F' }} data-testid={`achievement-${a.id}`} data-unlocked={a.unlocked}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: 17, color: a.unlocked ? GOLD : '#E0E0E0' }}>{a.title}</div>
                <span style={{ ...label, color: a.unlocked ? GREEN : MUTED }}>{a.unlocked ? 'Unlocked' : `${Math.round(a.progress * 100)}%`}</span>
              </div>
              <p style={{ ...body, fontSize: 13, margin: '6px 0 10px' }}>{a.description}</p>
              <Bar value={a.progress} color={a.unlocked ? GREEN : GOLD} />
            </div>
          ))}
        </Grid>
      </Section>

      <Section title="Your habits (all sessions)">
        <div style={{ ...card, marginTop: 10 }}>
          {totalFlags === 0 ? (
            <p style={{ ...body, margin: 0 }}>No risky patterns flagged yet{p.stats.sessions ? ' — keep it up.' : '. Play a session to see your habits.'}</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', ...body, fontSize: 13 }}>
              <tbody>
                {flagRows.map(([k, n]) => (
                  <tr key={k} style={{ borderTop: '1px solid #161616' }}>
                    <td style={{ padding: '6px 0', color: n ? '#E0E0E0' : MUTED }}>{PATTERN_LABELS[k] ?? k}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-jetbrains), monospace', color: n ? GOLD : MUTED }}>{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Section>

      <Section title="Days played">
        <p style={{ ...body, marginTop: 10 }}>
          {p.stats.scenariosPlayed.length === 0 ? 'None yet.' : p.stats.scenariosPlayed.map(id => SCENARIOS[id]?.title ?? id).join(' · ')}
        </p>
      </Section>
    </Page>
  )
}
