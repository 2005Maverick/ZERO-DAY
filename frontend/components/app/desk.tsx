// The "desk" kit: the shared visual language of the pages Claude built (dashboard,
// profile, leaderboard, settings, privacy, terms, consent). It borrows the owner's
// pages' vocabulary so they read as one product: parchment ink on near-black, crimson
// as the signal colour, amber for the player's own marks, Fraunces headlines with an
// italic crimson turn (as /academy), Anton for big figures, Geist Mono for data.
// Each page then builds its own object on top (newspaper, record book, quote board,
// setup sheet, legal document, signed form). Written by Claude (2026-12-06).

import type { CSSProperties, ReactNode } from 'react'
import { GlobalNav } from '@/components/layout/global-nav'

// ── tokens ──────────────────────────────────────────────────
export const INK = '#E8DFC8'        // parchment text (owner's)
export const INK_SOFT = '#B8AE98'
export const INK_FAINT = '#7D7565'
export const CRIMSON = '#DC2626'     // owner's signal red
export const BLOOD = '#8B0000'
export const AMBER = '#FFB830'       // the player's own marks
export const UP = '#4ADE80'
export const DOWN = '#F87171'
export const PAPER = '#0E0B08'       // warm near-black sheet
export const PAPER_EDGE = '#2A2118'
export const RULE = 'rgba(232,223,200,0.14)'

export const F = {
  serif: 'var(--font-fraunces), Georgia, serif',
  book: 'var(--font-eb-garamond), Georgia, serif',
  display: 'var(--font-anton), Impact, sans-serif',
  mono: 'var(--font-geist-mono), ui-monospace, monospace',
  sans: 'var(--font-inter), system-ui, sans-serif',
}

export const tone = (n: number | null | undefined) => (n == null || n === 0 ? INK : n > 0 ? UP : DOWN)
export const signedPct = (n: number | null | undefined) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n}%`)
export const signedPts = (n: number) => `${n > 0 ? '+' : ''}${n} pts`

// ── type ────────────────────────────────────────────────────
export const kicker: CSSProperties = { fontFamily: F.mono, fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: CRIMSON }
export const small: CSSProperties = { fontFamily: F.mono, fontSize: 10.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: INK_FAINT }
export const prose: CSSProperties = { fontFamily: F.book, fontSize: 18, lineHeight: 1.6, color: INK_SOFT }
export const linkStyle: CSSProperties = { color: AMBER, textDecoration: 'none', borderBottom: `1px solid ${AMBER}55` }

/** A headline whose second part turns italic crimson, the owner's /academy move. */
export function Headline({ lead, turn, size = 56, as: Tag = 'h1', style }: { lead: ReactNode; turn?: ReactNode; size?: number; as?: 'h1' | 'h2'; style?: CSSProperties }) {
  return (
    <Tag style={{ fontFamily: F.serif, fontWeight: 600, fontSize: `clamp(32px, 7vw, ${size}px)`, lineHeight: 1.02, letterSpacing: '-0.02em', color: INK, margin: 0, ...style }}>
      {lead}{turn && <> <em style={{ fontStyle: 'italic', fontWeight: 500, color: CRIMSON }}>{turn}</em></>}
    </Tag>
  )
}

/** A thin rule with an optional label set into it: ──── LABEL ────── */
export function Rule({ label, right, style }: { label?: ReactNode; right?: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, ...style }}>
      {label && <span style={kicker}>{label}</span>}
      <span style={{ flex: 1, height: 1, background: RULE }} />
      {right && <span style={{ ...small, color: INK_SOFT }}>{right}</span>}
    </div>
  )
}

/** The page shell: nav, warm vignette, a fine paper grain and a content column. */
export function Desk({ children, testId, width = 1180 }: { children: ReactNode; testId?: string; width?: number }) {
  return (
    <div data-testid={testId} style={{
      minHeight: '100vh', color: INK,
      background: `radial-gradient(ellipse 70% 40% at 50% -5%, rgba(220,38,38,0.10), transparent 60%),
        radial-gradient(ellipse 60% 50% at 100% 100%, rgba(255,184,48,0.04), transparent 60%), #070504`,
    }}>
      <GlobalNav />
      <div aria-hidden style={{
        position: 'fixed', inset: 0, pointerEvents: 'none', opacity: 0.05, mixBlendMode: 'overlay',
        backgroundImage: 'url("data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22160%22 height=%22160%22><filter id=%22n%22><feTurbulence baseFrequency=%220.9%22 numOctaves=%222%22/></filter><rect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23n)%22/></svg>")',
      }} />
      <main style={{ position: 'relative', maxWidth: width, margin: '0 auto', padding: '104px 28px 96px' }}>{children}</main>
    </div>
  )
}

/** A sheet of paper: warm, ruled edge, slight inner light. */
export function Sheet({ children, style, testId }: { children: ReactNode; style?: CSSProperties; testId?: string }) {
  return (
    <div data-testid={testId} style={{
      background: `linear-gradient(180deg, rgba(232,223,200,0.035), rgba(232,223,200,0.01)), ${PAPER}`,
      border: `1px solid ${PAPER_EDGE}`, borderRadius: 4, padding: '22px 24px',
      boxShadow: 'inset 0 1px 0 rgba(232,223,200,0.05), 0 18px 40px -24px rgba(0,0,0,0.9)', ...style,
    }}>{children}</div>
  )
}

/** Label ........................ value  (a ledger line with dotted leaders) */
export function Leader({ label, value, color, testId }: { label: ReactNode; value: ReactNode; color?: string; testId?: string }) {
  return (
    <div data-testid={testId} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '9px 0' }}>
      <span style={{ fontFamily: F.book, fontSize: 17, color: INK_SOFT, whiteSpace: 'nowrap' }}>{label}</span>
      <span aria-hidden style={{ flex: 1, borderBottom: `1px dotted ${INK_FAINT}`, transform: 'translateY(-4px)', minWidth: 20 }} />
      <span style={{ fontFamily: F.mono, fontSize: 16, color: color ?? INK, whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  )
}

/** Primary/secondary actions in the desk style. */
export function actionStyle(kind: 'primary' | 'ghost' | 'danger' = 'ghost'): CSSProperties {
  const base: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 2, cursor: 'pointer',
    fontFamily: F.mono, fontSize: 11.5, letterSpacing: '0.16em', textTransform: 'uppercase', textDecoration: 'none', transition: 'background .15s, color .15s',
  }
  if (kind === 'primary') return { ...base, background: CRIMSON, color: '#FFF5F0', border: `1px solid ${CRIMSON}` }
  if (kind === 'danger') return { ...base, background: 'transparent', color: DOWN, border: `1px solid ${DOWN}66` }
  return { ...base, background: 'transparent', color: INK, border: `1px solid ${INK_FAINT}` }
}
