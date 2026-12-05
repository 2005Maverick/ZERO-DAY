// Scenario library search and filters (Feb user-flow screen 5). Pure, tested.
// Written by Claude (2026-12-04).

import type { ScenarioInfo } from '@/lib/engine/scenarios'

export interface LibraryQuery { text: string; category: string; exchange: string; maxDifficulty: number; sort: 'date' | 'difficulty' | 'title' }
export const EMPTY_QUERY: LibraryQuery = { text: '', category: 'All', exchange: 'All', maxDifficulty: 5, sort: 'date' }

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

/** The scenario's date as a sortable number (from its daily data date, else its label). */
export function dateKey(s: ScenarioInfo): number {
  const t = Date.parse(s.dateLabel)
  return Number.isNaN(t) ? 0 : t
}

export function filterScenarios(all: Record<string, ScenarioInfo>, q: LibraryQuery): [string, ScenarioInfo][] {
  const words = norm(q.text).split(/\s+/).filter(Boolean)
  const rows = Object.entries(all).filter(([id, s]) => {
    if (q.category !== 'All' && s.category !== q.category) return false
    if (q.exchange !== 'All' && s.market.exchange !== q.exchange) return false
    if (s.difficulty > q.maxDifficulty) return false
    const hay = norm([id, s.title, s.subtitle, s.briefing, s.dateLabel, s.market.exchange, s.category, ...s.tags, ...Object.keys(s.dataset.timeline), ...Object.values(s.names)].join(' '))
    return words.every(w => hay.includes(w))
  })
  const by = {
    date: (a: [string, ScenarioInfo], b: [string, ScenarioInfo]) => dateKey(b[1]) - dateKey(a[1]),
    difficulty: (a: [string, ScenarioInfo], b: [string, ScenarioInfo]) => a[1].difficulty - b[1].difficulty || a[0].localeCompare(b[0]),
    title: (a: [string, ScenarioInfo], b: [string, ScenarioInfo]) => a[1].title.localeCompare(b[1].title),
  }[q.sort]
  return rows.sort(by)
}
