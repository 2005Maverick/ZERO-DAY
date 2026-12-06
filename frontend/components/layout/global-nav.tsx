'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BookOpen, Library, Activity, BarChart3, Home, TrendingUp, LayoutDashboard, Trophy, User, Settings, FlaskConical } from 'lucide-react'
import { useProgress } from '@/lib/progress/use-progress'

interface NavItem {
  label: string
  href: string
  icon: React.ElementType
  match: (pathname: string) => boolean
}

const NAV: NavItem[] = [
  { label: 'Home',     href: '/',                       icon: Home,      match: p => p === '/' },
  { label: 'Dashboard', href: '/dashboard',             icon: LayoutDashboard, match: p => p.startsWith('/dashboard') },
  { label: 'Academy',  href: '/academy',                icon: BookOpen,  match: p => p.startsWith('/academy') },
  { label: 'Ledger',   href: '/ledger',                 icon: Library,   match: p => p.startsWith('/ledger') },
  { label: 'Scenarios', href: '/scenarios',             icon: Activity,  match: p => p.startsWith('/scenarios') || p.includes('/live') },
  { label: 'Debrief',  href: '/sim/COV-20/debrief',     icon: BarChart3, match: p => p.includes('/debrief') },
  { label: 'Progress', href: '/progress',               icon: TrendingUp, match: p => p.startsWith('/progress') },
  { label: 'Leaderboard', href: '/leaderboard',         icon: Trophy,    match: p => p.startsWith('/leaderboard') },
  { label: 'Agent Lab', href: '/lab',                  icon: FlaskConical, match: p => p.startsWith('/lab') },
]

interface Props {
  accent?: string             // hex without #
  variant?: 'solid' | 'glass'
}

export function GlobalNav({ accent = 'D4A04D', variant = 'glass' }: Props) {
  const pathname = usePathname() ?? '/'
  const router = useRouter()
  // Debrief opens the day you last finished (it was hard-wired to COV-20).
  const { sessions } = useProgress()
  const lastScenario = sessions.at(-1)?.result.scenarioId ?? 'COV-20'
  // 10 items: below 1180px the tab labels collapse to icons (title/aria-label keep the names).
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1180px)')
    const update = () => setCompact(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  const hrefOf = (item: NavItem) => (item.label === 'Debrief' ? `/sim/${lastScenario}/debrief` : item.href)

  return (
    <nav style={{
      position: 'sticky', top: 0, zIndex: 80,
      display: 'grid',
      gridTemplateColumns: 'auto 1fr auto',
      alignItems: 'center', gap: '20px',
      padding: '14px 28px',
      background: variant === 'glass'
        ? 'linear-gradient(180deg, rgba(0,0,0,0.85), rgba(0,0,0,0.65))'
        : '#0A0A0A',
      backdropFilter: 'blur(10px)',
      borderBottom: `1px solid rgba(${rgb(accent)}, 0.20)`,
    }}>
      {/* LEFT — brand monogram, click → home */}
      <button
        onClick={() => router.push('/')}
        style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '4px 10px',
          border: `1.5px solid #${accent}`,
          background: 'transparent',
          fontFamily: 'var(--font-anton), sans-serif',
          fontSize: '14px', fontWeight: 700,
          color: '#F0F0F0',
          letterSpacing: '0.18em',
          cursor: 'pointer',
        }}
      >ZDM</button>

      {/* CENTER — primary tabs */}
      <div style={{
        display: 'flex', justifyContent: 'center', gap: '4px',
      }}>
        {NAV.map(item => {
          const Icon = item.icon
          const active = item.match(pathname)
          return (
            <button
              key={item.href}
              title={item.label}
              aria-label={item.label}
              onClick={() => router.push(hrefOf(item))}
              style={{
                display: 'flex', alignItems: 'center', gap: '7px',
                padding: '8px 14px',
                background: active ? `rgba(${rgb(accent)}, 0.12)` : 'transparent',
                border: `1px solid ${active ? `#${accent}88` : 'transparent'}`,
                borderRadius: '6px',
                color: active ? `#${accent}` : '#909090',
                fontFamily: 'var(--font-inter), sans-serif',
                fontSize: '10.5px', fontWeight: 700,
                letterSpacing: '0.18em', textTransform: 'uppercase',
                cursor: 'pointer',
                transition: 'all 0.18s',
              }}
              onMouseEnter={e => {
                if (active) return
                ;(e.currentTarget as HTMLButtonElement).style.color = '#E0E0E0'
                ;(e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'
              }}
              onMouseLeave={e => {
                if (active) return
                ;(e.currentTarget as HTMLButtonElement).style.color = '#909090'
                ;(e.currentTarget as HTMLButtonElement).style.background = 'transparent'
              }}
            >
              <Icon size={11}/>
              {!compact && item.label}
            </button>
          )
        })}
      </div>

      {/* RIGHT — profile and settings */}
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
        {([['/profile', User, 'Profile'], ['/settings', Settings, 'Settings']] as const).map(([href, Icon, name]) => (
          <button key={href} aria-label={name} title={name} data-testid={`nav-${name.toLowerCase()}`} onClick={() => router.push(href)} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 6, cursor: 'pointer',
            border: `1px solid ${pathname.startsWith(href) ? `#${accent}88` : 'rgba(255,255,255,0.08)'}`,
            background: pathname.startsWith(href) ? `rgba(${rgb(accent)}, 0.12)` : 'transparent',
            color: pathname.startsWith(href) ? `#${accent}` : '#909090',
          }}><Icon size={13}/></button>
        ))}
      </div>
    </nav>
  )
}

function rgb(hex: string): string {
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return `${r},${g},${b}`
}
