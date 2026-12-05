import { z } from 'zod'
import { ILLUSTRATIVE_LABEL, type DirectorPlan } from './index'
import { loadProgress, updateSettings, PROGRESS_KEY } from '@/lib/progress/store'

// Browser storage for the Director (ADR-017): the on/off switch, the plan of the
// session just played (for the debrief), and the last archetype (an input to the
// next plan). Invalid stored values are ignored with a warning.
// Written by Claude (2026-12-04).

const ENABLED_KEY = 'zdm-director-enabled'
const PLAN_KEY = 'zdm-director-last-plan'
const ARCHETYPE_KEY = 'zdm-last-archetype'

const ls = (): Storage | null => (typeof window === 'undefined' ? null : window.localStorage)

/**
 * On by default. One switch for the whole app: it is the Settings page's
 * "Director agent" toggle (lib/progress settings); the debrief's switch writes the same value.
 */
export function directorEnabled(): boolean {
  const store = ls()
  if (!store) return true
  if (store.getItem(ENABLED_KEY) === 'off') {           // migrate the old separate switch once
    try { store.setItem(PROGRESS_KEY, JSON.stringify(updateSettings(loadProgress(store), { directorEnabled: false }))); store.removeItem(ENABLED_KEY) } catch { /* keep reading below */ }
  }
  return loadProgress(store).settings.directorEnabled
}
export function setDirectorEnabled(on: boolean): void {
  try {
    const store = ls()
    if (!store) return
    store.setItem(PROGRESS_KEY, JSON.stringify(updateSettings(loadProgress(store), { directorEnabled: on })))
    window.dispatchEvent(new Event('zdm-progress-changed'))
  } catch (err) { console.warn('[director] could not save the switch:', err) }
}

const StoredPlan = z.object({
  planId: z.string(), scenarioId: z.string(), target: z.string().nullable(), basis: z.string(),
  items: z.array(z.union([
    z.object({ kind: z.literal('pause'), minute: z.number(), text: z.string() }),
    z.object({ kind: z.literal('pressure'), minute: z.number(), text: z.string(), label: z.literal(ILLUSTRATIVE_LABEL) }),
  ])),
})

export function saveLastPlan(plan: DirectorPlan): void {
  try { ls()?.setItem(PLAN_KEY, JSON.stringify(plan)) } catch (err) { console.warn('[director] could not save the plan:', err) }
}
export function readLastPlan(): DirectorPlan | null {
  const raw = ls()?.getItem(PLAN_KEY)
  if (!raw) return null
  try {
    const parsed = StoredPlan.safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data as DirectorPlan
  } catch { /* fall through */ }
  console.warn('[director] stored plan is invalid; ignoring it')
  return null
}

export function saveLastArchetype(archetype: string): void {
  try { ls()?.setItem(ARCHETYPE_KEY, archetype) } catch (err) { console.warn('[director] could not save the archetype:', err) }
}
export function readLastArchetype(): string | null {
  return ls()?.getItem(ARCHETYPE_KEY) ?? null
}
