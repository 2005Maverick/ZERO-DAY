'use client'

// The scenario library: search, category/exchange/difficulty filters, sorting,
// a "played" badge from your progress, and both market modes. Written by Claude (2026-12-04).

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { SCENARIOS, type ScenarioInfo } from '@/lib/engine/scenarios'
import { filterScenarios, EMPTY_QUERY, type LibraryQuery } from '@/lib/library/filter'
import { useProgress } from '@/lib/progress/use-progress'

const GOLD = '#D4A04D'
const MUTED = '#8A8A8A'
const sans = 'var(--font-inter), sans-serif'
const input: React.CSSProperties = { background: '#0E0E0E', border: '1px solid #2A2A2A', borderRadius: 6, color: '#E0E0E0', padding: '8px 10px', fontSize: 13, fontFamily: sans }

export function ScenarioLibrary() {
  const [q, setQ] = useState<LibraryQuery>(EMPTY_QUERY)
  const { sessions } = useProgress()
  const played = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of sessions) m.set(s.result.scenarioId, (m.get(s.result.scenarioId) ?? 0) + 1)
    return m
  }, [sessions])
  const rows = useMemo(() => filterScenarios(SCENARIOS, q), [q])
  const categories = ['All', ...new Set(Object.values(SCENARIOS).map(s => s.category))]
  const exchanges = ['All', ...new Set(Object.values(SCENARIOS).map(s => s.market.exchange))]
  const set = (patch: Partial<LibraryQuery>) => setQ(prev => ({ ...prev, ...patch }))

  return (
    <>
      <div style={{ position: 'sticky', top: 58, zIndex: 5, background: 'rgba(0,0,0,0.9)', padding: '12px 0', marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input data-testid="library-search" aria-label="Search scenarios" placeholder="Search: event, company, ticker, year…" value={q.text} onChange={e => set({ text: e.target.value })} style={{ ...input, flex: '1 1 260px' }} />
        <select data-testid="library-exchange" aria-label="Exchange" value={q.exchange} onChange={e => set({ exchange: e.target.value })} style={input}>
          {exchanges.map(x => <option key={x}>{x}</option>)}
        </select>
        <select data-testid="library-difficulty" aria-label="Maximum difficulty" value={q.maxDifficulty} onChange={e => set({ maxDifficulty: Number(e.target.value) })} style={input}>
          {[5, 4, 3, 2, 1].map(d => <option key={d} value={d}>{d === 5 ? 'Any difficulty' : `Difficulty ≤ ${d}`}</option>)}
        </select>
        <select data-testid="library-sort" aria-label="Sort" value={q.sort} onChange={e => set({ sort: e.target.value as LibraryQuery['sort'] })} style={input}>
          <option value="date">Newest first</option><option value="difficulty">Easiest first</option><option value="title">A–Z</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {categories.map(c => (
          <button key={c} data-testid={`library-cat-${c}`} onClick={() => set({ category: c })} style={{
            padding: '6px 12px', borderRadius: 16, cursor: 'pointer', fontSize: 12, fontFamily: sans,
            border: `1px solid ${q.category === c ? GOLD : '#2A2A2A'}`, background: q.category === c ? 'rgba(212,160,77,0.12)' : 'transparent', color: q.category === c ? GOLD : '#BDBDBD',
          }}>{c}</button>
        ))}
      </div>
      <p data-testid="library-count" style={{ fontFamily: sans, fontSize: 12, color: MUTED }}>{rows.length} of {Object.keys(SCENARIOS).length} days</p>

      {rows.length === 0 ? (
        <p style={{ fontFamily: sans, fontSize: 14, color: MUTED }}>No day matches. <button onClick={() => setQ(EMPTY_QUERY)} style={{ background: 'none', border: 'none', color: GOLD, cursor: 'pointer', fontSize: 14 }}>Clear filters</button></p>
      ) : (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px', marginTop: '8px' }}>
          {rows.map(([id, s]) => <Card key={id} id={id} s={s} plays={played.get(id) ?? 0} />)}
        </section>
      )}
    </>
  )
}

function Card({ id, s, plays }: { id: string; s: ScenarioInfo; plays: number }) {
  return (
    <article data-testid={`scenario-${id}`} style={{ background: '#0A0A0A', border: '1px solid #1F1F1F', borderRadius: '10px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontFamily: sans, fontSize: '10px', fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: GOLD }}>{id} · {s.market.exchange} · {s.dateLabel}</div>
        <span style={{ fontFamily: sans, fontSize: 10, color: plays ? '#5AB088' : MUTED, whiteSpace: 'nowrap' }}>{plays ? `✓ played ${plays}×` : s.category}</span>
      </div>
      <div>
        <h2 style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: '22px', fontWeight: 500, margin: 0 }}>{s.title}</h2>
        <div style={{ fontFamily: sans, fontSize: '13px', color: MUTED, marginTop: '2px' }}>{s.subtitle}</div>
      </div>
      <p style={{ fontFamily: sans, fontSize: '13px', lineHeight: 1.6, margin: 0 }}>{s.briefing}</p>
      <p style={{ fontFamily: sans, fontSize: '13px', lineHeight: 1.6, margin: 0, color: '#C8C8C8' }}><b>Your task:</b> {s.objective}</p>
      <div style={{ fontFamily: sans, fontSize: '12px', color: MUTED }}>
        Difficulty {'●'.repeat(s.difficulty)}{'○'.repeat(5 - s.difficulty)} · {Object.keys(s.dataset.timeline).length} stocks · {s.market.currency} · {s.market.tz}
      </div>
      <p style={{ fontFamily: sans, fontSize: '11px', color: '#6A6A6A', lineHeight: 1.5, margin: 0 }}>{s.dataNote}</p>
      <div style={{ marginTop: 'auto', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <Link href={`/sim/${id}/live`} style={{ fontFamily: sans, fontSize: '13px', fontWeight: 600, color: '#000', background: GOLD, borderRadius: '6px', padding: '8px 14px', textDecoration: 'none' }}>Play</Link>
        <Link href={`/sim/${id}/live?mode=reactive`} title="Prices react to your orders and a crowd of simulated traders" style={{ fontFamily: sans, fontSize: '13px', color: GOLD, border: `1px solid ${GOLD}66`, borderRadius: '6px', padding: '8px 14px', textDecoration: 'none' }}>Reactive market</Link>
        {s.hasPrepRoom && <Link href={`/sim/${id}/prep`} style={{ fontFamily: sans, fontSize: '13px', color: GOLD, border: `1px solid ${GOLD}66`, borderRadius: '6px', padding: '8px 14px', textDecoration: 'none' }}>Prep room</Link>}
      </div>
    </article>
  )
}
