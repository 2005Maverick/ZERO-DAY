'use client'

// Applies app-wide preferences from Settings: reduce motion sets a data attribute
// that globals.css uses to switch animations off. Written by Claude (2026-12-04).

import { useEffect } from 'react'
import { useProgress } from '@/lib/progress/use-progress'

export function PreferenceEffects() {
  const { settings, loaded } = useProgress()
  useEffect(() => {
    if (!loaded) return
    document.documentElement.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false'
  }, [settings.reduceMotion, loaded])
  return null
}
