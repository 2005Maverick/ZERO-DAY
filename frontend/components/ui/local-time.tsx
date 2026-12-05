'use client'

// A date/time in the VIEWER's time zone without a hydration mismatch. The server
// (Vercel, UTC) and the browser (e.g. IST) format the same instant differently, which
// threw React error #418 on /progress (live test 2026-12-05). The server and the first
// client render print the date alone in UTC; the local time fills in after mount.
// Written by Claude (2026-12-05).

import { useEffect, useState } from 'react'

const FORMAT: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

export function LocalTime({ iso, locale = 'en-IN' }: { iso: string; locale?: string }) {
  const d = new Date(iso)
  const [text, setText] = useState(() => d.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' }))
  useEffect(() => { setText(new Date(iso).toLocaleString(locale, FORMAT)) }, [iso, locale])
  return <time dateTime={iso}>{text}</time>
}
