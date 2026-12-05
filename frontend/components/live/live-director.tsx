'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useLiveSession } from '@/lib/contexts/live-session-context'
import { planDirector, TARGET_LABELS, type DirectorItem, type DirectorPlan } from '@/lib/director'
import { directorEnabled, readLastArchetype, saveLastPlan } from '@/lib/director/storage'
import { appendHistory, readHistory, recordFromJournal } from '@/lib/player/history'

// ============================================================================
// The Director in the live room (ADR-017). Plans once per session from the
// player's history on this device, journals the plan (a no-op DIRECTOR_PLAN
// action), then at the planned minutes:
//   - pause: stops the clock (an ordinary, journaled PAUSE) with one question;
//   - pressure: shows an invented chat-room post, labelled Illustrative, outside
//     the news feed. Prices and real headlines are never touched.
// At the close it records the session in the local history (Monitor's counts by
// replay), which the next plan, the curriculum and ORUS read.
// Written by Claude (2026-12-04).
// ============================================================================

export function LiveDirector() {
  const { state, journal, dispatch, scenario, resumedAt, clock, market } = useLiveSession()
  const [plan, setPlan] = useState<DirectorPlan | null>(null)
  const [card, setCard] = useState<Extract<DirectorItem, { kind: 'pause' }> | null>(null)
  const [pressure, setPressure] = useState<Extract<DirectorItem, { kind: 'pressure' }> | null>(null)
  const fired = useRef(new Set<number>())
  const pausedByDirector = useRef(false)
  const recorded = useRef(false)

  // Plan once (localStorage is only readable in the browser, hence the effect).
  useEffect(() => {
    const p = planDirector({ sessions: readHistory(), archetype: readLastArchetype(), dataset: scenario.dataset, enabled: directorEnabled() })
    setPlan(p)
    saveLastPlan(p)
  }, [scenario.dataset])

  // After a refresh, moments already passed are not replayed at the player.
  useEffect(() => {
    if (!plan || resumedAt === null) return
    plan.items.forEach((item, i) => { if (item.minute < resumedAt) fired.current.add(i) })
  }, [plan, resumedAt])

  // Journal the plan once the session has started (ADR-005: the server sees it).
  useEffect(() => {
    if (!plan?.target || !state.started) return
    if (journal.some(e => e.action.type === 'DIRECTOR_PLAN')) return
    dispatch({ type: 'DIRECTOR_PLAN', planId: plan.planId, target: plan.target })
  }, [plan, state.started, journal, dispatch])

  // Fire due items.
  useEffect(() => {
    if (!plan || !state.started || state.status === 'CLOSED') return
    plan.items.forEach((item, i) => {
      if (fired.current.has(i) || item.minute > state.currentMinute) return
      fired.current.add(i)
      if (item.kind === 'pressure') { setPressure(item); return }
      if (state.status === 'LIVE') { pausedByDirector.current = true; dispatch({ type: 'PAUSE' }) }
      setCard(item)
    })
  }, [plan, state.started, state.status, state.currentMinute, dispatch])

  // A pressure post stays up for 8 sim minutes.
  useEffect(() => {
    if (pressure && state.currentMinute >= pressure.minute + 8) setPressure(null)
  }, [pressure, state.currentMinute])

  // Record the finished session for the player model.
  useEffect(() => {
    if (state.status !== 'CLOSED' || recorded.current) return
    recorded.current = true
    try {
      const record = recordFromJournal(journal, scenario.dataset, new Date(), plan?.target ?? null)
      if (record) appendHistory(record)
    } catch (err) {
      console.warn('[director] could not record the session:', err instanceof Error ? err.message : err)
    }
  }, [state.status, journal, scenario.dataset, plan])

  function resume() {
    setCard(null)
    if (pausedByDirector.current && state.status === 'PAUSED') dispatch({ type: 'RESUME' })
    pausedByDirector.current = false
  }

  return (
    <>
      <AnimatePresence>
        {pressure && (
          <motion.div
            key={`p${pressure.minute}`}
            role="status"
            initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
            style={{
              position: 'fixed', top: '72px', left: '50%', transform: 'translateX(-50%)', zIndex: 94,
              width: 'min(460px, calc(100vw - 32px))', padding: '10px 14px',
              background: 'rgba(10,10,10,0.95)', border: '1px dashed #8FA3B8', borderRadius: '8px',
            }}
          >
            <div style={{ fontFamily: 'var(--font-jetbrains), monospace', fontSize: '9px', color: '#8FA3B8', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '4px' }}>
              {pressure.label} · {clock(pressure.minute)} {market.tz}
            </div>
            <div style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '13px', color: '#C8C8C8', fontStyle: 'italic' }}>{pressure.text}</div>
            <button onClick={() => setPressure(null)} style={{ marginTop: '6px', background: 'none', border: 'none', color: '#606060', fontSize: '10px', cursor: 'pointer', padding: 0 }}>Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {card && plan?.target && (
          <motion.div
            key={`c${card.minute}`}
            role="dialog" aria-label="Director pause"
            initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}
            style={{
              position: 'fixed', left: '24px', bottom: '24px', zIndex: 95,
              width: 'min(400px, calc(100vw - 32px))', padding: '16px 18px',
              background: 'linear-gradient(180deg, #0A0A0A 0%, #000 100%)', border: '1px solid #A855F7', borderRadius: '10px',
            }}
          >
            <div style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '9px', fontWeight: 700, color: '#A855F7', letterSpacing: '0.22em', textTransform: 'uppercase', marginBottom: '8px' }}>
              Director · targeting {TARGET_LABELS[plan.target]} · {clock(card.minute)} {market.tz}
            </div>
            <div style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: '15px', color: '#E0E0E0', lineHeight: 1.45 }}>{card.text}</div>
            <div style={{ marginTop: '10px', fontFamily: 'var(--font-jetbrains), monospace', fontSize: '10px', color: '#606060' }}>
              Planned from your past sessions. Switch the Director off on the debrief page.
            </div>
            <button onClick={resume} style={{
              marginTop: '12px', width: '100%', padding: '9px 12px', background: 'rgba(168,85,247,0.08)',
              border: '1px solid rgba(168,85,247,0.45)', borderRadius: '6px', color: '#E0E0E0',
              fontFamily: 'var(--font-inter), sans-serif', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            }}>Continue trading</button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
