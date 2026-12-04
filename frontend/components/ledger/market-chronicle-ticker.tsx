'use client'

import { useProgress } from '@/lib/progress/use-progress'
import { archiveTicker } from '@/lib/data/archive-ticker'
import { SCENARIOS } from '@/lib/engine/scenarios'

// Real items only: the player's own progress, today's challenge and real index
// closes from the archive. It used to scroll invented prices and invented players.
function useTickerItems(): string[] {
  const { streak, challenge, stats } = useProgress()
  const archive = archiveTicker().map(t => `${t.label} ${t.value} ${t.positive ? '↑' : '↓'} ${t.pct}%`)
  return [
    'Market Chronicle',
    challenge ? `Today's challenge: ${challenge.title}${challenge.done ? ' ✓' : ''}` : "Today's challenge",
    `Your streak: ${streak} day${streak === 1 ? '' : 's'}`,
    `Sessions played: ${stats.sessions}`,
    ...Object.values(SCENARIOS).map(s => `Playable: ${s.title} · ${s.dateLabel}`),
    ...archive,
  ]
}

export function MarketChronicleTicker() {
  const TICKER_ITEMS = useTickerItems()
  return (
    <div style={{
      position: 'sticky',
      bottom: 0,
      width: '100%',
      height: '40px',
      borderTop: '1px solid rgba(220,38,38,0.25)',
      background: 'linear-gradient(180deg, rgba(20,12,4,0.92), rgba(8,4,0,0.95))',
      overflow: 'hidden',
      display: 'flex',
      alignItems: 'center',
      zIndex: 20,
    }}>
      {/* Edge fades */}
      <div style={{
        position: 'absolute', left: 0, top: 0, bottom: 0, width: '80px',
        zIndex: 2,
        background: 'linear-gradient(90deg, rgba(8,4,0,1), transparent)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', right: 0, top: 0, bottom: 0, width: '80px',
        zIndex: 2,
        background: 'linear-gradient(270deg, rgba(8,4,0,1), transparent)',
        pointerEvents: 'none',
      }} />

      {/* Scrolling content */}
      <div style={{
        display: 'flex',
        gap: '36px',
        whiteSpace: 'nowrap',
        animation: 'chronicle-scroll 60s linear infinite',
        paddingLeft: '20px',
      }}>
        {[...TICKER_ITEMS, ...TICKER_ITEMS, ...TICKER_ITEMS].map((item, i) => (
          <span key={i} style={{
            fontFamily: '"Big Caslon", Caslon, Garamond, "Times New Roman", serif',
            fontStyle: 'italic',
            fontSize: '12px',
            color: 'rgba(232,223,200,0.62)',
            letterSpacing: '0.05em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '32px',
          }}>
            {item}
            <span style={{ color: 'rgba(220,38,38,0.45)', fontWeight: 700 }}>—</span>
          </span>
        ))}
      </div>

      <style>{`
        @keyframes chronicle-scroll {
          0%   { transform: translateX(0); }
          100% { transform: translateX(-33.333%); }
        }
      `}</style>
    </div>
  )
}
