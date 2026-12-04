import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { DEMO_MODE } from '@/lib/auth/demo'
import { setOptIn, type Rpc } from '@/lib/community/leaderboard'

// Opt in or out of the leaderboard (migration 20261204093000). Written by Claude (2026-12-04).
export async function POST(req: Request) {
  if (DEMO_MODE) return NextResponse.json({ success: false, error: 'demo_mode' }, { status: 409 })
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return NextResponse.json({ success: false, error: 'not signed in' }, { status: 401 })
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ success: false, error: 'body must be JSON' }, { status: 400 }) }
  const rpc: Rpc = (name, args) => supabase.rpc(name, args) as unknown as ReturnType<Rpc>
  const r = await setOptIn(rpc, body)
  return NextResponse.json(r.body, { status: r.status })
}
