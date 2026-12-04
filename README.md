<div align="center">

# 🔴 ZERO-DAY MARKET

### *Trade History. Master the Future.*

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.0-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![License](https://img.shields.io/badge/License-MIT-red?style=for-the-badge)](LICENSE)
[![CI](https://github.com/bhavyatalwar04/ZERO-DAY/actions/workflows/ci.yml/badge.svg)](https://github.com/bhavyatalwar04/ZERO-DAY/actions/workflows/ci.yml)

<br />

**A premium trading simulator where you relive history's most dramatic market moments.**

*Trade the 2020 crash, Brexit night or the GameStop squeeze without knowing how the day ends, with a coach that speaks up at the moment you make a risky decision.*

[🚀 Live Demo](https://zerodaymarket.vercel.app) · [🐛 Report Bug](../../issues) · [✨ Request Feature](../../issues)

<br />

---

</div>





## ✨ Features

<table>
<tr>
<td width="50%">

### 🎯 **Historical Scenarios**
Relive market days without knowing the outcome. Seven are playable:
- **COV-20:** the 9 March 2020 NSE crash (synthetic prices).
- **TAX-19:** the corporate-tax-cut rally, 20 September 2019, NSE.
- **ELEC-24:** the election-results shock, 4 June 2024, NSE.
- **GME-21:** the GameStop squeeze, 27 January 2021, NYSE.
- **BRX-16:** the morning after the Brexit vote, 24 June 2016, LSE.
- **NFLX-19:** Netflix's subscriber miss, 18 July 2019, NASDAQ.
- **AAPL-20:** Apple's surprise quarter, 31 July 2020, NASDAQ.

All but COV-20 use **real daily prices** (open, high, low, close); the minute-by-minute path is reconstructed and labelled. New days come from the **scenario factory** (`npm run factory -- "<event>"`), whose AI-drafted headlines a person must review (`REVIEW.md` per scenario). Play the recorded day, or the **reactive market**, where a crowd of simulated traders reacts to your own orders (ADR-015).

</td>
<td width="50%">

### 📊 **Real-Time Simulation**
Experience the market as it happened. Watch candles form, news break, and prices move—then make your trading decisions.

</td>
</tr>
<tr>
<td width="50%">

### 🧠 **AI-Powered Insights**
A three-stage agent pipeline watches your trades as you make them. **Monitor** (deterministic rules) spots a risky decision such as a panic sell, averaging down or revenge trading. **Research** (an LLM with tools, no chart images) gathers the market facts at that minute. **Coach** turns both into feedback whose numbers must come from those facts. Every decision is re-checked on the server and logged to an audit trail. See `docs/DECISIONS.md`.

</td>
<td width="50%">

### 🏆 **Leaderboard and progress**
An opt-in global leaderboard ranked by beating buy-and-hold on the same day, an anonymous "how others did" comparison (shown only once 5+ sessions exist), and a dashboard with streaks, a daily challenge, achievements and a profile.

</td>
</tr>
<tr>
<td width="50%">

### 💰 **Zero Real Risk**
Practice with simulated capital. Make bold moves and learn from mistakes—without losing a single dollar.

</td>
<td width="50%">

### 📈 **Performance Analytics**
Every session is scored by replaying its log: return, gap to buy-and-hold, drawdown, Sharpe, win rate and a discipline score, plus a trend of your mistake rate across sessions and what to practise next.

</td>
</tr>
</table>

<br />

## 🛠️ Tech Stack

<div align="center">

| Category | Technology |
|:--------:|:----------:|
| **Framework** | Next.js 16 (App Router), React 19 |
| **Language** | TypeScript |
| **Styling** | Tailwind CSS v4 |
| **Animations** | Framer Motion |
| **Authentication** | Supabase Auth |
| **Database** | Supabase (PostgreSQL) |
| **Icons** | Lucide React |
| **Fonts** | Anton, System UI |

</div>

<br />

## 🚀 Quick Start

### Prerequisites

- **Node.js** 22 (as in CI) 
- **npm** or **pnpm**
- **Supabase** account (free tier works)

### Installation

```bash
# Clone the repository
git clone https://github.com/bhavyatalwar04/ZERO-DAY.git

# Navigate to project
cd ZERO-DAY

# Install dependencies
cd frontend && npm install

# Set up environment variables
cp .env.example .env.local
```

### Environment Variables

Create a `.env.local` file in the `frontend` directory:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# Groq API Configuration (supports rotation on rate limits)
GROQ_API_KEY_1=your_groq_api_key_1
GROQ_API_KEY_2=your_groq_api_key_2 # Optional fallback
GROQ_API_KEY_3=your_groq_api_key_3 # Optional fallback
GROQ_API_KEY_4=your_groq_api_key_4 # Optional fallback
```

### Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the magic ✨

<br />

## 📁 Project Structure

```
ZERO-DAY/
├── 📂 frontend/
│   ├── 📂 app/
│   │   ├── 📄 page.tsx                  # Cinematic splash page (landing)
│   │   ├── 📂 signup/                   # Supabase Auth signup
│   │   ├── 📂 login/                    # Supabase Auth login
│   │   ├── 📂 welcome/                  # Post-signup onboarding welcome
│   │   ├── 📂 onboarding/               # Knowledge level assessment
│   │   ├── 📂 ledger/                   # Scenario library & book-style index
│   │   ├── 📂 academy/                  # Learning center & mini-game playlist
│   │   │   └── 📂 [slug]/               # Dynamic mini-game engine room
│   │   ├── 📂 sim/[id]/
│   │   │   ├── 📂 prep/                 # Pre-trade briefing & allocation desk
│   │   │   ├── 📂 live/                 # Real-time trading simulation engine
│   │   │   └── 📂 debrief/              # Post-trade AI grader & performance review
│   │   └── 📂 api/                      # Groq AI backend endpoints
│   │       ├── 📂 copilot/              # Streaming quant tutor
│   │       ├── 📂 feedback/             # Post-trade grader
│   │       ├── 📂 tutor/                # Prep room ORUS assistant
│   │       ├── 📂 debrief/              # Behavioral debrief parser
│   │       └── 📂 chat/                 # Help chat assistant
│   ├── 📂 components/                   # UI primitives & page modules
│   │   ├── 📂 ui/                       # Glassmorphic primitives (buttons, cards, etc.)
│   │   ├── 📂 prep/                     # Briefing tools & stock card grids
│   │   ├── 📂 live/                     # Real-time chart & order entry docks
│   │   ├── 📂 academy/                  # Custom games (Candle Memory, Plan Drag-n-drop)
│   │   ├── 📂 help-chat/                # Floating Orus helper chat widget
│   │   └── 📂 ledger/                   # Book-style catalog UI
│   ├── 📂 lib/
│   │   ├── 📂 behavior/                 # Cognitive bias tracer & archetype detector
│   │   ├── 📂 rl/                       # Multi-armed bandit recommender & simulation engine
│   │   ├── 📂 contexts/                 # Global state (live session engine, users, etc.)
│   │   └── 📂 hooks/                    # usePortfolioGame custom hook
│   └── 📄 package.json
├── 📂 .github/workflows/
│   └── 📄 ci.yml                        # CI/CD integration pipeline (Linters + Build)
├── 📂 ai/                               # Python research & AI model prototypes
│   ├── 📄 behavioral_analysis.py        # Cognitive bias parser
│   ├── 📄 dspy_groq_agent.py            # DSPy structured pipelines
│   ├── 📄 experimental_ai_models.py     # LLM configurations
│   ├── 📄 sentiment_analysis.py         # News headline scorer
│   ├── 📄 vlm_finetuned_agent.py        # Chart reading vision-language model
│   └── 📄 rl_dspy_learner.py            # RL agent training logic
├── 📄 .gitignore
└── 📄 README.md
```

<br />

## 🎨 Design Philosophy

<div align="center">

| Principle | Implementation |
|:---------:|:---------------|
| **🌑 Dark Mode First** | Pure black backgrounds (#000) with subtle ambient glows |
| **⚡ Performance** | Optimized video backgrounds, lazy loading, minimal JS bundle |
| **🎬 Cinematic** | Full-screen video backgrounds, dramatic typography |
| **✨ Premium Feel** | Glassmorphism, subtle animations, professional spacing |
| **📱 Responsive** | Mobile-first design with adaptive layouts |

</div>

<br />

## 🎯 Roadmap

- [x] 🎬 Cinematic splash page · signup/login (email + Google)
- [x] 📊 Live trading engine: market, limit, stop-loss and stop-loss-market orders, position stops, cash reserved for pending orders, NSE circuit breakers, NYSE/NASDAQ volatility halts, resume after a page refresh
- [x] 🧩 Monitor → Research → Coach agents, server re-check by replay, audit trail
- [x] 🤖 Supervisor (ORUS), bull-vs-bear debate, Director and Curriculum agents
- [x] 🌊 Reactive agent-based market + realism evaluation (`npm run eval:market`)
- [x] 🏭 Scenario factory · 7 playable days · searchable library
- [x] 🏆 Dashboard, profile and achievements, settings, opt-in leaderboard, daily challenge and streaks, portfolio mode
- [x] 📚 Ledger: 24 written lessons, 10 drills, 5 chart patterns, 5 trader profiles
- [x] 🔬 Study tooling: consent screen, 2- or 3-arm assignment, pre-registered analysis, simulated pilot + power estimate (`npm run study:pilot`)
- [ ] 🔬 Run the study with real participants (`docs/STUDY.md`)
- [ ] ✅ Human review of the AI-drafted headlines in each factory scenario's `REVIEW.md`

<br />

## 👥 Team

Built by a 2-person team:

- **Bhavya Talwar** — Scenario data engine (deterministic OHLCV generation via mulberry32 PRNG), Live Trading Engine (state machine, order matching for MARKET/LIMIT/SL/SL-M), ORUS AI coaching system (Groq API integration, 4-key rotation fallback)
- **Pranav Singh Puri** — Multi-screen UX design, AI benchmark evaluation (FinVQA-Chart across 15 Vision-Language Models)

<br />

## 🤝 Contributing

Contributions are what make the open source community amazing! Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

<br />

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

<br />

## 🙏 Acknowledgments

- [Next.js](https://nextjs.org/) - The React Framework
- [Tailwind CSS](https://tailwindcss.com/) - For utility-first styling
- [Framer Motion](https://www.framer.com/motion/) - For smooth animations
- [Supabase](https://supabase.com/) - For backend & authentication
- [Lucide](https://lucide.dev/) - For beautiful icons

<br />

---

<div align="center">

**Built with 🔥 by passionate traders, for traders.**

⭐ Star this repo if you find it useful!

<br />

[![GitHub stars](https://img.shields.io/github/stars/bhavyatalwar04/ZERO-DAY?style=social)](../../stargazers)
[![GitHub forks](https://img.shields.io/github/forks/bhavyatalwar04/ZERO-DAY?style=social)](../../network/members)

</div>
