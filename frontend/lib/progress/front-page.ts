// The dashboard's lead story, written from the player's latest scored session.
// Every number in it comes from that session's scorecard; nothing is invented.
// Written by Claude (2026-12-06).

import type { SessionRecord } from './store'
import { SCENARIOS } from '@/lib/engine/scenarios'

export interface FrontPage { kicker: string; lead: string; turn: string; deck: string }

const PLURAL: Record<string, string> = {
  panic_sell: 'panic sells', revenge_trade: 'revenge trades', averaging_down: 'averaging down',
  news_reflex: 'news reflexes', oversized_position: 'oversized positions', overtrading: 'overtrading',
}
const SINGLE: Record<string, string> = {
  panic_sell: 'a panic sell', revenge_trade: 'a revenge trade', averaging_down: 'averaging down',
  news_reflex: 'a news reflex', oversized_position: 'an oversized position', overtrading: 'overtrading',
}

const pts = (n: number) => `${Math.abs(n)} point${Math.abs(n) === 1 ? '' : 's'}`

export function frontPage(sessions: readonly SessionRecord[]): FrontPage {
  const last = sessions[sessions.length - 1]
  if (!last) return {
    kicker: 'First edition',
    lead: "The bell hasn't rung for you yet.",
    turn: 'Today it does.',
    deck: 'Pick a historic trading day, read the room before the open, and trade it to the close. Your first session writes this front page.',
  }
  const r = last.result
  const s = SCENARIOS[r.scenarioId]
  const vs = r.vsBuyAndHoldPts
  const lead = vs > 0 ? `You beat the market by ${pts(vs)}` : vs < 0 ? `The market beat you by ${pts(vs)}` : 'You matched the market'
  const flags = Object.entries((r.behaviour.events ?? {}) as Record<string, number>).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const total = flags.reduce((a, [, n]) => a + n, 0)
  const joiner = vs > 0 ? 'but' : 'and'
  const turn = total === 0
    ? (vs < 0 ? 'but every decision was clean.' : vs > 0 ? 'with a clean sheet.' : 'and every decision was clean.')
    : total === 1
      ? `${joiner} one decision was ${SINGLE[flags[0][0]] ?? 'flagged'}.`
      : `${joiner} ${total} decisions were flagged, mostly ${PLURAL[flags[0][0]] ?? flags[0][0]}.`
  const ret = r.financial.returnPct
  const place = vs > 0 ? `${pts(vs)} ahead of buy-and-hold` : vs < 0 ? `${pts(vs)} behind buy-and-hold` : 'level with buy-and-hold'
  const deck = `On ${s?.title ?? r.scenarioId}${s ? ` (${s.dateLabel})` : ''} you closed ${ret > 0 ? '+' : ''}${ret}%, ${place}.`
  return { kicker: `Lead story · ${r.scenarioId}`, lead: `${lead},`, turn, deck }
}
