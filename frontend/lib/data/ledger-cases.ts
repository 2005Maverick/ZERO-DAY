import type { Case, Volume, SimulationCase } from '@/types/ledger'
import { LECTURE_CONTENT, PATTERN_CONTENT, PROFILE_CONTENT } from './ledger-content'
import { GAMES } from '@/lib/academy/games'
import { PLAYLISTS } from '@/lib/academy/playlists'
import { SCENARIOS, OUT_OF_SCOPE } from '@/lib/engine/scenarios'
import { ACHIEVEMENTS } from '@/lib/progress/goals'

// ============================================================================
// THE LEDGER — Master Content Array
// ============================================================================
// Every case the user can open lives here. 2026-12-04 (Claude): the stubs are
// filled — lectures, patterns and profiles from ledger-content.ts, drills are
// the real Academy mini-games, simulations open the playable scenarios (the rest
// say why they can't be played), achievements are the real ones (lib/progress).
// ============================================================================

export const VOLUMES: Volume[] = [
  { id: 'I',   name: 'Foundations', tagline: 'Learn the language before you speak it.',         firstCase: 1,   lastCase: 24,  defaultEntry: 1   },
  { id: 'II',  name: 'Drills',      tagline: 'Ten exercises. One skill each. Master them.',     firstCase: 25,  lastCase: 34,  defaultEntry: 25  },
  { id: 'III', name: 'Crises',      tagline: 'Every crash is a textbook. Trade them.',          firstCase: 35,  lastCase: 54,  defaultEntry: 35  },
  { id: 'IV',  name: 'Patterns',    tagline: 'Charts repeat. Learn to read them.',              firstCase: 55,  lastCase: 74,  defaultEntry: 55  },
  { id: 'V',   name: 'Profiles',    tagline: 'The minds that bent the market.',                 firstCase: 75,  lastCase: 94,  defaultEntry: 75  },
  { id: 'VI',  name: 'Mastery',     tagline: 'Earned, not given.',                              firstCase: 95,  lastCase: 110, defaultEntry: 95  },
]

// ─── Volume I — 24 Lecture Cases ─────────────────────────────
const VOL_I_TITLES = [
  'What Is a Stock?',                      // 1
  'How Stocks Are Priced',                 // 2
  'Reading Candlestick Charts',            // 3
  'Bid, Ask, and the Spread',              // 4
  'Understanding Volume',                  // 5
  'What Moves Markets',                    // 6
  'The Order Book',                        // 7
  'Reading the Tape',                      // 8
  'Sectors and Why They Matter',           // 9
  'How News Moves Prices',                 // 10
  'Bull and Bear Markets',                 // 11
  'Time Horizons',                         // 12
  'Risk vs. Reward',                       // 13
  'Position Sizing',                       // 14
  'Stop Losses Explained',                 // 15
  'Diversification',                       // 16
  'The Three Trader Mindsets',             // 17
  'Common Cognitive Biases',               // 18
  'Reading a Balance Sheet',               // 19
  'P/E Ratio in Plain English',            // 20
  'Earnings Reports & Surprises',          // 21
  'Macro Forces — Rates, Oil, Currency',   // 22
  'How Crises Unfold',                     // 23
  'Putting It Together',                   // 24
]

const words = (md: string) => md.split(/\s+/).filter(Boolean).length
const volILectures: Case[] = VOL_I_TITLES.map((title, i) => {
  const id = `V${(i + 1).toString().padStart(3, '0')}`
  const c = LECTURE_CONTENT[id]
  return {
    id, number: i + 1, volume: 'I', type: 'lecture', title,
    status: c ? 'unread' : 'coming-soon',
    videoId: null,
    durationMin: c ? Math.max(2, Math.ceil(words(c.bodyMd) / 150)) : 5,
    takeaways: c ? [...c.takeaways] : [],
    glossary: c?.glossary, summary: c?.summary, bodyMd: c?.bodyMd,
    check: c ? { ...c.check, options: [...c.check.options] } : undefined,
  }
})

// ─── Volume II — 10 Drill Cases ──────────────────────────────
const VOL_II_DRILLS = [
  { title: 'Tape Reader',          concept: 'Order flow & momentum',     mechanic: 'Predict the next 10 ticks up or down.' },
  { title: 'Candle Decoder',       concept: 'Candlestick patterns',      mechanic: 'Match each candle to its pattern name.' },
  { title: 'News Reflex',          concept: 'Headline interpretation',   mechanic: 'A headline drops. You have 3 seconds to choose BUY/SELL/HOLD.' },
  { title: 'Sector Web',           concept: 'Macro causation',           mechanic: 'A macro event fires. Pick which sectors win and lose.' },
  { title: 'Balance Sheet Triage', concept: 'Fundamentals',              mechanic: 'A 1-page financial. Healthy or sick? You decide.' },
  { title: 'Indicator Lab',        concept: 'Technical analysis',        mechanic: 'Drag RSI, MACD, BB onto a chart. Spot divergence.' },
  { title: 'Risk Slider',          concept: 'Position sizing',           mechanic: 'Adjust position sizes. See your drawdown.' },
  { title: 'Diamond Hand Test',    concept: 'Emotional discipline',      mechanic: 'A flash crash hits. Hold, or panic-sell?' },
  { title: 'Spread the Bet',       concept: 'Diversification',           mechanic: 'Allocate ₹10,000 across 6 stocks. Run a Monte Carlo.' },
  { title: 'The Earnings Whisper', concept: 'Expectations',              mechanic: 'Pre-earnings. Predict beat / miss / inline + reaction.' },
]

// The drills ARE the Academy's ten mini-games (the old drill list described games
// that were never built, e.g. "Sector Web"). VOL_II_DRILLS is kept for reference only.
void VOL_II_DRILLS
const volIIDrills: Case[] = Object.entries(GAMES).map(([slug, g], i) => ({
  id: `D${(i + 1).toString().padStart(3, '0')}`,
  number: 25 + i,
  volume: 'II',
  type: 'drill',
  title: g.title,
  status: 'unread',
  concept: PLAYLISTS.find(p => p.slug === slug)?.title ?? slug,
  mechanic: g.tagline,
  gameSlug: slug,
}))

// ─── Volume III — Simulation Cases (COV-20 is THE HERO — first build target) ──
const volIIISimulations: Case[] = [
  // ★ Case 035 — fully populated, unlocked. The first simulation we ship.
  {
    id: 'COV-20',
    number: 35,
    volume: 'III',
    type: 'simulation',
    title: 'Covid Day Zero',
    status: 'unread',
    date: '09 MARCH 2020',
    difficulty: 3,
    durationMin: 8,
    reward: { xp: 380, rules: 3 },
    hookLine: 'Italy is in lockdown. Oil collapsed overnight on the Saudi-Russia price war. The WHO is hours from declaring a pandemic.',
    body: 'You have ₹1,00,000 and 60 seconds to allocate it across 6 Indian stocks. Then the bell rings. Three news events will fire. One flash crash will test your nerve. By 3:30 PM the world will have changed forever — and so will your wallet.',
    clippingHeadline: 'WHO SIGNALS GLOBAL PANDEMIC IMMINENT. OIL CRASHES 25% OVERNIGHT.',
    operativeTags: ['PANDEMIC', 'OIL SHOCK', 'FLASH CRASH', '★★★ DIFFICULTY'],
    tags: ['pandemic', '2020'],
  },
  {
    id: 'LEH-08',
    number: 36,
    volume: 'III',
    type: 'simulation',
    title: 'The Lehman Collapse',
    status: 'coming-soon',
    date: '15 SEPTEMBER 2008',
    difficulty: 4,
    durationMin: 8,
    reward: { xp: 450, rules: 3 },
    hookLine: 'September 15, 2008. The largest bankruptcy in U.S. history is hours away.',
    body: 'Treasury has declined to backstop the bid. By tomorrow morning the world\'s largest investment bank will file. The market doesn\'t know yet. You do.',
    clippingHeadline: 'BANK FILES FOR CHAPTER 11. LARGEST BANKRUPTCY IN U.S. HISTORY.',
    operativeTags: ['FINANCIAL CRISIS', 'CONTAGION', 'LIQUIDITY EVENT', '★★★★ DIFFICULTY'],
    tags: ['banking', 'crisis', '2008'],
  },
  {
    id: 'GME-21',
    number: 37,
    volume: 'III',
    type: 'simulation',
    title: 'The Squeeze',
    status: 'coming-soon',
    date: '27 JANUARY 2021',
    difficulty: 4,
    durationMin: 8,
    reward: { xp: 420, rules: 2 },
    hookLine: 'Wall Street shorted 140% of the float. Reddit noticed.',
    clippingHeadline: 'BROKERS HALT BUYING AS RETAIL SQUEEZES HEDGE FUNDS.',
    operativeTags: ['SHORT SQUEEZE', 'LIQUIDITY HALT', 'RETAIL FRENZY', '★★★★ DIFFICULTY'],
    tags: ['frenzy', '2021'],
  },
  {
    id: 'BRX-16',
    number: 38,
    volume: 'III',
    type: 'simulation',
    title: 'Brexit Night',
    status: 'coming-soon',
    date: '23 JUNE 2016',
    difficulty: 3,
    durationMin: 8,
    reward: { xp: 380, rules: 2 },
    hookLine: 'The poll said Remain. The vote said Leave. The pound disagreed.',
    clippingHeadline: 'STERLING COLLAPSES 11% OVERNIGHT ON LEAVE VOTE.',
    operativeTags: ['CURRENCY', 'POLITICAL SHOCK', 'OVERNIGHT', '★★★ DIFFICULTY'],
    tags: ['geopol', '2016'],
  },
  {
    id: 'SVB-23',
    number: 39,
    volume: 'III',
    type: 'simulation',
    title: 'SVB Bank Run',
    status: 'coming-soon',
    date: '10 MARCH 2023',
    difficulty: 3,
    durationMin: 8,
    reward: { xp: 380, rules: 2 },
    hookLine: 'A Twitter-speed bank run. 48 hours from solvent to seized.',
    clippingHeadline: 'SILICON VALLEY BANK SEIZED BY FDIC.',
    operativeTags: ['BANK RUN', 'TECH CONTAGION', 'REGIONALS', '★★★ DIFFICULTY'],
    tags: ['banking', '2023'],
  },
  {
    id: 'FLC-10',
    number: 40,
    volume: 'III',
    type: 'simulation',
    title: 'Flash Crash',
    status: 'locked',
    date: '06 MAY 2010',
    difficulty: 5,
    durationMin: 8,
    reward: { xp: 600, rules: 3 },
    hookLine: 'A single algorithm. A 9% drop in 36 minutes. Then recovery.',
    clippingHeadline: 'DOW DROPS 1,000 POINTS IN MINUTES. ALGORITHMS BLAMED.',
    operativeTags: ['ALGO CASCADE', 'LIQUIDITY VOID', 'CIRCUIT BREAKER', '★★★★★ DIFFICULTY'],
    tags: ['algo', '2010'],
  },
  {
    id: 'BSC-08',
    number: 41,
    volume: 'III',
    type: 'simulation',
    title: 'Bear Stearns Run',
    status: 'locked',
    date: '16 MARCH 2008',
    difficulty: 4,
    durationMin: 8,
    reward: { xp: 450, rules: 2 },
    hookLine: 'JPMorgan offers $2 a share. The first domino falls.',
    clippingHeadline: 'BEAR STEARNS COLLAPSES IN WEEKEND DEAL.',
    operativeTags: ['BANK RUN', 'CRISIS PRELUDE', 'CONTAGION', '★★★★ DIFFICULTY'],
    tags: ['banking', '2008'],
  },
  {
    id: 'BLK-87',
    number: 42,
    volume: 'III',
    type: 'simulation',
    title: 'Black Monday',
    status: 'locked',
    date: '19 OCTOBER 1987',
    difficulty: 5,
    durationMin: 8,
    reward: { xp: 700, rules: 3 },
    hookLine: 'The largest single-day drop in market history. 22.6%.',
    clippingHeadline: 'DOW JONES PLUNGES 508 POINTS — WORST DAY EVER.',
    operativeTags: ['HISTORIC CRASH', 'PORTFOLIO INSURANCE', 'PANIC', '★★★★★ DIFFICULTY'],
    tags: ['crash', '1987'],
  },
]

// Case ids that name a registered scenario differently.
const SCENARIO_ALIAS: Record<string, string> = { 'BRX-16': 'BREXIT-16' }
const OUT_OF_SCOPE_BY_CASE: Record<string, string> = { 'LEH-08': 'lehman-2008', 'FLC-10': 'flash-crash-2010', 'BRX-16': 'brexit-2016' }

function withPlayability(c: Case): Case {
  if (c.type !== 'simulation') return c
  const scenarioId = SCENARIOS[c.id] ? c.id : SCENARIO_ALIAS[c.id] && SCENARIOS[SCENARIO_ALIAS[c.id]] ? SCENARIO_ALIAS[c.id] : undefined
  if (scenarioId) return { ...c, status: c.status === 'completed' ? 'completed' : 'unread', scenarioId }
  const oos = OUT_OF_SCOPE.find(o => o.id === OUT_OF_SCOPE_BY_CASE[c.id])
  return { ...c, status: 'locked', unavailableReason: oos?.reason ?? 'Not playable yet: no free daily price data has been added for this day.' }
}

const caseIds = new Set(volIIISimulations.map(c => SCENARIO_ALIAS[c.id] ?? c.id))
const extraSimulations: Case[] = Object.entries(SCENARIOS).filter(([id]) => !caseIds.has(id)).map(([id, sc], i): SimulationCase => ({
  id, number: 35 + volIIISimulations.length + i, volume: 'III', type: 'simulation', title: sc.title, status: 'unread',
  date: sc.dateLabel.toUpperCase(), difficulty: Math.min(5, Math.max(1, sc.difficulty)) as SimulationCase['difficulty'], durationMin: 8,
  reward: { xp: 100 + 50 * sc.difficulty, rules: 2 }, hookLine: sc.subtitle, clippingHeadline: sc.title.toUpperCase(),
  operativeTags: [sc.market.exchange, `${'★'.repeat(sc.difficulty)} DIFFICULTY`], scenarioId: id, body: sc.briefing,
}))
const volIIIAll: Case[] = [...volIIISimulations.map(withPlayability), ...extraSimulations]

// ─── Volume IV — Pattern Analysis ───────────────────────────
const VOL_IV_PATTERNS = [
  'Head and Shoulders',
  'Double Top / Double Bottom',
  'Bull Flag',
  'Cup and Handle',
  'Wedges and Triangles',
]
const volIVAnalysis: Case[] = VOL_IV_PATTERNS.map((pattern, i) => ({
  id: `PAT-${(i + 1).toString().padStart(3, '0')}`,
  number: 55 + i,
  volume: 'IV',
  type: 'analysis',
  title: pattern,
  status: PATTERN_CONTENT[`PAT-${(i + 1).toString().padStart(3, '0')}`] ? 'unread' : 'coming-soon',
  pattern,
  ...(() => {
    const c = PATTERN_CONTENT[`PAT-${(i + 1).toString().padStart(3, '0')}`]
    return c ? { bodyMd: c.bodyMd, summary: c.summary, howToSpot: [...c.howToSpot], failureMode: c.failureMode } : { bodyMd: '' }
  })(),
}))

// ─── Volume V — Trader Profiles (5 stubs) ───────────────────
const VOL_V_TRADERS = [
  { trader: 'Jesse Livermore',     lifespan: '1877–1940', pullQuote: 'There is nothing new in Wall Street.' },
  { trader: 'Warren Buffett',      lifespan: '1930–',     pullQuote: 'Risk comes from not knowing what you\'re doing.' },
  { trader: 'George Soros',        lifespan: '1930–',     pullQuote: 'Markets are constantly in a state of uncertainty and flux.' },
  { trader: 'Ray Dalio',           lifespan: '1949–',     pullQuote: 'Pain + Reflection = Progress.' },
  { trader: 'Stanley Druckenmiller', lifespan: '1953–',   pullQuote: 'The way to build long-term returns is preservation and home runs.' },
]
const volVProfiles: Case[] = VOL_V_TRADERS.map((t, i) => ({
  id: `PRF-${(i + 1).toString().padStart(3, '0')}`,
  number: 75 + i,
  volume: 'V',
  type: 'profile',
  title: t.trader,
  status: 'unread',
  trader: t.trader,
  lifespan: t.lifespan,
  ...(() => {
    const c = PROFILE_CONTENT[`PRO-${(i + 1).toString().padStart(3, '0')}`]
    return c
      ? { pullQuote: c.pullQuote, bodyMd: c.bodyMd, threeLessons: [...c.threeLessons], quoteSource: c.quoteSource, quoteConfidence: c.quoteConfidence }
      : { pullQuote: t.pullQuote, bodyMd: '' }
  })(),
}))

// ─── Volume VI — Mastery: the real achievements (lib/progress/goals.ts) ─────
// Status is shown live by the renderer from the player's progress.
const volVIAchievements: Case[] = ACHIEVEMENTS.map((a, i) => ({
  id: `ACH-${a.id}`, number: 95 + i, volume: 'VI', type: 'achievement', title: a.title, status: 'locked', description: a.description,
}))

// ─── Master export — sorted by case number ──────────────────
export const LEDGER_CASES: Case[] = [
  ...volILectures,
  ...volIIDrills,
  ...volIIIAll,
  ...volIVAnalysis,
  ...volVProfiles,
  ...volVIAchievements,
].sort((a, b) => a.number - b.number)

// Helpers
export function getCase(num: number): Case | undefined {
  return LEDGER_CASES.find(c => c.number === num)
}

export function getCaseById(id: string): Case | undefined {
  return LEDGER_CASES.find(c => c.id === id)
}

export function getVolumeForCase(caseNumber: number): Volume | undefined {
  return VOLUMES.find(v => caseNumber >= v.firstCase && caseNumber <= v.lastCase)
}
