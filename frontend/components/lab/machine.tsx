'use client'

// The Agent Lab's map of the whole agentic system. During a run every node pulses;
// with a result each node shows what really happened to it (fired, skipped, failed,
// which fallback rung was taken). The second row lists the system's other agents and
// where each one runs in the app. Written by Claude (2026-12-06).

import Link from 'next/link'
import type { LabResult } from '@/lib/agents/lab-types'
import { F, INK, INK_SOFT, INK_FAINT, CRIMSON, AMBER, UP, DOWN, PAPER_EDGE, small } from '@/components/app/desk'

type NodeState = 'idle' | 'running' | 'ok' | 'fired' | 'clear' | 'skipped' | 'failed'

const COLORS: Record<NodeState, string> = { idle: PAPER_EDGE, running: AMBER, ok: UP, fired: CRIMSON, clear: UP, skipped: INK_FAINT, failed: DOWN }
const WORDS: Record<NodeState, string> = { idle: 'waiting', running: 'running', ok: 'done', fired: 'pattern found', clear: 'nothing wrong', skipped: 'not needed', failed: 'failed' }

function states(r: LabResult | null, running: boolean): Record<string, NodeState> {
  if (running) return { order: 'running', replay: 'running', monitor: 'running', research: 'running', coach: 'running', ladder: 'running', check: 'running' }
  if (!r) return { order: 'idle', replay: 'idle', monitor: 'idle', research: 'idle', coach: 'idle', ladder: 'idle', check: 'idle' }
  const rejected = r.agent.path === 'rejected'
  const ok = (run: LabResult['agent']['research']) => (run?.status === 'ok' ? 'ok' : 'failed')
  return {
    order: 'ok', replay: 'ok',
    monitor: r.monitor.event ? 'fired' : 'clear',
    research: rejected ? 'skipped' : r.agent.research ? ok(r.agent.research) : 'failed',
    coach: rejected ? 'skipped' : r.agent.coach ? ok(r.agent.coach) : 'failed',
    ladder: rejected ? 'skipped' : r.agent.path === 'full' ? 'ok' : 'fired',
    check: r.agent.score.unsupported ? 'failed' : 'ok',
  }
}

export function Machine({ result, running }: { result: LabResult | null; running: boolean }) {
  const st = states(result, running)
  const t = result?.agent.timings
  const nodes = [
    { id: 'order', title: 'Your order', sub: 'one decision, as a journal entry', kind: 'input', meta: result ? `${result.decision.side} ${result.decision.quantity} ${result.decision.symbol}` : '' },
    { id: 'replay', title: 'Server replay', sub: 'rebuilds the market you saw; the browser can’t fake prices', kind: 'code', meta: '' },
    { id: 'monitor', title: 'Monitor', sub: '6 deterministic rules · 0 tokens', kind: 'code', meta: t ? `${t.monitorMs} ms` : '' },
    { id: 'research', title: 'Research agent', sub: 'ReAct loop · 5 read-only tools · can’t see the future', kind: 'llm', meta: t && t.researchMs ? `${(t.researchMs / 1000).toFixed(1)} s` : '' },
    { id: 'coach', title: 'Coach agent', sub: 'one call · output locked to a schema', kind: 'llm', meta: t && t.coachMs ? `${(t.coachMs / 1000).toFixed(1)} s` : '' },
    { id: 'ladder', title: 'Fallback ladder', sub: 'full → monitor only → template', kind: 'code', meta: result && result.agent.path !== 'rejected' ? result.agent.path.replace('_', ' ') : '' },
    { id: 'check', title: 'Number check', sub: 'every figure vs the data at that minute', kind: 'code', meta: result ? `${result.agent.score.unsupported} unsupported` : '' },
  ]
  return (
    <div>
      <style>{`
        @keyframes zd-pulse { 0%,100% { box-shadow: 0 0 0 0 ${AMBER}55 } 50% { box-shadow: 0 0 0 6px ${AMBER}00 } }
        .zd-machine { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0; }
        .zd-node { position: relative; padding: 14px 12px 14px 14px; border: 1px solid; border-radius: 3px; margin-right: 18px; background: rgba(232,223,200,0.02); }
        .zd-node:not(:last-child)::after { content: '→'; position: absolute; right: -16px; top: 50%; transform: translateY(-50%); color: ${INK_FAINT}; font-family: var(--font-geist-mono); }
        @media (max-width: 1100px) { .zd-machine { grid-template-columns: repeat(2, 1fr); gap: 10px; } .zd-node { margin-right: 0; } .zd-node::after { display: none; } }
      `}</style>
      <div className="zd-machine" role="list" aria-label="The agent pipeline">
        {nodes.map(n => {
          const s = st[n.id]
          return (
            <div key={n.id} role="listitem" className="zd-node" data-testid={`node-${n.id}`} data-state={s} style={{ borderColor: COLORS[s], animation: s === 'running' ? 'zd-pulse 1.4s infinite' : undefined }}>
              <div style={{ ...small, fontSize: 9.5, color: n.kind === 'llm' ? AMBER : n.kind === 'code' ? INK_FAINT : INK_SOFT }}>{n.kind === 'llm' ? 'LLM' : n.kind === 'code' ? 'Plain code' : 'Input'}</div>
              <div style={{ fontFamily: F.serif, fontSize: 16, fontWeight: 600, color: INK, marginTop: 4, lineHeight: 1.15 }}>{n.title}</div>
              <div style={{ fontFamily: F.book, fontSize: 13, lineHeight: 1.35, color: INK_FAINT, marginTop: 4 }}>{n.sub}</div>
              <div style={{ fontFamily: F.mono, fontSize: 11, marginTop: 8, color: COLORS[s], minHeight: 14 }}>{s === 'idle' ? '' : WORDS[s]}{n.meta ? ` · ${n.meta}` : ''}</div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 14 }}>
        {[
          { title: 'ORUS supervisor', sub: 'routes each chat message to a specialist (tutor, sentiment, debrief, chat) with memory', where: 'Help chat, bottom right', href: '/dashboard' },
          { title: 'Debate: Bull · Bear · Judge', sub: 'two agents argue your position for 2–3 rounds, a judge decides', where: 'Live session → Challenge my position', href: '/scenarios' },
          { title: 'Director', sub: 'adds labelled pressure moments aimed at your weakest habit', where: 'Live sessions (Settings to switch off)', href: '/settings' },
          { title: 'Curriculum', sub: 'picks the next drill, lesson or day from your flagged habits', where: 'Dashboard → Editor’s picks', href: '/dashboard' },
        ].map(a => (
          <Link key={a.title} href={a.href} style={{ textDecoration: 'none', border: `1px dashed ${PAPER_EDGE}`, borderRadius: 3, padding: '12px 14px' }}>
            <div style={{ fontFamily: F.serif, fontSize: 15, fontWeight: 600, color: INK_SOFT }}>{a.title}</div>
            <div style={{ fontFamily: F.book, fontSize: 13, color: INK_FAINT, marginTop: 3, lineHeight: 1.35 }}>{a.sub}</div>
            <div style={{ ...small, fontSize: 9.5, marginTop: 6 }}>{a.where}</div>
          </Link>
        ))}
      </div>
    </div>
  )
}
