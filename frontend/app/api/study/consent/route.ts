import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { DEMO_MODE } from '@/lib/auth/demo'
import { consentBody, CONSENT_VERSION } from '@/lib/study/consent'

// Study consent: GET my status, POST consent or withdraw (migration 20261204100000).
// Demo mode keeps consent in the browser instead (409 tells the client so).
// Written by Claude (2026-12-04).
async function user() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return { supabase, id: data.user?.id ?? null }
}

export async function GET() {
  if (DEMO_MODE) return NextResponse.json({ success: false, error: 'demo_mode', data: null }, { status: 200 })
  const { supabase, id } = await user()
  if (!id) return NextResponse.json({ success: false, error: 'not signed in' }, { status: 401 })
  const { data, error } = await supabase.from('profiles').select('consent_at, consent_version').maybeSingle()
  if (error) return NextResponse.json({ success: false, error: 'could not read consent' }, { status: 502 })
  const row = data as { consent_at: string | null; consent_version: string | null } | null
  return NextResponse.json({ success: true, data: { at: row?.consent_at ?? null, version: row?.consent_version ?? null, current: CONSENT_VERSION } })
}

export async function POST(req: Request) {
  if (DEMO_MODE) return NextResponse.json({ success: false, error: 'demo_mode' }, { status: 409 })
  const { supabase, id } = await user()
  if (!id) return NextResponse.json({ success: false, error: 'not signed in' }, { status: 401 })
  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ success: false, error: 'body must be JSON' }, { status: 400 }) }
  const b = consentBody.safeParse(raw)
  if (!b.success) return NextResponse.json({ success: false, error: b.error.issues.map(i => i.message).join('; ') }, { status: 400 })
  const call = b.data.action === 'consent'
    ? supabase.rpc('give_study_consent', { p_version: b.data.version })
    : supabase.rpc('withdraw_from_study', { p_delete_data: b.data.deleteData })
  const { data, error } = await call
  if (error) { console.error('[study/consent]', error.message); return NextResponse.json({ success: false, error: 'could not save' }, { status: 502 }) }
  return NextResponse.json({ success: true, data: b.data.action === 'consent' ? { at: data } : { deletedSessions: data } })
}
