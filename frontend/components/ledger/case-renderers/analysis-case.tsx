'use client'

// A chart-pattern case: what the pattern is, how to spot it, and how it fails.
// Content from lib/data/ledger-content.ts (2026-12-04, Claude); it used to say
// "will be archived here" behind a "Locked" stamp.

import ReactMarkdown from 'react-markdown'
import type { AnalysisCase } from '@/types/ledger'

interface Props {
  ledgerCase: AnalysisCase
}

const ink = '#3a2818'
const kicker: React.CSSProperties = {
  fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: '10px', letterSpacing: '0.28em',
  color: '#8B0000', fontWeight: 700, textTransform: 'uppercase', marginBottom: '10px',
}

export function AnalysisCaseRenderer({ ledgerCase }: Props) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', width: '100%', height: '100%' }}>
      <div style={{ position: 'relative', padding: '36px 32px 28px', borderRight: '1px solid rgba(60, 30, 15, 0.18)', overflowY: 'auto' }}>
        <div style={{ fontFamily: '"Big Caslon", Caslon, Garamond, serif', fontStyle: 'italic', fontSize: '22px', color: '#1a1a1a', marginBottom: '18px' }}>
          PATTERN № {ledgerCase.number.toString().padStart(3, '0')}
        </div>
        <h2 style={{ fontFamily: 'var(--font-anton), sans-serif', fontSize: 'clamp(28px, 3vw, 40px)', color: '#1a1a1a', letterSpacing: '0.02em', lineHeight: 1, margin: '0 0 16px', textTransform: 'uppercase' }}>
          {ledgerCase.title}
        </h2>
        {ledgerCase.summary && <p style={{ fontFamily: 'Garamond, serif', fontStyle: 'italic', fontSize: '14px', color: ink, lineHeight: 1.5 }}>{ledgerCase.summary}</p>}
        <div data-testid="pattern-body" style={{ fontFamily: 'Garamond, serif', fontSize: '13px', color: ink, lineHeight: 1.6 }}>
          {ledgerCase.bodyMd ? <ReactMarkdown>{ledgerCase.bodyMd}</ReactMarkdown> : <p>This pattern has not been written up yet.</p>}
        </div>
      </div>

      <div style={{ padding: '36px 32px 28px', overflowY: 'auto', fontFamily: 'Garamond, serif', color: ink }}>
        {ledgerCase.howToSpot && ledgerCase.howToSpot.length > 0 && (
          <>
            <div style={kicker}>How to spot it</div>
            <ol style={{ paddingLeft: '18px', margin: '0 0 22px', fontSize: '13px', lineHeight: 1.55 }}>
              {ledgerCase.howToSpot.map((h, i) => <li key={i} style={{ marginBottom: '6px' }}>{h}</li>)}
            </ol>
          </>
        )}
        {ledgerCase.failureMode && (
          <>
            <div style={kicker}>How it fails</div>
            <p style={{ fontSize: '13px', lineHeight: 1.55, margin: 0 }}>{ledgerCase.failureMode}</p>
          </>
        )}
        <p style={{ fontSize: '12px', fontStyle: 'italic', marginTop: '22px', color: '#604838' }}>
          Chart patterns are probabilities, not promises. Practise spotting them in the Academy&apos;s Pattern Match drill.
        </p>
      </div>
    </div>
  )
}
