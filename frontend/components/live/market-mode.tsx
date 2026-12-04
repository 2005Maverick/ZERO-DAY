'use client'

import { useState } from 'react'
import { useLiveSession } from '@/lib/contexts/live-session-context'

// ============================================================================
// Reactive market (ADR-015): the choice before the bell, and the badge after.
// The mode is journaled (SET_MARKET_MODE), so it is fixed once the clock has
// moved or an order has been placed. Labelled plainly: in reactive mode the
// intraday prices are simulated by agent traders and by the player's orders.
// Written by Claude (2026-12-04).
// ============================================================================

const EXPLAIN = 'Prices come from simulated traders (a market maker, value traders anchored to the real day, momentum chasers, bargain hunters, forced sellers and noise traders) and from your own orders. A big order walks the order book and moves the price; the crowd reacts. The day still ends near its real open, high, low and close, but the minute-by-minute path is simulated, not recorded.'

/** Shown during the pre-start walkthrough, above it, while the mode can still change. */
export function MarketModeChooser() {
  const { marketMode, canChangeMarketMode, setMarketMode } = useLiveSession()
  if (!canChangeMarketMode) return null
  const option = (mode: 'replay' | 'reactive', title: string, body: string) => {
    const on = marketMode === mode
    return (
      <button
        type="button" role="radio" aria-checked={on} data-testid={`market-mode-${mode}`}
        onClick={() => setMarketMode(mode)}
        style={{
          textAlign: 'left', padding: '8px 10px', borderRadius: 6, cursor: 'pointer',
          border: `1px solid ${on ? '#F59E0B' : 'rgba(255,255,255,0.15)'}`,
          background: on ? 'rgba(245,158,11,0.12)' : 'transparent', color: '#E0E0E0',
        }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: on ? '#F59E0B' : '#E0E0E0' }}>{title}</div>
        <div style={{ fontSize: 11, color: '#A0A0A0', marginTop: 2, lineHeight: 1.4 }}>{body}</div>
      </button>
    )
  }
  return (
    <div role="radiogroup" aria-label="Market mode" data-testid="market-mode-chooser" style={{
      position: 'fixed', left: 16, bottom: 16, zIndex: 320, width: 290, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto', padding: 12, borderRadius: 8,
      background: 'rgba(10,10,10,0.95)', border: '1px solid rgba(245,158,11,0.4)',
      fontFamily: 'var(--font-inter), sans-serif', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', color: '#808080', textTransform: 'uppercase' }}>Market for this session</div>
      {option('replay', 'Replay (default)', 'The day plays back as reconstructed. Your orders never move prices.')}
      {option('reactive', 'Reactive market', 'A crowd of trader agents sets prices, and your orders move them.')}
      {marketMode === 'reactive' && <div style={{ fontSize: 10.5, color: '#A0A0A0', lineHeight: 1.45 }}>{EXPLAIN}</div>}
      <div style={{ fontSize: 10, color: '#606060' }}>Fixed once the clock starts or you place an order.</div>
    </div>
  )
}

/** HUD badge, visible for the whole session in reactive mode. */
export function ReactiveMarketBadge() {
  const { marketMode } = useLiveSession()
  const [open, setOpen] = useState(false)
  if (marketMode !== 'reactive') return null
  return (
    <span style={{ position: 'relative' }}>
      <button
        type="button" data-testid="reactive-market-badge" aria-expanded={open} onClick={() => setOpen(o => !o)}
        title="Reactive market: prices are simulated and react to your orders"
        style={{
          fontFamily: 'var(--font-inter), sans-serif', fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em',
          textTransform: 'uppercase', color: '#F59E0B', background: 'rgba(245,158,11,0.1)',
          border: '1px solid rgba(245,158,11,0.5)', borderRadius: 4, padding: '2px 6px', cursor: 'pointer',
        }}>Reactive market</button>
      {open && (
        <div role="note" style={{
          position: 'absolute', top: '120%', left: 0, zIndex: 120, width: 320, padding: 10, borderRadius: 6,
          background: 'rgba(10,10,10,0.97)', border: '1px solid rgba(245,158,11,0.4)', color: '#C0C0C0',
          fontFamily: 'var(--font-inter), sans-serif', fontSize: 11, lineHeight: 1.45, letterSpacing: 0, textTransform: 'none',
        }}>{EXPLAIN}</div>
      )}
    </span>
  )
}
