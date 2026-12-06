// The fine print, set large: a typeset document with numbered clauses and a plain
// "in short" note in the margin of each. Used by /privacy and /terms.
// Written by Claude (2026-12-06).

import type { ReactNode } from 'react'
import { Desk, Headline, kicker, small, F, INK, INK_SOFT, CRIMSON, RULE } from './desk'

export interface Clause { title: string; short: string; body: ReactNode }

const CSS = `
.zd-clause { display: grid; grid-template-columns: 64px 1fr 220px; gap: 24px; padding: 30px 0; border-top: 1px solid ${RULE}; }
.zd-clause p { margin: 0 0 12px; }
.zd-clause a { color: #FFB830; text-decoration: none; border-bottom: 1px solid #FFB83055; }
@media (max-width: 820px) { .zd-clause { grid-template-columns: 40px 1fr; } .zd-clause > aside { grid-column: 2; } }
`

export function LegalDoc({ eyebrow, lead, turn, intro, clauses, updated }: { eyebrow: string; lead: string; turn: string; intro: string; clauses: Clause[]; updated: string }) {
  return (
    <Desk width={980}>
      <style>{CSS}</style>
      <div style={kicker}>{eyebrow}</div>
      <Headline lead={lead} turn={turn} size={52} style={{ marginTop: 12 }} />
      <p style={{ fontFamily: F.book, fontSize: 21, lineHeight: 1.55, color: INK_SOFT, maxWidth: 640, margin: '16px 0 40px' }}>{intro}</p>
      {clauses.map((c, i) => (
        <section key={c.title} className="zd-clause">
          <div style={{ fontFamily: F.display, fontSize: 40, lineHeight: 0.9, color: CRIMSON }}>§{i + 1}</div>
          <div>
            <h2 style={{ fontFamily: F.serif, fontSize: 26, fontWeight: 600, color: INK, margin: '0 0 12px' }}>{c.title}</h2>
            <div style={{ fontFamily: F.book, fontSize: 18.5, lineHeight: 1.65, color: INK_SOFT }}>{c.body}</div>
          </div>
          <aside style={{ borderLeft: `2px solid ${CRIMSON}`, paddingLeft: 14, alignSelf: 'start' }}>
            <div style={{ ...small, color: CRIMSON }}>In short</div>
            <p style={{ fontFamily: F.serif, fontStyle: 'italic', fontSize: 16, lineHeight: 1.45, color: INK, margin: '6px 0 0' }}>{c.short}</p>
          </aside>
        </section>
      ))}
      <div style={{ ...small, borderTop: `1px solid ${RULE}`, paddingTop: 18 }}>{updated}</div>
    </Desk>
  )
}
