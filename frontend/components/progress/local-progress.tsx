'use client'

// /progress without server sessions (demo mode, or not signed in): the sessions
// scored in this browser (lib/progress), shown with the same view. They used to be
// invisible here ("No scored sessions yet"). Written by Claude (2026-12-04).

import { useProgress } from '@/lib/progress/use-progress'
import { ProgressView } from './progress-view'

export function LocalProgress() {
  const { sessions, loaded } = useProgress()
  if (!loaded) return null
  return (
    <div data-testid="local-progress">
      {sessions.length > 0 && (
        <p style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: 12, color: '#D4A04D', marginTop: 16 }}>
          Showing sessions scored in this browser (same scorecard as the server). Sign in to keep them across devices and get the audit timeline.
        </p>
      )}
      <ProgressView rows={sessions} auditLinks={false} />
    </div>
  )
}
