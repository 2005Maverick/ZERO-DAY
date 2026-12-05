import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { DEMO_MODE } from '@/lib/auth/demo'
import { getLeaderboard, type Rpc } from '@/lib/community/leaderboard'

// Thin wrapper (lib/community/leaderboard.ts). Signed-in users only; demo mode has no shared database.
// Written by Claude (2026-12-04).
export async function GET(req: Request) {
  if (DEMO_MODE) return NextResponse.json({ success: false, error: 'demo_mode', data: null }, { status: 200 })
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return NextResponse.json({ success: false, error: 'not signed in' }, { status: 401 })
  const rpc: Rpc = (name, args) => supabase.rpc(name, args) as unknown as ReturnType<Rpc>
  const r = await getLeaderboard(rpc, new URL(req.url).searchParams)
  return NextResponse.json(r.body, { status: r.status })
}
