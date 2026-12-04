import { describe, it, expect, vi } from 'vitest'
import { getLeaderboard, getOutcomes, setOptIn, percentileBand, type Rpc } from './leaderboard'

const ok = (data: unknown): Rpc => vi.fn(async () => ({ data, error: null }))
const q = (s: string) => new URLSearchParams(s)

describe('leaderboard handlers', () => {
  it('maps rows and passes validated args', async () => {
    const rpc = ok([{ rank: '1', display_name: 'Ana', is_me: true, sessions: '2', best_vs_hold_pts: '4.00', best_return_pct: '2.5', avg_discipline: null }])
    const r = await getLeaderboard(rpc, q('scenario=COV-20&limit=10'))
    expect(r.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('leaderboard', { p_scenario: 'COV-20', p_limit: 10 })
    expect(r.body).toEqual({ success: true, data: [{ rank: 1, displayName: 'Ana', isMe: true, sessions: 2, bestVsHoldPts: 4, bestReturnPct: 2.5, avgDiscipline: null }] })
  })

  it('rejects unknown scenarios and silly limits with 400, never calling the db', async () => {
    const rpc = ok([])
    expect((await getLeaderboard(rpc, q('scenario=NOPE'))).status).toBe(400)
    expect((await getLeaderboard(rpc, q('limit=9999'))).status).toBe(400)
    expect((await getOutcomes(rpc, q(''))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('hides database errors behind a clear message', async () => {
    const rpc: Rpc = async () => ({ data: null, error: { message: 'relation x does not exist' } })
    const r = await getLeaderboard(rpc, q(''))
    expect(r.status).toBe(502)
    expect(JSON.stringify(r.body)).not.toContain('relation')
  })

  it('opt-in validates the body', async () => {
    const rpc = ok(null)
    expect((await setOptIn(rpc, { show: 'yes' })).status).toBe(400)
    expect((await setOptIn(rpc, { show: true, displayName: 'x'.repeat(41) })).status).toBe(400)
    expect((await setOptIn(rpc, { show: true, displayName: ' Ana ' })).status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('set_leaderboard_opt_in', { p_show: true, p_display_name: 'Ana' })
  })

  it('outcomes and the percentile band', async () => {
    const r = await getOutcomes(ok([{ n: 7, p10: -3, p25: -1, p50: 1, p75: 2.5, p90: 6, beat_hold_pct: 80, avg_discipline: 62 }]), q('scenario=COV-20'))
    const o = (r.body as { data: Parameters<typeof percentileBand>[1] }).data
    expect(o.n).toBe(7)
    expect(percentileBand(7, o)).toBe('top 10%')
    expect(percentileBand(1, o)).toBe('above the median')
    expect(percentileBand(-5, o)).toBe('bottom 10%')
    expect(percentileBand(1, { ...o, p50: null })).toBeNull()
  })
})
