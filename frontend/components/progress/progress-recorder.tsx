'use client'

// Records a finished live session in the player's progress (lib/progress), scored
// in the browser with the same scorecard() the server runs at session end, so the
// numbers match /progress. Forfeited sessions are not scored (as on the server).
// Mount inside LiveSessionProvider. Written by Claude (2026-12-04).

import { useEffect, useRef } from 'react'
import { useLiveSession, savedServerSessionId } from '@/lib/contexts/live-session-context'
import { scorecard } from '@/lib/scoring/scorecard'
import { updateProgress } from '@/lib/progress/use-progress'
import { recordSession } from '@/lib/progress/store'
import { saveTraceFor } from '@/lib/behavior/tracer'

export function ProgressRecorder() {
  const { state, journal, scenario } = useLiveSession()
  const done = useRef(false)
  const startedAt = useRef(new Date().toISOString())

  useEffect(() => {
    if (state.status !== 'CLOSED' || done.current || journal.length === 0) return
    done.current = true
    try {
      const result = scorecard(journal, scenario.dataset)
      const id = savedServerSessionId(state.scenarioId) ?? `local-${state.scenarioId}-${startedAt.current}`
      updateProgress(p => recordSession(p, { id, ended_at: new Date().toISOString(), result, source: 'local' }, new Date()))
      saveTraceFor(state.scenarioId)
    } catch (e) {
      console.error('[progress] could not score the session:', e)
    }
  }, [state.status, state.scenarioId, journal, scenario.dataset])

  return null
}
