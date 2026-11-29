import type {
  AnnualMetricEntry,
  BreakEvenCell,
  DebtEquityHistoryEntry,
  DuPontEntry,
  EpsCagr,
  EpsHistoryEntry,
  EpvBreakdown,
  MonteCarloBin,
  MonteCarloResult,
  PeHistoryEntry,
  QualityMetrics,
  QualitySignal,
  QuoteData,
  ReverseValuationResult,
  RoeHistoryEntry,
  ScenarioAnalysisResult,
  ScenarioCase,
  ScenarioOutcome,
  StockDiagnostic,
  WatchlistAssumptions,
} from "@/types/stock";
import {
  computeBuyBelowPrice,
  computeDividendPv,
  computeFutureEps,
  computeFuturePrice,
  computeImpliedAnnualReturn,
  computeNpv,
} from "./calculations";

// ── 1. Reverse Valuation ("What Is Mr. Market Pricing In?") ─────────

export function computeReverseValuation(params: {
  currentPrice: number;
  currentEps: number | null;
  exitPe: number | null;
  expectedCagr: number | null;
  historicalCagr: number | null;
  hurdleRate: number;
  years: number;
  annualDividendPerShare?: number;
}): ReverseValuationResult {
  const {
    currentPrice,
    currentEps,
    exitPe,
    expectedCagr,
    historicalCagr,
    hurdleRate,
    years,
    annualDividendPerShare = 0,
  } = params;

  // Required future terminal price (after accounting for PV of interim dividends)
  const divPv = computeDividendPv(annualDividendPerShare, hurdleRate, years, 0);
  const netPriceToRecover = Math.max(0.01, currentPrice - divPv);
  const requiredFuturePrice = netPriceToRecover * Math.pow(1 + hurdleRate, years);

  let impliedCagr: number | null = null;
  if (
    currentEps !== null &&
    currentEps > 0 &&
    exitPe !== null &&
    exitPe > 0 &&
    years > 0
  ) {
    const requiredFutureEps = requiredFuturePrice / exitPe;
    if (requiredFutureEps > 0) {
      impliedCagr = Math.pow(requiredFutureEps / currentEps, 1 / years) - 1;
    }
  }

  let impliedExitPe: number | null = null;
  if (
    currentEps !== null &&
    currentEps > 0 &&
    expectedCagr !== null &&
    years > 0
  ) {
    const projectedFutureEps = computeFutureEps(currentEps, expectedCagr, years);
    if (projectedFutureEps > 0) {
      impliedExitPe = requiredFuturePrice / projectedFutureEps;
    }
  }

  const cagrGap =
    impliedCagr !== null && historicalCagr !== null
      ? impliedCagr - historicalCagr
      : null;

  return {
    impliedCagr,
    impliedExitPe,
    historicalCagr,
    cagrGap,
    requiredFuturePrice,
  };
}

/**
 * Compute a 2D Break-Even Sensitivity Matrix across EPS CAGR (rows) x Exit P/E (cols).
 */
export function computeBreakEvenMatrix(params: {
  currentPrice: number;
  currentEps: number;
  cagrSteps: number[];
  peSteps: number[];
  hurdleRate: number;
  marginOfSafety: number;
  years: number;
  annualDividendPerShare?: number;
}): BreakEvenCell[][] {
  const {
    currentPrice,
    currentEps,
    cagrSteps,
    peSteps,
    hurdleRate,
    marginOfSafety,
    years,
    annualDividendPerShare = 0,
  } = params;

  return cagrSteps.map((cagr) =>
    peSteps.map((pe) => {
      const futureEps = computeFutureEps(currentEps, cagr, years);
      const futurePrice = computeFuturePrice(futureEps, pe);
      const npvAtHurdle = computeNpv(
        futurePrice,
        hurdleRate,
        years,
        annualDividendPerShare,
        Math.min(cagr, 0.1)
      );
      const impliedReturn = computeImpliedAnnualReturn(
        futurePrice,
        currentPrice,
        years,
        annualDividendPerShare,
        Math.min(cagr, 0.1)
      );
      const buyBelow = computeBuyBelowPrice(npvAtHurdle, marginOfSafety);
      return {
        cagr,
        pe,
        futurePrice,
        impliedReturn,
        npvAtHurdle,
        beatsHurdle: npvAtHurdle >= currentPrice,
        beatsMos: buyBelow >= currentPrice,
      };
    })
  );
}

// ── 2. Bear / Base / Bull Scenario Engine ───────────────────────────

export function seedDefaultScenarios(params: {
  epsCagr: EpsCagr;
  peHistory: PeHistoryEntry[];
  currentPe: number | null;
  expectedCagr: number | null;
  expectedPe: number | null;
}): ScenarioCase[] {
  const { epsCagr, peHistory, currentPe, expectedCagr, expectedPe } = params;

  const cagrCandidates = [
    epsCagr.threeYear,
    epsCagr.fiveYear,
    epsCagr.sevenYear,
  ].filter((v): v is number => v !== null && Number.isFinite(v));

  const baseCagr =
    expectedCagr ??
    (cagrCandidates.length > 0
      ? Math.max(-0.05, Math.min(0.25, median(cagrCandidates)))
      : 0.08);

  const peValues = peHistory
    .map((p) => p.peRatio)
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);

  const histAvgPe =
    peValues.length > 0
      ? peValues.reduce((s, v) => s + v, 0) / peValues.length
      : null;

  const basePe =
    expectedPe ??
    Math.max(8, Math.min(40, histAvgPe ?? currentPe ?? 15));

  const bearPe =
    peValues.length >= 3
      ? Math.max(6, Math.min(basePe * 0.85, peValues[Math.floor(peValues.length * 0.2)]))
      : Math.max(6, basePe * 0.75);

  const bullPe =
    peValues.length >= 3
      ? Math.min(55, Math.max(basePe * 1.15, peValues[Math.floor(peValues.length * 0.8)]))
      : Math.min(55, basePe * 1.25);

  return [
    {
      id: "bear",
      label: "Bear Case",
      probability: 0.25,
      cagr: Math.max(-0.1, Number((baseCagr - 0.05).toFixed(3))),
      exitPe: Number(bearPe.toFixed(1)),
    },
    {
      id: "base",
      label: "Base Case",
      probability: 0.5,
      cagr: Number(baseCagr.toFixed(3)),
      exitPe: Number(basePe.toFixed(1)),
    },
    {
      id: "bull",
      label: "Bull Case",
      probability: 0.25,
      cagr: Math.min(0.4, Number((baseCagr + 0.05).toFixed(3))),
      exitPe: Number(bullPe.toFixed(1)),
    },
  ];
}

export function computeScenarioAnalysis(params: {
  currentPrice: number;
  currentEps: number;
  scenarios: ScenarioCase[];
  hurdleRate: number;
  marginOfSafety: number;
  years: number;
  annualDividendPerShare?: number;
}): ScenarioAnalysisResult {
  const {
    currentPrice,
    currentEps,
    scenarios,
    hurdleRate,
    marginOfSafety,
    years,
    annualDividendPerShare = 0,
  } = params;

  const totalProb = scenarios.reduce((sum, s) => sum + Math.max(0, s.probability), 0) || 1;

  const outcomes: ScenarioOutcome[] = scenarios.map((s) => {
    const normalizedProb = Math.max(0, s.probability) / totalProb;
    const futureEps = computeFutureEps(currentEps, s.cagr, years);
    const futurePrice = computeFuturePrice(futureEps, s.exitPe);
    const fairValue = computeNpv(
      futurePrice,
      hurdleRate,
      years,
      annualDividendPerShare,
      Math.min(s.cagr, 0.1)
    );
    const impliedReturn = computeImpliedAnnualReturn(
      futurePrice,
      currentPrice,
      years,
      annualDividendPerShare,
      Math.min(s.cagr, 0.1)
    );
    const upsidePct = currentPrice > 0 ? (fairValue - currentPrice) / currentPrice : 0;

    return {
      id: s.id,
      label: s.label,
      probability: normalizedProb,
      futureEps,
      futurePrice,
      fairValue,
      impliedReturn,
      upsidePct,
    };
  });

  const expectedFairValue = outcomes.reduce(
    (sum, o) => sum + o.fairValue * o.probability,
    0
  );
  const expectedReturn = outcomes.reduce(
    (sum, o) => sum + o.impliedReturn * o.probability,
    0
  );
  const buyBelowPrice = computeBuyBelowPrice(expectedFairValue, marginOfSafety);

  const bull = outcomes.find((o) => o.id === "bull");
  const bear = outcomes.find((o) => o.id === "bear");
  const bullUpsidePct = bull?.upsidePct ?? 0;
  const bearDownsidePct = bear?.upsidePct ?? 0;

  let asymmetryRatio: number | null = null;
  if (bullUpsidePct > 0 && bearDownsidePct < 0) {
    asymmetryRatio = bullUpsidePct / Math.abs(bearDownsidePct);
  } else if (bullUpsidePct > 0 && bearDownsidePct >= 0) {
    asymmetryRatio = Infinity;
  }

  return {
    outcomes,
    expectedFairValue,
    expectedReturn,
    buyBelowPrice,
    bullUpsidePct,
    bearDownsidePct,
    asymmetryRatio,
  };
}

// ── 3. Deterministic Client-Side Monte Carlo Simulation ─────────────

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rand: () => number): [number, number] {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  const mag = Math.sqrt(-2 * Math.log(u1));
  return [
    mag * Math.cos(2 * Math.PI * u2),
    mag * Math.sin(2 * Math.PI * u2),
  ];
}

export function runMonteCarloSimulation(params: {
  currentPrice: number;
  currentEps: number;
  cagrMean: number;
  cagrStdDev: number;
  peMean: number;
  peStdDev: number;
  hurdleRate: number;
  marginOfSafety: number;
  years: number;
  annualDividendPerShare?: number;
  runs?: number;
  correlation?: number;
  seed?: number;
}): MonteCarloResult {
  const {
    currentPrice,
    currentEps,
    cagrMean,
    cagrStdDev,
    peMean,
    peStdDev,
    hurdleRate,
    marginOfSafety,
    years,
    annualDividendPerShare = 0,
    runs = 5000,
    correlation = 0.35,
    seed = 42,
  } = params;

  const rand = mulberry32(seed);
  const fairValues: number[] = new Array(runs);
  let beatHurdleCount = 0;
  let beatMosCount = 0;
  let lossCount = 0;

  const rho = Math.max(-0.9, Math.min(0.9, correlation));
  const ortho = Math.sqrt(1 - rho * rho);

  for (let i = 0; i < runs; i++) {
    const [z1, z2] = sampleStandardNormal(rand);
    const zPe = rho * z1 + ortho * z2;

    const sampledCagr = Math.max(-0.25, Math.min(0.6, cagrMean + cagrStdDev * z1));
    const sampledPe = Math.max(4, Math.min(80, peMean + peStdDev * zPe));

    const futureEps = computeFutureEps(currentEps, sampledCagr, years);
    const futurePrice = computeFuturePrice(futureEps, sampledPe);
    const fv = computeNpv(
      futurePrice,
      hurdleRate,
      years,
      annualDividendPerShare,
      Math.min(sampledCagr, 0.1)
    );
    fairValues[i] = fv;

    if (fv >= currentPrice) beatHurdleCount++;
    if (computeBuyBelowPrice(fv, marginOfSafety) >= currentPrice) beatMosCount++;

    // Loss check: total undiscounted value (futurePrice + cumulative dividends) < currentPrice
    const totalUndiscounted =
      futurePrice +
      (annualDividendPerShare > 0 ? annualDividendPerShare * years : 0);
    if (totalUndiscounted < currentPrice) lossCount++;
  }

  fairValues.sort((a, b) => a - b);

  const percentile = (p: number) => {
    const idx = Math.min(runs - 1, Math.max(0, Math.floor(p * (runs - 1))));
    return fairValues[idx];
  };

  const mean = fairValues.reduce((s, v) => s + v, 0) / runs;
  const p10 = percentile(0.1);
  const p25 = percentile(0.25);
  const p50 = percentile(0.5);
  const p75 = percentile(0.75);
  const p90 = percentile(0.9);

  // Histogram clipped to [p02, p98] for clean visual distribution
  const histMin = percentile(0.02);
  const histMax = Math.max(histMin + 1, percentile(0.98));
  const binCount = 16;
  const binWidth = (histMax - histMin) / binCount;
  const bins: MonteCarloBin[] = Array.from({ length: binCount }, (_, idx) => ({
    min: histMin + idx * binWidth,
    max: histMin + (idx + 1) * binWidth,
    count: 0,
    pct: 0,
  }));

  for (const fv of fairValues) {
    const idx = Math.min(
      binCount - 1,
      Math.max(0, Math.floor((fv - histMin) / binWidth))
    );
    bins[idx].count++;
  }
  for (const bin of bins) {
    bin.pct = bin.count / runs;
  }

  // First-order tornado sensitivity (1-sigma swing in each input independently)
  const fvCagrHigh = computeNpv(
    computeFuturePrice(computeFutureEps(currentEps, cagrMean + cagrStdDev, years), peMean),
    hurdleRate,
    years,
    annualDividendPerShare
  );
  const fvCagrLow = computeNpv(
    computeFuturePrice(computeFutureEps(currentEps, cagrMean - cagrStdDev, years), peMean),
    hurdleRate,
    years,
    annualDividendPerShare
  );
  const fvPeHigh = computeNpv(
    computeFuturePrice(computeFutureEps(currentEps, cagrMean, years), peMean + peStdDev),
    hurdleRate,
    years,
    annualDividendPerShare
  );
  const fvPeLow = computeNpv(
    computeFuturePrice(computeFutureEps(currentEps, cagrMean, years), Math.max(4, peMean - peStdDev)),
    hurdleRate,
    years,
    annualDividendPerShare
  );

  const cagrVar = Math.pow(fvCagrHigh - fvCagrLow, 2);
  const peVar = Math.pow(fvPeHigh - fvPeLow, 2);
  const totalVar = cagrVar + peVar;

  return {
    runs,
    p10,
    p25,
    median: p50,
    mean,
    p75,
    p90,
    probBeatHurdle: beatHurdleCount / runs,
    probBeatMos: beatMosCount / runs,
    probLoss: lossCount / runs,
    histogram: bins,
    sensitivity: {
      cagrVarianceShare: totalVar > 0 ? cagrVar / totalVar : 0.5,
      peVarianceShare: totalVar > 0 ? peVar / totalVar : 0.5,
    },
  };
}

// ── 4. Munger Self-Consistency & Cross-Method Reconciliation ────────

export interface BookValueConsistencyCheck {
  maxSustainableGrowth: number;
  isExceedingSustainable: boolean;
  impliedRetentionRatio: number | null;
  message: string | null;
}

export function checkBookValueConsistency(params: {
  expectedBvpsCagr: number | null;
  expectedRoe: number | null;
  payoutRatio?: number | null;
}): BookValueConsistencyCheck {
  const { expectedBvpsCagr, expectedRoe, payoutRatio } = params;
  if (expectedBvpsCagr === null || expectedRoe === null || expectedRoe <= 0) {
    return {
      maxSustainableGrowth: 0,
      isExceedingSustainable: false,
      impliedRetentionRatio: null,
      message: null,
    };
  }

  const effectivePayout =
    payoutRatio !== null && payoutRatio !== undefined && Number.isFinite(payoutRatio)
      ? Math.max(0, Math.min(1, payoutRatio))
      : 0;

  const maxSustainableGrowth = expectedRoe * (1 - effectivePayout);
  const impliedRetentionRatio = expectedBvpsCagr / expectedRoe;
  const isExceedingSustainable = expectedBvpsCagr > maxSustainableGrowth + 0.005;

  let message: string | null = null;
  if (isExceedingSustainable) {
    const payoutNote =
      effectivePayout > 0.01
        ? ` With a ${(effectivePayout * 100).toFixed(0)}% dividend payout ratio, max organic BVPS growth is ~${(maxSustainableGrowth * 100).toFixed(1)}%/yr.`
        : ` Even retaining 100% of earnings, a ${(expectedRoe * 100).toFixed(1)}% ROE caps organic BVPS growth at ${(expectedRoe * 100).toFixed(1)}%/yr.`;

    message = `Accounting consistency check: your ${(expectedBvpsCagr * 100).toFixed(1)}% BVPS growth exceeds ROE x retention.${payoutNote} Growth above this requires accretive share issuance above book value.`;
  }

  return {
    maxSustainableGrowth,
    isExceedingSustainable,
    impliedRetentionRatio,
    message,
  };
}

export function computeCrossMethodReconciliation(params: {
  futureEpsEarnings: number | null;
  futureEpsBookValue: number | null;
  futureBvps: number | null;
  expectedRoe: number | null;
  expectedPeEarnings: number | null;
  expectedPeBv: number | null;
}): {
  impliedRoeFromEarnings: number | null;
  explanation: string | null;
} {
  const {
    futureEpsEarnings,
    futureEpsBookValue,
    futureBvps,
    expectedRoe,
    expectedPeEarnings,
    expectedPeBv,
  } = params;

  if (
    futureEpsEarnings === null ||
    futureEpsBookValue === null ||
    futureBvps === null ||
    futureBvps <= 0
  ) {
    return { impliedRoeFromEarnings: null, explanation: null };
  }

  const impliedRoeFromEarnings = futureEpsEarnings / futureBvps;
  const parts: string[] = [];

  if (expectedRoe !== null) {
    const roeDiff = impliedRoeFromEarnings - expectedRoe;
    if (Math.abs(roeDiff) > 0.02) {
      parts.push(
        `Your Earnings model implies Year-N EPS of $${futureEpsEarnings.toFixed(2)} (requiring ~${(impliedRoeFromEarnings * 100).toFixed(1)}% ROE on projected book value), versus your Book Value assumption of ${(expectedRoe * 100).toFixed(1)}% ROE ($${futureEpsBookValue.toFixed(2)} EPS).`
      );
    }
  }

  if (
    expectedPeEarnings !== null &&
    expectedPeBv !== null &&
    Math.abs(expectedPeEarnings - expectedPeBv) >= 1
  ) {
    parts.push(
      `Exit P/E assumptions also differ (${expectedPeEarnings.toFixed(1)}x in Earnings vs ${expectedPeBv.toFixed(1)}x in Book Value).`
    );
  }

  return {
    impliedRoeFromEarnings,
    explanation: parts.length > 0 ? parts.join(" ") : null,
  };
}

// ── 5. Greenwald Earnings Power Value (EPV) ─────────────────────────

export function computeEpv(params: {
  normalizedEps: number;
  discountRate: number;
  currentPrice: number;
}): EpvBreakdown | null {
  const { normalizedEps, discountRate, currentPrice } = params;
  if (normalizedEps <= 0 || discountRate <= 0 || currentPrice <= 0) return null;

  const epvPerShare = normalizedEps / discountRate;
  const growthPremiumPerShare = currentPrice - epvPerShare;
  const growthPremiumPct = growthPremiumPerShare / currentPrice;
  const epvCoveragePct = epvPerShare / currentPrice;

  return {
    normalizedEps,
    discountRate,
    epvPerShare,
    currentPrice,
    growthPremiumPerShare,
    growthPremiumPct,
    epvCoveragePct,
  };
}

// ── 6. DuPont Decomposition, Quality Signals & Diagnostics ──────────

export function computeDuPontHistory(params: {
  roeHistory: RoeHistoryEntry[];
  netMarginHistory: AnnualMetricEntry[];
  assetTurnoverHistory: AnnualMetricEntry[];
  debtEquityHistory: DebtEquityHistoryEntry[];
}): DuPontEntry[] {
  const { roeHistory, netMarginHistory, assetTurnoverHistory, debtEquityHistory } = params;

  const byYear = <T extends { year: string }>(arr: T[]) =>
    new Map(arr.map((item) => [item.year, item]));

  const nmMap = byYear(netMarginHistory);
  const atMap = byYear(assetTurnoverHistory);
  const deMap = byYear(debtEquityHistory);

  return roeHistory.slice(0, 6).map((r) => {
    const netMargin = nmMap.get(r.year)?.value ?? null;
    const assetTurnover = atMap.get(r.year)?.value ?? null;
    const de = deMap.get(r.year)?.debtToEquity ?? null;

    // Equity Multiplier = Assets / Equity; from ROE / (NM * AT) when available, else 1 + D/E
    let equityMultiplier: number | null = null;
    if (
      r.roe !== null &&
      netMargin !== null &&
      assetTurnover !== null &&
      Math.abs(netMargin * assetTurnover) > 1e-6
    ) {
      const derived = r.roe / (netMargin * assetTurnover);
      if (Number.isFinite(derived) && derived > 0 && derived < 50) {
        equityMultiplier = derived;
      }
    }
    if (equityMultiplier === null && de !== null && de >= 0) {
      equityMultiplier = 1 + de;
    }

    return {
      year: r.year,
      roe: r.roe,
      netMargin,
      assetTurnover,
      equityMultiplier,
    };
  });
}

export function isFinancialIndustry(industry?: string): boolean {
  if (!industry) return false;
  return /bank|insur|financial|capital market|credit|thrift|reit/i.test(industry);
}

export function detectCyclicalEarnings(epsHistory: EpsHistoryEntry[]): boolean {
  const vals = epsHistory
    .slice(0, 7)
    .map((e) => e.epsDiluted)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (vals.length < 4) return false;
  const hasNegativeYear = vals.some((v) => v <= 0);
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const peakToTroughSwing = mean > 0 ? (max - min) / mean : 0;

  return hasNegativeYear || peakToTroughSwing > 1.25;
}

export function computeQualitySignals(params: {
  quote: QuoteData;
  epsHistory: EpsHistoryEntry[];
  roeHistory: RoeHistoryEntry[];
  debtEquityHistory: DebtEquityHistoryEntry[];
  roicHistory: AnnualMetricEntry[];
  operatingMarginHistory: AnnualMetricEntry[];
  currentRatioHistory: AnnualMetricEntry[];
  currentFcfPerShare: number | null;
  isFinancialSector: boolean;
}): QualitySignal[] {
  const {
    quote,
    epsHistory,
    roeHistory,
    debtEquityHistory,
    roicHistory,
    operatingMarginHistory,
    currentRatioHistory,
    currentFcfPerShare,
    isFinancialSector,
  } = params;

  const signals: QualitySignal[] = [];

  // 1. Positive Earnings
  signals.push({
    id: "positive-eps",
    label: "Positive Earnings",
    passed: quote.eps !== null ? quote.eps > 0 : null,
    detail: quote.eps !== null ? `TTM EPS ${quote.eps.toFixed(2)}` : "EPS unavailable",
  });

  // 2. Positive Free Cash Flow
  signals.push({
    id: "positive-fcf",
    label: "Positive Free Cash Flow",
    passed: currentFcfPerShare !== null ? currentFcfPerShare > 0 : null,
    detail:
      currentFcfPerShare !== null
        ? `FCF/sh ${currentFcfPerShare.toFixed(2)}`
        : "FCF data unavailable",
  });

  // 3. Cash Conversion (FCF >= 80% of Net Income)
  const cashConversion =
    currentFcfPerShare !== null && quote.eps !== null && quote.eps > 0
      ? currentFcfPerShare / quote.eps
      : null;
  signals.push({
    id: "cash-conversion",
    label: "Cash-Backed Earnings",
    passed: cashConversion !== null ? cashConversion >= 0.8 : null,
    detail:
      cashConversion !== null
        ? `FCF / EPS = ${(cashConversion * 100).toFixed(0)}% (target ≥ 80%)`
        : "Needs positive EPS & FCF",
  });

  // 4. High Capital Efficiency (ROIC >= 12% or ROE >= 15%)
  const latestRoic = roicHistory[0]?.value ?? null;
  const latestRoe = roeHistory[0]?.roe ?? null;
  if (latestRoic !== null) {
    signals.push({
      id: "high-roic",
      label: "Moat-Grade ROIC (≥ 12%)",
      passed: latestRoic >= 0.12,
      detail: `Latest ROIC ${(latestRoic * 100).toFixed(1)}%`,
    });
  } else {
    signals.push({
      id: "high-roe",
      label: "Strong ROE (≥ 15%)",
      passed: latestRoe !== null ? latestRoe >= 0.15 : null,
      detail: latestRoe !== null ? `Latest ROE ${(latestRoe * 100).toFixed(1)}%` : "ROE unavailable",
    });
  }

  // 5. Operating Margin Trend (stable or expanding vs 3 yrs ago)
  const latestOm = operatingMarginHistory[0]?.value ?? null;
  const prevOm = operatingMarginHistory[Math.min(3, operatingMarginHistory.length - 1)]?.value ?? null;
  signals.push({
    id: "margin-trend",
    label: "Stable / Expanding Margins",
    passed:
      latestOm !== null && prevOm !== null ? latestOm >= prevOm - 0.015 : null,
    detail:
      latestOm !== null && prevOm !== null
        ? `Op Margin ${(prevOm * 100).toFixed(1)}% → ${(latestOm * 100).toFixed(1)}%`
        : "Insufficient margin history",
  });

  // 6. Balance Sheet Safety (skip raw D/E for financials)
  const latestDe = debtEquityHistory[0]?.debtToEquity ?? null;
  const latestCr = currentRatioHistory[0]?.value ?? null;
  if (!isFinancialSector) {
    signals.push({
      id: "leverage-safe",
      label: "Conservative Leverage (D/E ≤ 1.5)",
      passed: latestDe !== null ? latestDe <= 1.5 : null,
      detail: latestDe !== null ? `Latest D/E ${latestDe.toFixed(2)}` : "D/E unavailable",
    });
    signals.push({
      id: "liquidity-safe",
      label: "Healthy Liquidity (Current Ratio ≥ 1.2)",
      passed: latestCr !== null ? latestCr >= 1.2 : null,
      detail: latestCr !== null ? `Current Ratio ${latestCr.toFixed(2)}x` : "Current ratio unavailable",
    });
  } else {
    // Consistent profitability over past 5 years for banks/insurers
    const recentEps = epsHistory.slice(0, 5).map((e) => e.epsDiluted).filter((v): v is number => v !== null);
    signals.push({
      id: "consistent-profits",
      label: "5-Yr Unbroken Profitability",
      passed: recentEps.length >= 3 ? recentEps.every((v) => v > 0) : null,
      detail: recentEps.length >= 3 ? `${recentEps.filter((v) => v > 0).length}/${recentEps.length} profitable years` : "Limited EPS history",
    });
  }

  return signals;
}

export function computeStockDiagnostics(params: {
  quote: QuoteData;
  currentBvps: number | null;
  currentRoe: number | null;
  quality: QualityMetrics;
}): StockDiagnostic[] {
  const { quote, currentBvps, currentRoe, quality } = params;
  const diagnostics: StockDiagnostic[] = [];

  if (quality.currencyMismatch) {
    diagnostics.push({
      id: "currency-mismatch",
      severity: "danger",
      category: "currency",
      title: `Reporting Currency Mismatch (${quote.currency} vs USD)`,
      message: `${quote.symbol} trades on ${quote.exchange} in USD, while Finnhub reports financial statements in ${quote.currency}. Verify EPS and BVPS currency before trusting P/E or NPV.`,
    });
  }

  if (quote.eps !== null && quote.eps <= 0) {
    diagnostics.push({
      id: "negative-eps",
      severity: "warning",
      category: "valuation",
      title: "Negative TTM Earnings",
      message:
        "Standard EPS compounding does not work on negative earnings. Enable Normalized 5-Yr Avg EPS or use Owner Earnings (FCF) / Book Value instead.",
    });
  }

  if (currentBvps !== null && (currentBvps <= 0 || (quote.price / currentBvps > 15 && (currentRoe ?? 0) > 0.6))) {
    diagnostics.push({
      id: "buyback-distorted-bv",
      severity: "info",
      category: "accounting",
      title: "Book Value Distorted by Capital-Light / Buyback Structure",
      message:
        "Very low or negative Book Value per share (common in heavy share-buyback compounders) makes Book Value valuation unreliable. Prefer Earnings or Owner Earnings (FCF).",
    });
  }

  if (quality.isFinancialSector) {
    diagnostics.push({
      id: "financial-sector",
      severity: "info",
      category: "industry",
      title: `Financial Sector (${quote.industry})`,
      message:
        "High Debt-to-Equity is normal for banks and insurers because customer deposits/float count as liabilities. Book Value + ROE is especially well-suited here.",
    });
  }

  if (quality.isCyclicalEarnings) {
    diagnostics.push({
      id: "cyclical-earnings",
      severity: "warning",
      category: "valuation",
      title: "Volatile / Cyclical Earnings Detected",
      message:
        "Historical EPS shows large peak-to-trough swings. Compounding peak-cycle TTM EPS can create a value trap — consider toggling 'Normalized 5-Yr Avg EPS' in Step 1.",
    });
  }

  if (quality.cashConversion !== null && quality.cashConversion < 0.65 && (quote.eps ?? 0) > 0) {
    diagnostics.push({
      id: "low-cash-conversion",
      severity: "warning",
      category: "quality",
      title: `Weak Cash Conversion (${(quality.cashConversion * 100).toFixed(0)}%)`,
      message:
        "Free cash flow per share trails reported EPS significantly. Check for heavy CapEx, working-capital drag, or aggressive accruals in the cash flow statement.",
    });
  }

  if (quality.bvpsEstimatedFromCurrentShares) {
    diagnostics.push({
      id: "bvps-share-estimate",
      severity: "info",
      category: "accounting",
      title: "Historical BVPS Adjusted by Current Share Count",
      message:
        "Finnhub returned aggregate book value rather than historical per-share series for this ticker; historical BVPS CAGR may be slightly affected by past buybacks or dilution.",
    });
  }

  return diagnostics;
}

// ── 7. Shareable URL Encoding & Markdown Memo Export ────────────────

export interface SharedValuationPayload {
  ticker: string;
  assumptions: WatchlistAssumptions;
}

export function encodeValuationToSearchParams(
  ticker: string,
  assumptions: WatchlistAssumptions
): string {
  const params = new URLSearchParams();
  params.set("t", ticker.toUpperCase());
  if (assumptions.expectedCagr !== null) params.set("cagr", (assumptions.expectedCagr * 100).toFixed(2));
  if (assumptions.expectedPe !== null) params.set("pe", assumptions.expectedPe.toFixed(1));
  if (assumptions.expectedBvpsCagr !== null) params.set("bcagr", (assumptions.expectedBvpsCagr * 100).toFixed(2));
  if (assumptions.expectedRoe !== null) params.set("roe", (assumptions.expectedRoe * 100).toFixed(2));
  if (assumptions.expectedPeBv !== null) params.set("pebv", assumptions.expectedPeBv.toFixed(1));
  if (assumptions.horizonYears && assumptions.horizonYears !== 5) {
    params.set("yrs", String(assumptions.horizonYears));
  }
  if (assumptions.hurdleRate && assumptions.hurdleRate !== 0.1) {
    params.set("hr", (assumptions.hurdleRate * 100).toFixed(1));
  }
  if (assumptions.marginOfSafety !== undefined && assumptions.marginOfSafety !== 0.15) {
    params.set("mos", (assumptions.marginOfSafety * 100).toFixed(0));
  }
  if (assumptions.includeDividends) {
    params.set("div", "1");
  }
  return `?${params.toString()}`;
}

export function decodeValuationFromSearchParams(
  search: string
): SharedValuationPayload | null {
  const params = new URLSearchParams(search);
  const ticker = params.get("t")?.trim().toUpperCase();
  if (!ticker) return null;

  const parseNum = (key: string, scale = 1): number | null => {
    const raw = params.get(key);
    if (raw === null) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num * scale : null;
  };

  return {
    ticker,
    assumptions: {
      expectedCagr: parseNum("cagr", 0.01),
      expectedPe: parseNum("pe", 1),
      expectedBvpsCagr: parseNum("bcagr", 0.01),
      expectedRoe: parseNum("roe", 0.01),
      expectedPeBv: parseNum("pebv", 1),
      horizonYears: parseNum("yrs", 1) ?? undefined,
      hurdleRate: parseNum("hr", 0.01) ?? undefined,
      marginOfSafety: parseNum("mos", 0.01) ?? undefined,
      includeDividends: params.get("div") === "1" ? true : undefined,
    },
  };
}

export function generateMarkdownMemo(params: {
  quote: QuoteData;
  horizonYears: number;
  hurdleRate: number;
  marginOfSafety: number;
  earningsFairValue: number | null;
  earningsImpliedReturn: number | null;
  bookValueFairValue: number | null;
  expectedCagr: number | null;
  expectedPe: number | null;
  expectedBvpsCagr: number | null;
  expectedRoe: number | null;
  impliedMarketCagr: number | null;
  thesis?: { thesis: string; preMortem: string; killCriteria: string };
}): string {
  const {
    quote,
    horizonYears,
    hurdleRate,
    marginOfSafety,
    earningsFairValue,
    earningsImpliedReturn,
    bookValueFairValue,
    expectedCagr,
    expectedPe,
    expectedBvpsCagr,
    expectedRoe,
    impliedMarketCagr,
    thesis,
  } = params;

  const fmtPct = (v: number | null) => (v !== null ? `${(v * 100).toFixed(1)}%` : "N/A");
  const fmtUsd = (v: number | null) => (v !== null ? `$${v.toFixed(2)}` : "N/A");
  const buyBelow =
    earningsFairValue !== null
      ? computeBuyBelowPrice(earningsFairValue, marginOfSafety)
      : null;

  const lines = [
    `# Valuation Memo: ${quote.symbol} (${quote.name})`,
    `_Generated ${new Date().toISOString().slice(0, 10)} | Horizon: ${horizonYears} yrs | Hurdle: ${(hurdleRate * 100).toFixed(0)}% | Margin of Safety: ${(marginOfSafety * 100).toFixed(0)}%_`,
    "",
    "## Snapshot",
    `- **Current Price:** ${fmtUsd(quote.price)}`,
    `- **Current EPS (TTM):** ${fmtUsd(quote.eps)} | **P/E:** ${quote.pe ? `${quote.pe.toFixed(1)}x` : "N/A"}`,
    `- **Market-Implied EPS CAGR (Reverse Valuation):** ${fmtPct(impliedMarketCagr)}`,
    "",
    "## Valuation Summary",
    "| Method | Fair Value (at Hurdle) | Buy-Below Price | Implied Return |",
    "| :--- | :---: | :---: | :---: |",
    `| Earnings (EPS x P/E) | ${fmtUsd(earningsFairValue)} | ${fmtUsd(buyBelow)} | ${fmtPct(earningsImpliedReturn)} |`,
    `| Book Value (BVPS x ROE) | ${fmtUsd(bookValueFairValue)} | ${fmtUsd(bookValueFairValue !== null ? computeBuyBelowPrice(bookValueFairValue, marginOfSafety) : null)} | — |`,
    "",
    "## Key Assumptions",
    `- Expected EPS CAGR: ${fmtPct(expectedCagr)} | Exit P/E: ${expectedPe !== null ? `${expectedPe.toFixed(1)}x` : "N/A"}`,
    `- Expected BVPS CAGR: ${fmtPct(expectedBvpsCagr)} | Expected ROE: ${fmtPct(expectedRoe)}`,
  ];

  if (thesis && (thesis.thesis || thesis.preMortem || thesis.killCriteria)) {
    lines.push("", "## Investment Thesis & Pre-Mortem");
    if (thesis.thesis) lines.push(`- **Core Thesis:** ${thesis.thesis}`);
    if (thesis.preMortem) lines.push(`- **Pre-Mortem (How This Loses Money):** ${thesis.preMortem}`);
    if (thesis.killCriteria) lines.push(`- **Kill Criteria:** ${thesis.killCriteria}`);
  }

  return lines.join("\n");
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}
