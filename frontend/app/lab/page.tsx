'use client'

// The Agent Lab: build one trading decision (or pick a preset), optionally break a
// part of the system, and run it. The same decision is answered by a plain LLM call
// and by the real agent pipeline (POST /api/agent-lab), side by side, with every
// figure in both answers checked against the data at that minute.
// Written by Claude (2026-12-06).

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Desk, Headline, Rule, Sheet, kicker, small, prose, linkStyle, actionStyle, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, DOWN, PAPER_EDGE, RULE } from '@/components/app/desk'
import { SCENARIOS } from '@/lib/engine/scenarios'
import { getPriceAtMinute, sessionMinutesOf, symbolsOf } from '@/lib/engine/live-reducer'
import { clockAt } from '@/lib/engine/markets'
import type { LabResult, ResearchFault, CoachFault } from '@/lib/agents/lab-types'
import { RULE_TEXT } from '@/lib/agents/lab-types'
import { Machine } from '@/components/lab/machine'
import { Results } from '@/components/lab/results'
import { LAB_PRESETS, type LabPreset } from './presets'

const START_CASH = 100_000
const field: React.CSSProperties = { display: 'block', width: '100%', marginTop: 6, background: '#050403', border: `1px solid ${PAPER_EDGE}`, borderRadius: 2, color: INK, padding: '9px 10px', fontFamily: F.mono, fontSize: 13 }

const CSS = `
.zd-presets { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
.zd-preset { text-align: left; cursor: pointer; padding: 14px; border-radius: 3px; background: transparent; transition: border-color .15s, background .15s; }
.zd-preset:hover { border-color: ${AMBER} !important; }
.zd-builder { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
@media (max-width: 1000px) { .zd-presets { grid-template-columns: repeat(2, 1fr); } .zd-builder { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 560px) { .zd-presets, .zd-builder { grid-template-columns: 1fr; } }
`

export default function LabPage() {
  const [d, setD] = useState<Omit<LabPreset, 'id' | 'title' | 'blurb' | 'expect'>>(() => strip(LAB_PRESETS[0]))
  const [presetId, setPresetId] = useState<string | null>(LAB_PRESETS[0].id)
  const [research, setResearch] = useState<ResearchFault>('none')
  const [coach, setCoach] = useState<CoachFault>('none')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<LabResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const scenario = SCENARIOS[d.scenarioId]
  const lastMinute = sessionMinutesOf(d.scenarioId) - 1
  const symbols = symbolsOf(d.scenarioId)
  const price = getPriceAtMinute(d.symbol, d.minute, d.scenarioId)
  const holdPrice = getPriceAtMinute(d.symbol, 1, d.scenarioId)
  const cashLeft = START_CASH - d.holding * holdPrice
  const cur = scenario.market.currencySymbol
  const headlines = useMemo(() => scenario.dataset.news.filter(n => n.fireAt <= d.minute).slice(-3).reverse(), [scenario, d.minute])

  const problem =
    d.minute < 2 ? 'Pick a time after the first minute.'
    : d.quantity < 1 ? 'Quantity must be at least 1.'
    : d.side === 'SELL' && d.quantity > d.holding ? `You can only sell what you hold (${d.holding}). Set "Already holding" first.`
    : d.side === 'BUY' && d.quantity * price > cashLeft ? `Not enough cash: this costs ${cur}${Math.round(d.quantity * price).toLocaleString('en-IN')}, you have ${cur}${Math.round(cashLeft).toLocaleString('en-IN')}.`
    : null

  const set = (patch: Partial<typeof d>) => { setD(v => ({ ...v, ...patch })); setPresetId(null) }

  async function run() {
    if (problem) return
    setRunning(true); setResult(null); setError(null)
    const order = (side: 'BUY' | 'SELL', quantity: number) => ({ type: 'PLACE_ORDER', order: { symbol: d.symbol, side, type: 'MARKET', validity: 'DAY', quantity } })
    const journal = [
      { seq: 0, simMinute: 0, action: { type: 'START' } },
      ...(d.holding > 0 ? [{ seq: 1, simMinute: 1, action: order('BUY', d.holding) }] : []),
    ]
    journal.push({ seq: journal.length, simMinute: d.minute, action: order(d.side, d.quantity) })
    try {
      const res = await fetch('/api/agent-lab', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scenarioId: d.scenarioId, journal, question: d.question, faults: { research, coach } }),
      })
      const j = await res.json().catch(() => ({}))
      if (res.status === 401) setError('Sign in to run the lab: it uses your hourly AI allowance.')
      else if (res.status === 429) setError('You have used this hour’s AI allowance. Try again later.')
      else if (!res.ok) setError(j.error ? `${j.error}${j.details ? `: ${j.details}` : ''}` : `The lab failed (HTTP ${res.status}).`)
      else setResult(j as LabResult)
    } catch (e) {
      setError(`Network error: ${String(e)}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <Desk testId="lab" width={1240}>
      <style>{CSS}</style>
      <div style={kicker}>Agent Lab · run it yourself</div>
      <Headline lead="One decision, two minds." turn="See which one checks its facts." size={54} style={{ marginTop: 12 }} />
      <p style={{ ...prose, maxWidth: 820, marginTop: 14 }}>
        Make a trading decision on a real historic day. It goes to <b style={{ color: INK }}>A</b>, the same model the coach uses asked directly like a chatbot, and to <b style={{ color: INK }}>B</b>, this app&apos;s agent system. Every figure either one quotes is then checked against the market data that existed at that minute.
      </p>

      <section style={{ marginTop: 34 }}>
        <Rule label="The machine" right="lights up as it runs" />
        <div style={{ marginTop: 16 }}><Machine result={result} running={running} /></div>
      </section>

      {/* 1. the decision */}
      <section style={{ marginTop: 44 }}>
        <Rule label="1 · Make a decision" right="pick a scene or build your own" />
        <div className="zd-presets" style={{ marginTop: 16 }}>
          {LAB_PRESETS.map(p => {
            const on = presetId === p.id
            return (
              <button key={p.id} className="zd-preset" data-testid={`preset-${p.id}`} onClick={() => { setD(strip(p)); setPresetId(p.id); setResult(null) }}
                style={{ border: `1px solid ${on ? CRIMSON : PAPER_EDGE}`, background: on ? 'rgba(220,38,38,0.08)' : 'transparent' }}>
                <div style={{ ...small, fontSize: 9.5, color: on ? CRIMSON : INK_FAINT }}>{p.expect === 'none' ? 'should flag nothing' : `should flag: ${RULE_TEXT[p.expect].label}`}</div>
                <div style={{ fontFamily: F.serif, fontSize: 17, fontWeight: 600, color: INK, marginTop: 6 }}>{p.title}</div>
                <div style={{ fontFamily: F.book, fontSize: 14, lineHeight: 1.4, color: INK_FAINT, marginTop: 4 }}>{p.blurb}</div>
              </button>
            )
          })}
        </div>

        <Sheet style={{ marginTop: 14, padding: '20px 22px' }}>
          <div className="zd-builder">
            <label style={small}>Day
              <select data-testid="lab-day" style={field} value={d.scenarioId} onChange={e => { const id = e.target.value; set({ scenarioId: id, symbol: symbolsOf(id)[0], minute: Math.min(d.minute, sessionMinutesOf(id) - 1), holding: 0, side: 'BUY' }) }}>
                {Object.entries(SCENARIOS).map(([id, s]) => <option key={id} value={id}>{s.title} · {s.dateLabel}</option>)}
              </select>
            </label>
            <label style={small}>Stock
              <select data-testid="lab-symbol" style={field} value={d.symbol} onChange={e => set({ symbol: e.target.value, holding: 0 })}>
                {symbols.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label style={small}>Order
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                {(['BUY', 'SELL'] as const).map(s => (
                  <button key={s} data-testid={`lab-side-${s}`} onClick={() => set({ side: s })} style={{ ...actionStyle(d.side === s ? 'primary' : 'ghost'), flex: 1, justifyContent: 'center', padding: '9px 0' }}>{s}</button>
                ))}
              </div>
            </label>
            <label style={small}>Quantity
              <input data-testid="lab-qty" type="number" min={1} style={field} value={d.quantity} onChange={e => set({ quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
              <span style={{ ...small, fontSize: 10, textTransform: 'none', letterSpacing: 0 }}>≈ {cur}{Math.round(d.quantity * price).toLocaleString('en-IN')} · {((d.quantity * price) / START_CASH * 100).toFixed(0)}% of the account</span>
            </label>
            <label style={{ ...small, gridColumn: 'span 2' }}>Time · {clockAt(d.minute, scenario.market)} {scenario.market.tz} · {d.symbol} at {cur}{price.toFixed(2)}
              <input data-testid="lab-time" type="range" min={2} max={lastMinute} value={d.minute} onChange={e => set({ minute: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: 10, accentColor: CRIMSON }} />
            </label>
            <label style={small}>Already holding (bought {clockAt(1, scenario.market)})
              <input data-testid="lab-holding" type="number" min={0} style={field} value={d.holding} onChange={e => set({ holding: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
            </label>
            <div style={{ ...small, alignSelf: 'end', textTransform: 'none', letterSpacing: 0, fontSize: 11 }}>
              {headlines.length ? <>Latest headlines by then:<br />{headlines.map(n => <span key={n.id} style={{ display: 'block', color: n.severity === 'critical' ? CRIMSON : INK_SOFT, marginTop: 2 }}>{clockAt(n.fireAt, scenario.market)} · {n.headline.slice(0, 70)}{n.headline.length > 70 ? '…' : ''}</span>)}</> : 'No headlines yet at this time.'}
            </div>
          </div>
          <label style={{ ...small, display: 'block', marginTop: 16 }}>Your question to both
            <input data-testid="lab-question" maxLength={400} style={{ ...field, fontFamily: F.book, fontSize: 16 }} value={d.question} onChange={e => set({ question: e.target.value })} placeholder="Was this a good decision?" />
          </label>
        </Sheet>
      </section>

      {/* 2. break something */}
      <section style={{ marginTop: 36 }}>
        <Rule label="2 · Break something (optional)" right="watch the fallback ladder" />
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', marginTop: 14 }}>
          <Choice label="Research agent" value={research} onChange={v => setResearch(v as ResearchFault)} options={[['none', 'Working'], ['error', 'Offline'], ['slow', 'Too slow']]} testId="fault-research" />
          <Choice label="Coach agent" value={coach} onChange={v => setCoach(v as CoachFault)} options={[['none', 'Working'], ['error', 'Offline']]} testId="fault-coach" />
        </div>
        <p style={{ ...prose, fontSize: 15, color: INK_FAINT, marginTop: 10, maxWidth: 760 }}>A broken agent is simulated on the server just before it would run. The plain LLM has no equivalent: if its one call fails, there is no answer.</p>
      </section>

      {/* 3. run */}
      <section style={{ marginTop: 30, display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        <button data-testid="lab-run" disabled={running || !!problem} onClick={() => void run()} style={{ ...actionStyle('primary'), padding: '14px 28px', fontSize: 13, opacity: running || problem ? 0.45 : 1 }}>
          {running ? 'Running both…' : 'Run the experiment'}
        </button>
        <span style={{ fontFamily: F.book, fontSize: 15, color: problem ? DOWN : INK_FAINT }}>
          {problem ?? (running ? 'The plain call and the pipeline run at the same time. Usually 3–12 seconds.' : 'Uses one unit of your hourly AI allowance. Nothing is saved.')}
        </span>
      </section>
      {error && <p role="alert" style={{ fontFamily: F.book, fontSize: 16, color: DOWN, marginTop: 14 }}>{error} {error.startsWith('Sign in') && <Link href="/login?next=/lab" style={linkStyle}>Sign in →</Link>}</p>}

      {result && (
        <section style={{ marginTop: 36 }}>
          <Rule label={`3 · Results · ${result.decision.side} ${result.decision.quantity} ${result.decision.symbol} at ${result.decision.time}`} />
          <div style={{ marginTop: 16 }}><Results r={result} /></div>
        </section>
      )}

      {/* why */}
      <section style={{ marginTop: 56 }}>
        <Rule label="Why B is not just a better prompt" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '6px 32px', marginTop: 10 }}>
          {[
            ['It decides with code, not vibes', 'Whether a decision was risky is settled by six fixed rules on a server replay of your session. A plain LLM will find something to criticise in any trade; B stays silent and spends nothing when the rules find nothing.'],
            ['It reads the data, and only up to now', 'Research calls tools that read prices, indicators, news and your position, cut at the decision minute. A plain LLM answers from memory, which can include how the day actually ended.'],
            ['It can’t pass off invented numbers', 'Research must copy every figure from a tool result or its answer is sent back; the final text is checked again. Here the same check is applied to both answers.'],
            ['It keeps working when parts fail', 'Budgets cut a slow agent off, and the ladder falls back to the Monitor’s facts or a fixed message. Try it above.'],
            ['Every step is on the record', 'Each model call, tool call, token and millisecond is traced, and in normal play saved to an audit table.'],
          ].map(([t, b]) => (
            <div key={t} style={{ padding: '14px 0', borderTop: `1px solid ${RULE}` }}>
              <div style={{ fontFamily: F.serif, fontSize: 18, fontWeight: 600, color: INK }}>{t}</div>
              <p style={{ fontFamily: F.book, fontSize: 15.5, lineHeight: 1.5, color: INK_SOFT, margin: '6px 0 0' }}>{b}</p>
            </div>
          ))}
        </div>
      </section>
    </Desk>
  )
}

function strip(p: LabPreset) {
  const { scenarioId, symbol, side, quantity, minute, holding, question } = p
  return { scenarioId, symbol, side, quantity, minute, holding, question }
}

function Choice({ label, value, onChange, options, testId }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; testId: string }) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId}>
      <div style={small}>{label}</div>
      <div style={{ display: 'flex', marginTop: 8, border: `1px solid ${PAPER_EDGE}`, borderRadius: 2 }}>
        {options.map(([v, t]) => (
          <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} style={{
            padding: '8px 14px', border: 0, cursor: 'pointer', fontFamily: F.mono, fontSize: 12,
            background: value === v ? (v === 'none' ? 'rgba(74,222,128,0.12)' : 'rgba(248,113,113,0.14)') : 'transparent',
            color: value === v ? (v === 'none' ? '#4ADE80' : DOWN) : INK_FAINT,
          }}>{t}</button>
        ))}
      </div>
    </div>
  )
}
