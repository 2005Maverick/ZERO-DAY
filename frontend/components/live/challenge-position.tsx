'use client'

import { useEffect, useRef, useState } from 'react'
import { useLiveSession } from '@/lib/contexts/live-session-context'
import { useSessionSync } from '@/lib/session/session-sync'
import { requestDebate, describeDebate, type DebateOutcome } from '@/lib/session/debate-client'
import { DEMO_MODE } from '@/lib/auth/demo'

// ============================================================================
// "Challenge my position" (ADR-017): a button on each open position. It pauses
// the sim (a journaled PAUSE, which also fixes the decision minute), asks
// /api/debate, and shows the Bull vs Bear transcript and the Judge's synthesis.
// "Continue trading" resumes only if the debate paused the clock (as the coach does).
// Written by Claude (2026-12-04).
// ============================================================================

type Phase = { kind: 'idle' } | { kind: 'pausing'; afterSeq: number } | { kind: 'running' } | { kind: 'done'; outcome: DebateOutcome }

const VERDICT_LABEL = { bull_stronger: 'The bull case was better supported', bear_stronger: 'The bear case was better supported', balanced: 'Neither case was clearly stronger' } as const

export function ChallengePosition({ symbol }: { symbol: string }) {
  const { state, journal, dispatch, clock, market } = useLiveSession()
  const sync = useSessionSync()
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [rounds, setRounds] = useState<2 | 3>(2)
  const pausedByUs = useRef(false)

  function start() {
    if (phase.kind === 'running' || phase.kind === 'pausing') return
    pausedByUs.current = state.status === 'LIVE'
    const afterSeq = journal.at(-1)?.seq ?? -1
    // Always journal a PAUSE: a no-op if already paused, but it records the decision minute.
    dispatch({ type: 'PAUSE' })
    setPhase({ kind: 'pausing', afterSeq })
  }

  // Once the PAUSE is in the journal, ask the server.
  useEffect(() => {
    if (phase.kind !== 'pausing' || (journal.at(-1)?.seq ?? -1) <= phase.afterSeq) return
    setPhase({ kind: 'running' })
    requestDebate({ journal, symbol, rounds }, {
      sync,
      demo: DEMO_MODE ? { scenarioId: state.scenarioId } : null,
      fetch: (...a) => fetch(...a),
      sleep: ms => new Promise(r => setTimeout(r, ms)),
      now: () => Date.now(),
    }).then(outcome => setPhase({ kind: 'done', outcome }))
  }, [phase, journal, symbol, rounds, sync, state.scenarioId])

  function close() {
    setPhase({ kind: 'idle' })
    if (pausedByUs.current && state.status === 'PAUSED') dispatch({ type: 'RESUME' })
    pausedByUs.current = false
  }

  const open = phase.kind !== 'idle'
  return (
    <>
      <button onClick={start} disabled={open} style={{
        width: '100%', padding: '6px 10px', background: 'rgba(168,85,247,0.10)', border: '1px solid #A855F7', borderRadius: '4px',
        color: '#C9A3F7', fontFamily: 'var(--font-inter), sans-serif', fontSize: '10px', fontWeight: 700, letterSpacing: '0.14em',
        textTransform: 'uppercase', cursor: open ? 'default' : 'pointer',
      }}>Challenge my position</button>
      {open && (
        <div role="dialog" aria-label={`Debate on ${symbol}`} style={{
          position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
        }}>
          <div style={{ width: 'min(720px, 100%)', maxHeight: '88vh', overflowY: 'auto', background: '#080808', border: '1px solid #A855F7', borderRadius: '10px', padding: '20px 22px' }}>
            <div style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '10px', fontWeight: 800, color: '#A855F7', letterSpacing: '0.22em', textTransform: 'uppercase' }}>
              Bull vs Bear · {symbol} · {clock(state.currentMinute)} {market.tz} · clock paused
            </div>

            {phase.kind !== 'done' ? (
              <div style={{ marginTop: '14px', fontFamily: 'var(--font-inter), sans-serif', fontSize: '13px', color: '#A0A0A0' }}>
                The Bull and the Bear are checking the market data up to this minute and arguing your position ({rounds} rounds). This can take up to a minute…
              </div>
            ) : !phase.outcome.ok ? (
              <div style={{ marginTop: '14px', fontFamily: 'var(--font-inter), sans-serif', fontSize: '13px', color: '#E0A0A0' }}>{phase.outcome.message}</div>
            ) : (
              <DebateView outcome={phase.outcome} clock={clock}/>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
              {phase.kind === 'done' && (
                <button onClick={() => { setRounds(rounds === 2 ? 3 : 2) }} style={smallBtn}>Next time: {rounds === 2 ? 3 : 2} rounds</button>
              )}
              <button onClick={close} disabled={phase.kind !== 'done'} style={{ ...smallBtn, flex: 1, color: phase.kind === 'done' ? '#E0E0E0' : '#505050' }}>
                {phase.kind === 'done' ? 'Continue trading' : 'Debating…'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

const smallBtn: React.CSSProperties = {
  padding: '8px 12px', background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(168,85,247,0.45)', borderRadius: '6px',
  color: '#C8C8C8', fontFamily: 'var(--font-inter), sans-serif', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
}

function DebateView({ outcome, clock }: { outcome: Extract<DebateOutcome, { ok: true }>; clock: (m: number) => string }) {
  const d = outcome.debate
  return (
    <div style={{ marginTop: '12px', fontFamily: 'var(--font-inter), sans-serif' }}>
      {d.transcript.map((t, i) => (
        <div key={i} style={{
          margin: '8px 0', padding: '10px 12px', borderRadius: '6px',
          borderLeft: `3px solid ${t.side === 'bull' ? '#00C853' : '#FF1F1F'}`, background: 'rgba(255,255,255,0.03)',
        }}>
          <div style={{ fontSize: '9px', fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: t.side === 'bull' ? '#00C853' : '#FF5A5A' }}>
            {t.side} · {t.kind} · round {t.round}{t.source === 'standard' ? ' · standard text' : ''}
          </div>
          <div style={{ fontSize: '13px', color: '#D8D8D8', lineHeight: 1.5, marginTop: '4px' }}>{t.text}</div>
          {t.evidence && (
            <ul style={{ margin: '6px 0 0', paddingLeft: '16px', fontSize: '11px', color: '#8A8A8A' }}>
              {t.evidence.map((e, j) => <li key={j}>{e.fact} <span style={{ color: '#555' }}>({e.tool})</span></li>)}
            </ul>
          )}
        </div>
      ))}
      <div style={{ marginTop: '12px', padding: '12px 14px', border: '1px solid #D4A04D66', borderRadius: '8px', background: 'rgba(212,160,77,0.05)' }}>
        <div style={{ fontSize: '9px', fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#D4A04D' }}>
          Judge{d.verdictSource === 'standard' ? ' · standard text' : ''}: {VERDICT_LABEL[d.verdict.verdict]}
        </div>
        <div style={{ fontSize: '13px', color: '#E0E0E0', lineHeight: 1.5, marginTop: '6px' }}>{d.verdict.summary}</div>
        <div style={{ fontSize: '12px', color: '#A0A0A0', marginTop: '6px' }}>Watch: {d.verdict.watch}</div>
        <div style={{ fontSize: '13px', color: '#C8C8C8', fontStyle: 'italic', marginTop: '6px' }}>{d.verdict.question}</div>
        <div style={{ fontSize: '11px', color: '#808080', marginTop: '8px' }}>The judge weighs the arguments; it does not tell you to buy or sell.</div>
      </div>
      <div style={{ marginTop: '10px', fontFamily: 'var(--font-jetbrains), monospace', fontSize: '10px', color: '#606060' }}>
        {describeDebate(d)} · market as of {clock(d.simMinute)}
      </div>
    </div>
  )
}
