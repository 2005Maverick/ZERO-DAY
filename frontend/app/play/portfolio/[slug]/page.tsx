'use client'

// Portfolio mode (built April 2026, never routed): spread ₹1,00,000 across six
// stocks, then live through a compressed Covid-crash day of news, a rebalance
// window and a flash crash. Every component and the game hook already existed
// (components/portfolio, lib/hooks/use-portfolio-game.ts); this page mounts them.
// Prices are a synthetic recreation (labelled). Written by Claude (2026-12-04).

import { use, useEffect, useRef, useState } from 'react'
import { notFound, useRouter } from 'next/navigation'
import Link from 'next/link'
import { getPortfolioScenario } from '@/lib/data/portfolio-scenarios'
import { usePortfolioGame } from '@/lib/hooks/use-portfolio-game'
import { CinematicIntro } from '@/components/portfolio/cinematic-intro'
import { AllocationPanel } from '@/components/portfolio/allocation-panel'
import { TradingFloor } from '@/components/portfolio/trading-floor'
import { PnlHero } from '@/components/portfolio/results/pnl-hero'
import { PnlCurve } from '@/components/portfolio/results/pnl-curve'
import { AllocationTimeline } from '@/components/portfolio/results/allocation-timeline'
import { DiversificationGauge } from '@/components/portfolio/results/diversification-gauge'
import { MistakesList } from '@/components/portfolio/results/mistakes-list'
import { RuleCard } from '@/components/portfolio/results/rule-card'
import { ProTip } from '@/components/portfolio/results/pro-tip'
import { savePortfolioRun } from '@/lib/utils/localStorage'
import { updateProgress } from '@/lib/progress/use-progress'
import { recordActivity } from '@/lib/progress/store'
import type { PortfolioScenario } from '@/types/portfolio'

export default function PortfolioPlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const scenario = getPortfolioScenario(slug)
  if (!scenario) notFound()
  return <PortfolioGame scenario={scenario} />
}

function PortfolioGame({ scenario }: { scenario: PortfolioScenario }) {
  const game = usePortfolioGame(scenario)
  const router = useRouter()
  const saved = useRef(false)
  const [introDone, setIntroDone] = useState(false)

  useEffect(() => {
    if (!game.runResult || saved.current) return
    saved.current = true
    savePortfolioRun(scenario.slug, game.runResult)
    updateProgress(p => recordActivity(p, new Date()))
  }, [game.runResult, scenario.slug])

  if (game.phase === 'intro' && !introDone) {
    return <CinematicIntro date={scenario.date} cinematicCopy={scenario.cinematicCopy} onComplete={() => { setIntroDone(true); game.startAllocating() }} />
  }

  if (game.phase === 'intro' || game.phase === 'allocating') {
    return (
      <div style={{ minHeight: '100vh', background: '#090c0f', color: '#E0E0E0', padding: '40px 16px' }}>
        <div style={{ maxWidth: 980, margin: '0 auto' }}>
          <button onClick={() => router.push('/scenarios')} style={{ background: 'none', border: 'none', color: '#8A8A8A', cursor: 'pointer', fontSize: 13 }}>← Scenarios</button>
          <h1 style={{ fontFamily: 'var(--font-fraunces), serif', fontSize: 30, margin: '10px 0 6px' }}>{scenario.title}</h1>
          <p style={{ color: '#9A9A9A', maxWidth: 720, lineHeight: 1.6 }}>{scenario.description}</p>
          <p data-testid="portfolio-data-note" style={{ color: '#D4A04D', fontSize: 12 }}>
            Prices and timings are a synthetic recreation of the day, compressed to 8 minutes; they are not recorded market data.
          </p>
          <AllocationPanel scenario={scenario} pendingAllocations={game.pendingAllocations} onSetAllocation={game.setPendingAllocation} onLockIn={game.lockInAllocation} />
        </div>
      </div>
    )
  }

  if (game.phase === 'closed' && game.runResult) return <Results scenario={scenario} />

  return <TradingFloor scenario={scenario} game={game} />

  function Results({ scenario: sc }: { scenario: PortfolioScenario }) {
    const r = game.runResult!
    return (
      <div data-testid="portfolio-results" style={{ minHeight: '100vh', background: '#090c0f', color: '#E0E0E0', paddingBottom: 60 }}>
        <PnlHero finalValue={r.finalValue} startingCapital={r.startingCapital} pnlRupees={r.pnlRupees} pnlPct={r.pnlPct} />
        <div style={{ maxWidth: 1000, margin: '0 auto', padding: '0 16px', display: 'grid', gap: 18 }}>
          <PnlCurve userHistory={r.pnlHistory} doNothingHistory={r.doNothingHistory} perfectHistory={r.perfectPlayHistory} startingCapital={r.startingCapital} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
            <DiversificationGauge score={r.diversificationScore} />
            <MistakesList mistakes={r.mistakes} />
          </div>
          <AllocationTimeline snapshots={r.snapshots} stocks={sc.stocks} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            {sc.causalRules.map((rule, i) => <RuleCard key={rule.id} rule={rule} unlocked={r.unlockedRuleIds.includes(rule.id)} delay={i * 0.08} />)}
          </div>
          <ProTip runResult={r} scenarioSlug={sc.slug} />
          <div style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 10 }}>
            <button onClick={() => window.location.reload()} style={btn}>Play again</button>
            <Link href="/scenarios" style={{ ...btn, textDecoration: 'none' }}>Back to scenarios</Link>
          </div>
        </div>
      </div>
    )
  }
}

const btn: React.CSSProperties = { padding: '10px 18px', borderRadius: 6, border: '1px solid #D4A04D', background: 'transparent', color: '#D4A04D', cursor: 'pointer', fontSize: 13, fontWeight: 700 }
