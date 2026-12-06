'use client'

// Profile & achievements, set as a trader's record book: a seal and name plate, a
// two-page spread (service record on the left, marks against you as tally strokes on
// the right), achievements as ink stamps (stamped when earned, a dashed ring filling
// with progress when not), and the days played as ticket stubs. All numbers come from
// the player's scored sessions and learning record (lib/progress).
// Written by Claude (2026-12-04); redesigned 2026-12-06.

import Link from 'next/link'
import { Desk, Rule, Leader, Sheet, kicker, small, prose, linkStyle, tone, signedPct, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, RULE, PAPER_EDGE } from '@/components/app/desk'
import { useProgress } from '@/lib/progress/use-progress'
import { useUser } from '@/lib/contexts/user-context'
import { PATTERN_LABELS } from '@/lib/monitor/templates'
import { SCENARIOS } from '@/lib/engine/scenarios'

const CSS = `
.zd-spread { display: grid; grid-template-columns: 1fr 1fr; gap: 0; }
.zd-spread > *:first-child { border-right: 1px solid ${RULE}; padding-right: 32px; }
.zd-spread > *:last-child { padding-left: 32px; }
.zd-stamps { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 26px 18px; }
.zd-stub:hover { border-color: ${AMBER} !important; }
@media (max-width: 860px) {
  .zd-spread { grid-template-columns: 1fr; }
  .zd-spread > *:first-child { border-right: 0; padding-right: 0; border-bottom: 1px solid ${RULE}; padding-bottom: 20px; }
  .zd-spread > *:last-child { padding-left: 0; padding-top: 20px; }
}
`

export default function ProfilePage() {
  const p = useProgress()
  const { user } = useUser()
  const name = p.settings.displayName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Trader'
  const unlocked = p.achievements.filter(a => a.unlocked).length
  const flagRows = Object.keys(PATTERN_LABELS).map(k => [k, p.stats.flags[k] ?? 0] as const)
  const initials = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <Desk testId="profile" width={1100}>
      <style>{CSS}</style>

      {/* the cover */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 32, flexWrap: 'wrap' }}>
        <Seal initials={initials} />
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={kicker}>Trader&apos;s record · Level {p.level.level}</div>
          <h1 style={{ fontFamily: F.serif, fontWeight: 700, fontSize: 'clamp(40px, 6vw, 68px)', letterSpacing: '-0.02em', lineHeight: 1, margin: '10px 0 8px', color: INK }}>{name}</h1>
          <div style={{ ...small, color: INK_SOFT, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <span>{p.xp} xp</span>
            <span>{user?.stats?.knowledgeLevel ?? 'Knowledge level not set'}</span>
            <span>{unlocked} of {p.achievements.length} stamps</span>
            <Link href="/settings" style={{ ...linkStyle, fontFamily: F.mono }}>Edit in settings</Link>
          </div>
        </div>
      </header>

      {/* the spread */}
      <Sheet style={{ marginTop: 40, padding: '30px 34px' }}>
        <div className="zd-spread">
          <div>
            <div style={kicker}>Service record</div>
            <div style={{ marginTop: 10 }}>
              <Leader testId="profile-sessions" label="Sessions traded" value={p.stats.sessions} />
              <Leader label="Best return" value={signedPct(p.stats.bestReturnPct)} color={tone(p.stats.bestReturnPct)} />
              <Leader label="Profitable sessions" value={p.stats.profitableSessionPct === null ? '—' : `${p.stats.profitableSessionPct}%`} />
              <Leader label="Beat buy-and-hold" value={p.stats.beatMarketPct === null ? '—' : `${p.stats.beatMarketPct}%`} />
              <Leader label="Average discipline" value={p.stats.avgDiscipline === null ? '—' : `${p.stats.avgDiscipline}/100`} />
              <Leader label="Streak" value={`${p.streak} day${p.streak === 1 ? '' : 's'}`} color={p.streak ? AMBER : undefined} />
              <Leader label="Ledger cases read" value={p.data.casesRead.length} />
              <Leader label="Academy drills passed" value={p.data.drillsDone.length} />
            </div>
          </div>
          <div>
            <div style={kicker}>Marks against you</div>
            <p style={{ ...prose, fontSize: 15, margin: '10px 0 4px', color: INK_FAINT }}>Each stroke is one order the Monitor flagged, across every session.</p>
            {flagRows.map(([k, n]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: `1px solid ${RULE}` }}>
                <span style={{ fontFamily: F.book, fontSize: 17, color: n ? INK : INK_FAINT }}>{PATTERN_LABELS[k]}</span>
                {n ? <Tally n={n} /> : <span style={{ ...small, color: INK_FAINT }}>clean</span>}
              </div>
            ))}
          </div>
        </div>
      </Sheet>

      {/* stamps */}
      <section style={{ marginTop: 48 }}>
        <Rule label={`Stamps · ${unlocked} of ${p.achievements.length}`} />
        <div className="zd-stamps" style={{ marginTop: 26 }}>
          {p.achievements.map((a, i) => (
            <div key={a.id} data-testid={`achievement-${a.id}`} data-unlocked={a.unlocked} style={{ textAlign: 'center' }}>
              <StampMark title={a.title} progress={a.progress} unlocked={a.unlocked} tilt={((i * 37) % 17) - 8} />
              <div style={{ fontFamily: F.serif, fontSize: 17, fontWeight: 600, color: a.unlocked ? INK : INK_SOFT, marginTop: 10 }}>{a.title}</div>
              <p style={{ fontFamily: F.book, fontSize: 14.5, lineHeight: 1.4, color: INK_FAINT, margin: '4px auto 0', maxWidth: 190 }}>{a.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ticket stubs */}
      <section style={{ marginTop: 52 }}>
        <Rule label="Days on the floor" right={`${p.stats.scenariosPlayed.length} of ${Object.keys(SCENARIOS).length}`} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12, marginTop: 18 }}>
          {Object.entries(SCENARIOS).map(([id, s]) => {
            const played = p.stats.scenariosPlayed.includes(id)
            return (
              <Link key={id} href={`/sim/${id}/prep`} className="zd-stub" style={{
                display: 'flex', textDecoration: 'none', border: `1px solid ${played ? `${AMBER}66` : PAPER_EDGE}`, borderRadius: 3,
                background: played ? 'rgba(255,184,48,0.04)' : 'transparent', opacity: played ? 1 : 0.55, transition: 'border-color .15s',
              }}>
                <div style={{ padding: '12px 14px', flex: 1 }}>
                  <div style={{ ...small, color: played ? AMBER : INK_FAINT }}>{played ? 'Admitted' : 'Not yet'} · {s.market.exchange}</div>
                  <div style={{ fontFamily: F.serif, fontSize: 16, fontWeight: 600, color: INK, marginTop: 4 }}>{s.title}</div>
                  <div style={{ ...small, marginTop: 4 }}>{s.dateLabel}</div>
                </div>
                <div style={{ width: 44, borderLeft: `1px dashed ${played ? `${AMBER}66` : PAPER_EDGE}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ ...small, writingMode: 'vertical-rl', transform: 'rotate(180deg)', color: played ? AMBER : INK_FAINT }}>{id}</span>
                </div>
              </Link>
            )
          })}
        </div>
      </section>
    </Desk>
  )
}

/** A wax-seal style monogram with the record's name set around the ring. */
function Seal({ initials }: { initials: string }) {
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden style={{ flexShrink: 0 }}>
      <defs><path id="zd-ring" d="M66,66 m-48,0 a48,48 0 1,1 96,0 a48,48 0 1,1 -96,0" /></defs>
      <circle cx="66" cy="66" r="62" fill="none" stroke={CRIMSON} strokeWidth="2" />
      <circle cx="66" cy="66" r="56" fill="rgba(220,38,38,0.06)" stroke={CRIMSON} strokeWidth="0.8" />
      <circle cx="66" cy="66" r="38" fill="none" stroke={CRIMSON} strokeWidth="0.8" />
      <text fill={CRIMSON} style={{ fontFamily: F.mono, fontSize: 8.5, letterSpacing: '0.28em' }}>
        <textPath href="#zd-ring">ZERO·DAY MARKET · TRADER&apos;S RECORD ·</textPath>
      </text>
      <text x="66" y="78" textAnchor="middle" fill={INK} style={{ fontFamily: F.display, fontSize: 34, letterSpacing: '0.04em' }}>{initials || 'ZD'}</text>
    </svg>
  )
}

/** Tally marks: groups of four strokes struck through by a fifth. */
function Tally({ n }: { n: number }) {
  const groups = Math.floor(n / 5), rest = n % 5
  const shown = Math.min(groups, 6)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} aria-label={`${n} flagged`}>
      {Array.from({ length: shown }, (_, g) => <TallyGroup key={g} strokes={5} />)}
      {rest > 0 && groups <= 6 && <TallyGroup strokes={rest} />}
      <span style={{ fontFamily: F.mono, fontSize: 13, color: CRIMSON, minWidth: 18, textAlign: 'right' }}>{n}</span>
    </span>
  )
}

function TallyGroup({ strokes }: { strokes: number }) {
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden>
      {Array.from({ length: Math.min(4, strokes) }, (_, i) => <line key={i} x1={4 + i * 5} y1="2" x2={3 + i * 5} y2="18" stroke={CRIMSON} strokeWidth="1.8" strokeLinecap="round" />)}
      {strokes === 5 && <line x1="0" y1="15" x2="24" y2="5" stroke={CRIMSON} strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  )
}

/** An earned achievement is an inked stamp; an unearned one a dashed ring filling with progress. */
function StampMark({ title, progress, unlocked, tilt }: { title: string; progress: number; unlocked: boolean; tilt: number }) {
  const r = 46, c = 2 * Math.PI * r
  const words = title.toUpperCase().split(' ')
  if (unlocked) {
    return (
      <svg width="120" height="120" viewBox="0 0 120 120" style={{ transform: `rotate(${tilt}deg)`, filter: 'drop-shadow(0 0 12px rgba(220,38,38,0.25))' }} aria-label={`${title}: earned`}>
        <circle cx="60" cy="60" r="54" fill="rgba(220,38,38,0.07)" stroke={CRIMSON} strokeWidth="3" />
        <circle cx="60" cy="60" r="46" fill="none" stroke={CRIMSON} strokeWidth="1" strokeDasharray="2 3" />
        {words.map((w, i) => (
          <text key={i} x="60" y={60 + (i - (words.length - 1) / 2) * 17 + 6} textAnchor="middle" fill={CRIMSON} style={{ fontFamily: F.display, fontSize: words.length > 2 ? 14 : 17, letterSpacing: '0.08em' }}>{w}</text>
        ))}
        <text x="60" y="100" textAnchor="middle" fill={CRIMSON} style={{ fontFamily: F.mono, fontSize: 7, letterSpacing: '0.3em' }}>EARNED</text>
      </svg>
    )
  }
  return (
    <svg width="120" height="120" viewBox="0 0 120 120" aria-label={`${title}: ${Math.round(progress * 100)}%`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke={PAPER_EDGE} strokeWidth="2" strokeDasharray="3 4" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={AMBER} strokeWidth="2.5" strokeDasharray={`${c * progress} ${c}`} transform="rotate(-90 60 60)" strokeLinecap="round" />
      <text x="60" y="66" textAnchor="middle" fill={progress > 0 ? AMBER : INK_FAINT} style={{ fontFamily: F.display, fontSize: 24 }}>{Math.round(progress * 100)}%</text>
    </svg>
  )
}
