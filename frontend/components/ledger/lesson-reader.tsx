'use client'

// The written lesson for a Ledger lecture: the text, its glossary and one check
// question. Answering correctly marks the lesson done in the player's progress.
// Content: lib/data/ledger-content.ts. Written by Claude (2026-12-04).

import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import type { LectureCase } from '@/types/ledger'
import { useProgress } from '@/lib/progress/use-progress'

const ink = '#3a2818'

export function LessonReader({ lecture }: { lecture: LectureCase }) {
  const { data, markLessonDone } = useProgress()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  if (!lecture.bodyMd) return null
  const done = data.lessonsDone.includes(lecture.id)
  const check = lecture.check

  return (
    <div data-testid="lesson-reader" style={{ marginBottom: 16, fontFamily: 'Garamond, serif', color: ink }}>
      {lecture.summary && <p style={{ fontStyle: 'italic', fontSize: 13, lineHeight: 1.5, margin: '0 0 8px' }}>{lecture.summary}</p>}
      <button onClick={() => setOpen(o => !o)} style={{
        background: 'none', border: '1px solid rgba(139,0,0,0.4)', borderRadius: 4, padding: '5px 10px', cursor: 'pointer',
        fontFamily: 'var(--font-geist-sans), sans-serif', fontSize: 10, fontWeight: 700, letterSpacing: '0.16em', color: '#8B0000', textTransform: 'uppercase',
      }}>{open ? 'Hide the lesson' : `Read the lesson${done ? ' ✓' : ''}`}</button>

      {open && (
        <div style={{ marginTop: 10, maxHeight: 260, overflowY: 'auto', paddingRight: 6, fontSize: 13, lineHeight: 1.55 }}>
          <ReactMarkdown>{lecture.bodyMd}</ReactMarkdown>
          {lecture.glossary && lecture.glossary.length > 0 && (
            <dl style={{ marginTop: 10 }}>
              {lecture.glossary.map(g => (
                <div key={g.term} style={{ marginBottom: 4 }}><dt style={{ display: 'inline', fontWeight: 700 }}>{g.term}: </dt><dd style={{ display: 'inline', margin: 0 }}>{g.def}</dd></div>
              ))}
            </dl>
          )}
          {check && (
            <div style={{ marginTop: 12, padding: 10, border: '1px dashed rgba(60,30,15,0.35)', borderRadius: 4 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Check: {check.question}</div>
              {check.options.map((o, i) => {
                const chosen = picked === i
                const right = i === check.answer
                return (
                  <button key={i} data-testid={`check-option-${i}`} onClick={() => { setPicked(i); if (right) markLessonDone(lecture.id) }} style={{
                    display: 'block', width: '100%', textAlign: 'left', margin: '4px 0', padding: '6px 8px', cursor: 'pointer', borderRadius: 4,
                    fontFamily: 'Garamond, serif', fontSize: 13, color: ink,
                    background: chosen ? (right ? 'rgba(16,120,60,0.12)' : 'rgba(139,0,0,0.10)') : 'transparent',
                    border: `1px solid ${chosen ? (right ? '#107A3C' : '#8B0000') : 'rgba(60,30,15,0.25)'}`,
                  }}>{String.fromCharCode(65 + i)}. {o}</button>
                )
              })}
              {picked !== null && (
                <p data-testid="check-feedback" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
                  {picked === check.answer ? 'Correct. ' : 'Not quite. '}{check.why}{picked === check.answer ? ' Lesson marked as done.' : ''}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
