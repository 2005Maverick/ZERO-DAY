'use client'

// The Agent Lab's result: the plain LLM's answer with every unsupported sentence
// marked, the agent system's full trace (Monitor's rules, each Research model call
// and tool call with its arguments and result, Coach's schema-checked output, the
// fallback rung), and one scorecard for both. Written by Claude (2026-12-06).

import { useState, type ReactNode } from 'react'
import type { LabResult, LabAgentRunView, LabScore } from '@/lib/agents/lab-types'
import type { CheckedSentence } from '@/lib/orus/market-facts'
import { Sheet, kicker, small, F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, UP, DOWN, RULE, PAPER_EDGE } from '@/components/app/desk'

const CSS = `
.zd-arms { display: grid; grid-template-columns: 1fr 1.25fr; gap: 20px; align-items: start; }
.zd-bad { text-decoration: underline wavy ${DOWN}; text-underline-offset: 4px; text-decoration-thickness: 1px; background: rgba(248,113,113,0.07); }
.zd-tag { font-family: var(--font-geist-mono); font-size: 9.5px; letter-spacing: .12em; text-transform: uppercase; color: ${DOWN}; border: 1px solid ${DOWN}55; padding: 1px 5px; margin-left: 6px; white-space: nowrap; vertical-align: 2px; }
.zd-step { animation: zd-in .45s both; }
@keyframes zd-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
.zd-score td, .zd-score th { padding: 10px 12px; border-top: 1px solid ${RULE}; text-align: left; vertical-align: top; }
@media (max-width: 980px) { .zd-arms { grid-template-columns: 1fr; } }
`

export function Results({ r }: { r: LabResult }) {
  return (
    <div data-testid="lab-results">
      <style>{CSS}</style>
      <div className="zd-arms">
        <PlainArm r={r} />
        <AgentArm r={r} />
      </div>
      <Scorecard r={r} />
      <GroundTruth r={r} />
    </div>
  )
}

// ── left: the plain LLM ──────────────────────────────────────
function PlainArm({ r }: { r: LabResult }) {
  const [showPrompt, setShowPrompt] = useState(false)
  return (
    <Sheet testId="arm-plain" style={{ padding: '22px 24px' }}>
      <div style={kicker}>A · A plain LLM</div>
      <div style={{ fontFamily: F.serif, fontSize: 22, fontWeight: 600, color: INK, marginTop: 6 }}>One call. No data. No checks.</div>
      <div style={{ ...small, marginTop: 6 }}>{r.plain.model} · {r.plain.score.tokens} tokens · {(r.plain.score.latencyMs / 1000).toFixed(1)} s</div>
      <button onClick={() => setShowPrompt(v => !v)} style={{ ...small, background: 'none', border: 0, padding: 0, marginTop: 12, color: AMBER, cursor: 'pointer' }}>
        {showPrompt ? '▾' : '▸'} What it was told
      </button>
      {showPrompt && (
        <pre style={{ whiteSpace: 'pre-wrap', fontFamily: F.mono, fontSize: 12, lineHeight: 1.5, color: INK_SOFT, background: '#050403', border: `1px solid ${PAPER_EDGE}`, padding: 12, marginTop: 8 }}>
          {`[system] ${r.plain.system}\n\n${r.plain.prompt}`}
        </pre>
      )}
      <div style={{ marginTop: 14 }}>
        {r.plain.text === null
          ? <p style={{ fontFamily: F.book, fontSize: 17, color: DOWN }}>The call failed ({r.plain.error}). A plain LLM has nothing to fall back on, so you get nothing.</p>
          : <Marked sentences={r.plain.score.sentences} />}
      </div>
      <div style={{ ...small, fontSize: 9.5, marginTop: 10, textTransform: 'none', letterSpacing: '0.04em' }}>Markdown formatting removed for reading; the words are the model&apos;s own.</div>
      <Verdict score={r.plain.score} />
    </Sheet>
  )
}

function Marked({ sentences }: { sentences: CheckedSentence[] }) {
  return (
    <div style={{ fontFamily: F.book, fontSize: 17, lineHeight: 1.65, color: INK_SOFT }}>
      {sentences.map((s, i) => s.text === '\n'
        ? <div key={i} style={{ height: 10 }} />
        : <span key={i}>{s.supported ? s.text : <span className="zd-bad">{s.text}<span className="zd-tag">not in the data</span></span>}{' '}</span>)}
    </div>
  )
}

function Verdict({ score }: { score: LabScore }) {
  const ok = score.unsupported === 0
  return (
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${RULE}`, fontFamily: F.mono, fontSize: 12, color: ok ? UP : DOWN }}>
      {score.withFigures === 0 ? 'No figures quoted.' : `${score.withFigures - score.unsupported} of ${score.withFigures} sentences with figures are backed by the data${ok ? '.' : `; ${score.unsupported} are not.`}`}
    </div>
  )
}

// ── right: the agent system ─────────────────────────────────
function AgentArm({ r }: { r: LabResult }) {
  const fb = r.agent.feedback
  let i = 0
  const delay = () => ({ animationDelay: `${(i++) * 0.12}s` })
  return (
    <Sheet testId="arm-agent" style={{ padding: '22px 24px', borderColor: `${CRIMSON}55` }}>
      <div style={kicker}>B · The agent system</div>
      <div style={{ fontFamily: F.serif, fontSize: 22, fontWeight: 600, color: INK, marginTop: 6 }}>Detect, research, coach, verify.</div>
      <div style={{ ...small, marginTop: 6 }}>{r.agent.score.modelCalls} model calls · {r.agent.score.toolCalls} tool calls · {r.agent.score.tokens} tokens · {(r.agent.score.latencyMs / 1000).toFixed(1)} s</div>

      <Stage n="1" title="Monitor" sub={`plain code · ${r.monitor.latencyMs} ms · 0 tokens`} style={delay()}>
        <div style={{ display: 'grid', gap: 4 }}>
          {r.monitor.rules.map(rule => (
            <div key={rule.kind} title={rule.rule} style={{ display: 'grid', gridTemplateColumns: '18px 1fr', gap: 8, fontFamily: F.book, fontSize: 14.5, color: rule.fired ? INK : INK_FAINT }}>
              <span style={{ color: rule.fired ? CRIMSON : INK_FAINT, fontFamily: F.mono }}>{rule.fired ? '●' : '○'}</span>
              <span><b style={{ fontWeight: 600 }}>{rule.label}</b> <span style={{ color: INK_FAINT }}>· {rule.rule}</span></span>
            </div>
          ))}
        </div>
        {r.monitor.event
          ? <p style={{ fontFamily: F.book, fontSize: 15.5, color: INK, margin: '10px 0 0' }}>{r.monitor.event.summary}</p>
          : <p style={{ fontFamily: F.book, fontSize: 15.5, color: UP, margin: '10px 0 0' }}>No rule fired. The system stops here: no agent runs, no tokens are spent, and it doesn&apos;t invent a problem.</p>}
      </Stage>

      {r.agent.path !== 'rejected' && (
        <>
          <Stage n="2" title="Research agent" sub={runSub(r.agent.research)} style={delay()} failed={r.agent.research?.status !== 'ok'}>
            {r.agent.research ? <Trace run={r.agent.research} /> : <p style={{ fontFamily: F.book, color: DOWN, margin: 0 }}>Cut off: {r.agent.notes.join(' ')}</p>}
            {r.agent.research?.status === 'ok' && r.agent.research.output != null && (
              <div style={{ marginTop: 10, borderLeft: `2px solid ${AMBER}`, paddingLeft: 12 }}>
                <div style={{ ...small, color: AMBER }}>Findings (every number copied from a tool result)</div>
                <p style={{ fontFamily: F.book, fontSize: 15.5, color: INK_SOFT, margin: '4px 0' }}>{(r.agent.research.output as { summary: string }).summary}</p>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {(r.agent.research.output as { evidence: { fact: string; tool: string }[] }).evidence.map((e, k) => (
                    <li key={k} style={{ fontFamily: F.book, fontSize: 14.5, color: INK_SOFT }}>{e.fact} <span style={{ fontFamily: F.mono, fontSize: 11, color: INK_FAINT }}>← {e.tool}</span></li>
                  ))}
                </ul>
              </div>
            )}
          </Stage>

          <Stage n="3" title="Coach agent" sub={runSub(r.agent.coach)} style={delay()} failed={r.agent.coach?.status !== 'ok'}>
            {r.agent.coach?.status === 'ok'
              ? <p style={{ ...small, textTransform: 'none', letterSpacing: '0.02em', fontSize: 12, margin: 0 }}>Output was forced into the schema {'{ message, severity, question }'} and checked again after decoding.</p>
              : <p style={{ fontFamily: F.book, fontSize: 15, color: DOWN, margin: 0 }}>{r.agent.coach?.error ?? 'The coach did not answer in time.'}</p>}
          </Stage>

          <Stage n="4" title="Fallback ladder" sub={`path taken: ${r.agent.path.replace('_', ' ')}`} style={delay()}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {([['full', 'Research + Coach'], ['monitor_only', 'Coach on Monitor’s facts'], ['template', 'Fixed text from the rule']] as const).map(([p, label]) => (
                <span key={p} style={{
                  fontFamily: F.mono, fontSize: 11.5, padding: '6px 10px', borderRadius: 2,
                  border: `1px solid ${r.agent.path === p ? AMBER : PAPER_EDGE}`, color: r.agent.path === p ? AMBER : INK_FAINT,
                  background: r.agent.path === p ? 'rgba(255,184,48,0.08)' : 'transparent',
                }}>{p.replace('_', ' ')} · {label}</span>
              ))}
            </div>
            {r.agent.notes.length > 0 && <p style={{ fontFamily: F.mono, fontSize: 11.5, color: INK_FAINT, margin: '8px 0 0' }}>{r.agent.notes.join(' · ')}</p>}
          </Stage>

          {fb && (
            <div className="zd-step" style={{ ...delay(), marginTop: 16, padding: '16px 18px', background: 'rgba(220,38,38,0.06)', border: `1px solid ${CRIMSON}55` }}>
              <div style={{ ...small, color: fb.severity === 'warning' ? DOWN : fb.severity === 'caution' ? AMBER : UP }}>What you see · {fb.severity}</div>
              <div style={{ marginTop: 6 }}><Marked sentences={r.agent.score.sentences.filter(s => fb.message.includes(s.text) || fb.question.includes(s.text))} /></div>
            </div>
          )}
        </>
      )}
      <Verdict score={r.agent.score} />
    </Sheet>
  )
}

const runSub = (run: LabAgentRunView | null) => !run ? 'cut off' : `${run.model ?? ''} · ${run.status} · ${run.usage.promptTokens + run.usage.completionTokens} tokens · ${(run.usage.latencyMs / 1000).toFixed(1)} s`

function Stage({ n, title, sub, children, style, failed }: { n: string; title: string; sub: string; children: ReactNode; style?: React.CSSProperties; failed?: boolean }) {
  return (
    <section className="zd-step" style={{ ...style, marginTop: 18, paddingTop: 14, borderTop: `1px solid ${RULE}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10 }}>
        <span style={{ fontFamily: F.display, fontSize: 22, color: failed ? DOWN : CRIMSON, lineHeight: 1 }}>{n}</span>
        <span style={{ fontFamily: F.serif, fontSize: 18, fontWeight: 600, color: INK }}>{title}</span>
        <span style={{ ...small, fontSize: 10, color: failed ? DOWN : INK_FAINT }}>{sub}</span>
      </div>
      {children}
    </section>
  )
}

/** Each model call and the tool calls it made, with arguments and results. */
function Trace({ run }: { run: LabAgentRunView }) {
  if (run.steps.length === 0) return <p style={{ fontFamily: F.book, color: DOWN, margin: 0 }}>{run.error}</p>
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
      {run.steps.map((s, k) => s.type === 'model' ? (
        <li key={k} style={{ fontFamily: F.mono, fontSize: 12, color: INK_SOFT }}>
          <span style={{ color: AMBER }}>model</span> · {s.latencyMs} ms · {(s.promptTokens ?? 0) + (s.completionTokens ?? 0)} tok
          {s.toolCalls && s.toolCalls.length > 0 && <> → asks for {s.toolCalls.map(c => c.name).join(', ')}</>}
          {s.text ? <> · “{s.text.slice(0, 120)}”</> : null}
        </li>
      ) : (
        <li key={k}>
          <details style={{ fontFamily: F.mono, fontSize: 12, color: s.error ? DOWN : INK_SOFT, paddingLeft: 14, borderLeft: `1px solid ${PAPER_EDGE}` }}>
            <summary style={{ cursor: 'pointer' }}><span style={{ color: s.error ? DOWN : UP }}>tool</span> {s.name}({compact(s.args)}) · {s.latencyMs} ms {s.error ? `· ${s.error}` : ''}</summary>
            {s.result !== undefined && <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', color: INK_FAINT, fontSize: 11.5 }}>{JSON.stringify(s.result, null, 1).slice(0, 1200)}</pre>}
          </details>
        </li>
      ))}
    </ol>
  )
}

const compact = (v: unknown) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  return s.length > 70 ? `${s.slice(0, 70)}…` : s
}

// ── the scorecard ────────────────────────────────────────────
function Scorecard({ r }: { r: LabResult }) {
  const p = r.plain.score, a = r.agent.score
  const rows: [string, ReactNode, ReactNode][] = [
    ['Sentences quoting a figure', p.withFigures, a.withFigures],
    ['…that the data does not support', <Bad key="p" n={p.unsupported} />, <Bad key="a" n={a.unsupported} />],
    ['Decided whether anything was wrong', 'by guessing, every time', r.monitor.event ? `by rule: ${r.monitor.rules.find(x => x.fired)?.label}` : 'by rule: nothing wrong, stopped'],
    ['Looked at the market data', 'no (it only has what you typed)', r.agent.path === 'rejected' ? 'not needed: the rules found nothing to research' : `${a.toolCalls} tool call${a.toolCalls === 1 ? '' : 's'}, cut at ${r.decision.time}`],
    ['Could use hindsight', 'yes: its training data knows how the day ended', 'no: the tools can’t see past the decision'],
    ['Output format enforced', 'no', 'yes: schema-constrained, then validated'],
    ['If a model fails', 'you get nothing', r.agent.path === 'rejected' ? 'no model was needed this time' : `fallback ladder (this run: ${r.agent.path.replace('_', ' ')})`],
    ['Model calls · tokens', `${p.modelCalls} · ${p.tokens}`, `${a.modelCalls} · ${a.tokens}`],
    ['Time', secs(p.latencyMs), secs(a.latencyMs)],
    ['Trace you can audit', 'none', 'every step above'],
  ]
  return (
    <Sheet testId="lab-scorecard" style={{ marginTop: 22, padding: '20px 22px' }}>
      <div style={kicker}>Scorecard · same decision, same yardstick</div>
      <table className="zd-score" style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontFamily: F.book, fontSize: 15.5, color: INK_SOFT }}>
        <thead><tr style={{ ...small }}><th style={{ fontWeight: 400 }} /><th style={{ fontWeight: 400 }}>A · Plain LLM</th><th style={{ fontWeight: 400, color: CRIMSON }}>B · Agent system</th></tr></thead>
        <tbody>{rows.map(([k, x, y]) => <tr key={k}><td style={{ color: INK }}>{k}</td><td>{x}</td><td style={{ color: INK }}>{y}</td></tr>)}</tbody>
      </table>
    </Sheet>
  )
}

const secs = (ms: number) => (ms < 100 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`)

const Bad = ({ n }: { n: number }) => <span style={{ fontFamily: F.mono, color: n ? DOWN : UP }}>{n}</span>

function GroundTruth({ r }: { r: LabResult }) {
  return (
    <details style={{ marginTop: 14 }}>
      <summary style={{ ...small, cursor: 'pointer', color: AMBER }}>The yardstick: what the data said at {r.decision.time} {r.decision.tz}</summary>
      <p style={{ fontFamily: F.book, fontSize: 15, color: INK_FAINT, margin: '8px 0' }}>{r.groundTruth.note} A sentence passes when each of its numbers matches one of these (rounding allowed) and names the right stock or index.</p>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: F.mono, fontSize: 11.5, color: INK_SOFT, background: '#050403', border: `1px solid ${PAPER_EDGE}`, padding: 12, maxHeight: 360, overflow: 'auto' }}>{JSON.stringify(r.groundTruth.facts, null, 1)}</pre>
    </details>
  )
}
