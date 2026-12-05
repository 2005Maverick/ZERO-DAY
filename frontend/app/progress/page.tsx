import { createClient } from '@/lib/supabase/server'
import { GlobalNav } from '@/components/layout/global-nav'
import { isScorecard } from '@/lib/scoring/progression'
import { ProgressView } from '@/components/progress/progress-view'
import { LocalProgress } from '@/components/progress/local-progress'

// 5.3 scorecard + 5.4/7.4 progression dashboard. Server-rendered from the user's own
// sessions (RLS); every number was computed by the server by replay at session end.
// Written by Claude at Bhavya's request (2026-10-03).

export const dynamic = 'force-dynamic'

const MUTED = '#8A8A8A'

export default async function ProgressPage() {
  const supabase = await createClient()
  const { data } = await supabase.from('sessions')
    .select('id, scenario_id, status, started_at, ended_at, result')
    .order('started_at', { ascending: false }).limit(100)
  const rows = (data ?? []) as { id: string; scenario_id: string; status: string; started_at: string; ended_at: string | null; result: unknown }[]
  const hasServer = rows.some(r => isScorecard(r.result))

  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(212,160,77,0.06), transparent 55%), #000', color: '#E0E0E0' }}>
      <GlobalNav />
      <main style={{ maxWidth: '1100px', margin: '0 auto', padding: '96px 16px 64px' }}>
        <h1 style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: '34px', fontWeight: 500, margin: 0 }}>Your progress</h1>
        <p style={{ fontFamily: 'var(--font-inter), sans-serif', fontSize: '14px', color: MUTED, marginTop: '8px', maxWidth: '680px', lineHeight: 1.6 }}>
          Every number here is recomputed on the server from your session log when a session ends, so it is the same whether you look today or in a month.
        </p>

        {hasServer ? <ProgressView rows={rows} auditLinks /> : <LocalProgress />}
      </main>
    </div>
  )
}

