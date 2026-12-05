// Small shared building blocks for the app pages added on 2026-12-04 (dashboard,
// profile, settings, leaderboard). Same look as /progress: black, gold accent,
// Fraunces headings, Inter labels, JetBrains numbers. Written by Claude.

import type { CSSProperties, ReactNode } from 'react'
import { GlobalNav } from '@/components/layout/global-nav'

export const GOLD = '#D4A04D'
export const MUTED = '#8A8A8A'
export const GREEN = '#5AB088'
export const RED = '#E04A4A'

export const card: CSSProperties = { background: '#0A0A0A', border: '1px solid #1F1F1F', borderRadius: 10, padding: '18px 20px' }
export const label: CSSProperties = { fontFamily: 'var(--font-inter), sans-serif', fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: MUTED }
export const big: CSSProperties = { fontFamily: 'var(--font-jetbrains), monospace', fontSize: 22, color: '#E8E8E8', marginTop: 6 }
export const body: CSSProperties = { fontFamily: 'var(--font-inter), sans-serif', fontSize: 14, color: '#C8C8C8', lineHeight: 1.6 }
export const link: CSSProperties = { color: GOLD, fontFamily: 'var(--font-inter), sans-serif', fontSize: 14, textDecoration: 'none' }
export const button: CSSProperties = {
  padding: '9px 16px', borderRadius: 6, border: `1px solid ${GOLD}`, background: 'transparent', color: GOLD,
  fontFamily: 'var(--font-inter), sans-serif', fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', cursor: 'pointer',
}

export const tone = (n: number | null | undefined) => (n == null ? '#E8E8E8' : n > 0 ? GREEN : n < 0 ? RED : '#E8E8E8')
export const signedPct = (n: number | null | undefined) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n}%`)

export function Page({ title, intro, children, testId }: { title: string; intro?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div data-testid={testId} style={{ minHeight: '100vh', background: 'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(212,160,77,0.06), transparent 55%), #000', color: '#E0E0E0' }}>
      <GlobalNav />
      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '96px 16px 64px' }}>
        <h1 style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: 34, fontWeight: 500, margin: 0 }}>{title}</h1>
        {intro && <div style={{ ...body, color: MUTED, marginTop: 8, maxWidth: 720 }}>{intro}</div>}
        {children}
      </main>
    </div>
  )
}

export function Stat({ name, value, color, testId }: { name: string; value: ReactNode; color?: string; testId?: string }) {
  return (
    <div style={card} data-testid={testId}>
      <div style={label}>{name}</div>
      <div style={{ ...big, color: color ?? big.color }}>{value}</div>
    </div>
  )
}

export function Grid({ min = 180, children, style }: { min?: number; children: ReactNode; style?: CSSProperties }) {
  return <section style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 12, marginTop: 12, ...style }}>{children}</section>
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section style={{ marginTop: 32 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={{ ...label, fontSize: 11 }}>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Bar({ value, color = GOLD }: { value: number; color?: string }) {
  return (
    <div style={{ height: 6, background: '#1A1A1A', borderRadius: 3, overflow: 'hidden' }}>
      <div style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, height: '100%', background: color }} />
    </div>
  )
}
