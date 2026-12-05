'use client'

// "How others did" on the debrief, for your latest full-day session of this day.
// Written by Claude (2026-12-04).

import { HowOthersDid } from '@/components/app/how-others-did'
import { useProgress } from '@/lib/progress/use-progress'

export function DebriefComparison({ scenarioId }: { scenarioId: string }) {
  const { sessions, loaded } = useProgress()
  if (!loaded) return null
  const mine = [...sessions].reverse().find(s => s.result.scenarioId === scenarioId && s.result.reachedClose)
  return <div style={{ marginTop: 16 }}><HowOthersDid scenarioId={scenarioId} myReturnPct={mine?.result.financial.returnPct ?? null} /></div>
}
