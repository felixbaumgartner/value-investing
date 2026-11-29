# Value Investing Calculator

A stock analysis workbench built around two untouched core approaches — **Earnings (EPS) Valuation** and **Book Value Valuation** — extended with additive institutional-grade analysis tabs (**Reverse & Scenarios**, **Owner FCF & EPV**, **Quality & Peers**, and **Thesis & Export**).

**Live demo:** [value-investing-nine.vercel.app](https://value-investing-nine.vercel.app)

## Features

### Core Tabs (Original)
- **Earnings Valuation** — Project future EPS using historical CAGR, set an expected P/E ratio, and compute Net Present Value at multiple discount rates
- **Book Value Valuation** — Project future BVPS, apply expected ROE to derive future earnings, then discount back to present value
- **Cross-Method Comparison** — See how both valuation methods converge (or diverge) for the same stock

### New Additive Tabs
- **Reverse & Scenarios** — Invert today's stock price to solve the market-implied EPS CAGR ("What is Mr. Market pricing in?"), explore a 2D Break-Even Sensitivity Matrix (`CAGR × Exit P/E`), model probability-weighted Bear/Base/Bull cases with Upside/Downside Asymmetry, and run a 5,000-path browser Monte Carlo simulation with Tornado variance attribution
- **Owner FCF & EPV** — Value capital-light and buyback-heavy companies using SBC-adjusted Free Cash Flow (Owner Earnings) with configurable horizon, hurdle rate, Margin of Safety, and dividend inclusion, plus Bruce Greenwald's Zero-Growth Earnings Power Value (EPV) vs. Implied Growth Premium
- **Quality & Peers** — Munger-style assumption consistency auditor (checks `BVPS growth <= ROE x retention` and algebraically reconciles Earnings vs. Book Value divergence), stock diagnostics (ADR currency mismatch, cyclical earnings, negative equity, bank D/E context), 3-Factor DuPont ROE decomposition, Quality X-Ray checklist, and lazy-loaded Industry Peer scatter plot (`P/E` vs. `ROIC/ROE`)
- **Thesis & Export** — Investment Thesis, Pre-Mortem, and Kill Criteria journal; dated snapshot history & forecast calibration; zero-backend shareable URLs (`?t=AAPL&...`); and 1-click Markdown valuation tear-sheet export
- **Live Opportunity Radar Watchlist** — Refresh live quotes, rank saved ideas by Margin of Safety / upside, and export/import JSON backups

## Tech Stack

- **React 18** + **TypeScript** + **Vite** + **Vitest**
- **Tailwind CSS** + **shadcn/ui** (Radix primitives)
- **Finnhub API** — quotes, company profiles, financial metrics, historical series, peer lists (with client-side TTL caching + 429 retry backoff, plus optional Vercel proxy at `api/finnhub.ts`)
- **MSN Finance API** — accurate P/E ratios as a secondary source
- **Vercel** — hosting

## Getting Started

```bash
# Install dependencies
npm install

# Create .env with your Finnhub API key (free at https://finnhub.io)
echo "VITE_FINNHUB_API_KEY=your_key_here" > .env

# Start dev server
npm run dev

# Run unit tests & production build
npm test
npm run build
```

### Optional Vercel Edge-Cached Proxy

To keep your Finnhub API key out of the client bundle in production and edge-cache responses on Vercel:
1. Add `FINNHUB_API_KEY` as a server-side environment variable in Vercel
2. Set `VITE_API_PROXY_URL=/api/finnhub`

Local `npm run dev` continues to work directly with `VITE_FINNHUB_API_KEY` without any backend server.
