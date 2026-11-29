import type { EpsHistoryEntry, NpvResult } from "@/types/stock";
import { DISCOUNT_RATES, PROJECTION_YEARS } from "@/constants/valuation";

/**
 * Check whether a fundamental per-share baseline (EPS, BVPS, FCF/sh) is valid
 * for positive exponential compounding.
 */
export function canCompoundBaseline(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Compute CAGR (Compound Annual Growth Rate).
 * Returns null if either value is <= 0 (can't compute meaningful CAGR).
 */
export function computeCagr(
  beginValue: number,
  endValue: number,
  years: number
): number | null {
  if (years <= 0 || beginValue <= 0 || endValue <= 0) return null;
  return Math.pow(endValue / beginValue, 1 / years) - 1;
}

/**
 * Generic 3, 5, and 7-year CAGR helper for any most-recent-first series.
 */
export function computeSeriesCagrs(values: Array<number | null>): {
  threeYear: number | null;
  fiveYear: number | null;
  sevenYear: number | null;
} {
  const current = values[0];

  const computePeriodCagr = (years: 3 | 5 | 7): number | null => {
    const startingValue = values[years];
    if (
      current === null ||
      current === undefined ||
      startingValue === null ||
      startingValue === undefined
    ) {
      return null;
    }
    return computeCagr(startingValue, current, years);
  };

  return {
    threeYear: values.length > 3 ? computePeriodCagr(3) : null,
    fiveYear: values.length > 5 ? computePeriodCagr(5) : null,
    sevenYear: values.length > 7 ? computePeriodCagr(7) : null,
  };
}

/**
 * Given an array of EPS values sorted most-recent-first,
 * compute CAGR for 3, 5, and 7 year periods.
 */
export function computeEpsCagrs(epsValues: Array<number | null>): {
  threeYear: number | null;
  fiveYear: number | null;
  sevenYear: number | null;
} {
  return computeSeriesCagrs(epsValues);
}

/**
 * Compute a normalized (5-year average) EPS for smoothing cyclical earnings.
 * Returns null if fewer than 2 valid historical years exist or the average is <= 0.
 */
export function computeNormalizedEps(epsHistory: EpsHistoryEntry[], maxYears = 5): number | null {
  const valid = epsHistory
    .slice(0, maxYears)
    .map((e) => e.epsDiluted)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (valid.length < 2) return null;
  const avg = valid.reduce((sum, v) => sum + v, 0) / valid.length;
  return avg > 0 ? avg : null;
}

/**
 * Future EPS = Current EPS * (1 + expectedCagr)^years
 */
export function computeFutureEps(
  currentEps: number,
  expectedCagr: number,
  years: number = PROJECTION_YEARS
): number {
  return currentEps * Math.pow(1 + expectedCagr, years);
}

/**
 * Future Price = Future EPS * Expected P/E
 */
export function computeFuturePrice(
  futureEps: number,
  expectedPe: number
): number {
  return futureEps * expectedPe;
}

/**
 * Present value of projected annual dividends over `years` years.
 * Assumes annual dividend grows conservatively at `dividendGrowthRate` (clamped >= -0.2).
 */
export function computeDividendPv(
  annualDividendPerShare: number,
  discountRate: number,
  years: number = PROJECTION_YEARS,
  dividendGrowthRate = 0
): number {
  if (
    !Number.isFinite(annualDividendPerShare) ||
    annualDividendPerShare <= 0 ||
    years <= 0
  ) {
    return 0;
  }
  const g = Math.max(-0.2, Math.min(0.25, dividendGrowthRate));
  let pv = 0;
  for (let t = 1; t <= years; t++) {
    const divT = annualDividendPerShare * Math.pow(1 + g, t);
    pv += divT / Math.pow(1 + discountRate, t);
  }
  return pv;
}

/**
 * NPV = Future Price / (1 + discount_rate)^years + PV(dividends)
 */
export function computeNpv(
  futurePrice: number,
  discountRate: number,
  years: number = PROJECTION_YEARS,
  annualDividendPerShare = 0,
  dividendGrowthRate = 0
): number {
  const terminalPv = futurePrice / Math.pow(1 + discountRate, years);
  const divPv = computeDividendPv(
    annualDividendPerShare,
    discountRate,
    years,
    dividendGrowthRate
  );
  return terminalPv + divPv;
}

/**
 * Compute NPV at all standard discount rates (plus any custom hurdle rate if not already included).
 */
export function computeAllNpvs(
  futurePrice: number,
  years: number = PROJECTION_YEARS,
  annualDividendPerShare = 0,
  dividendGrowthRate = 0,
  rates: readonly number[] = DISCOUNT_RATES
): NpvResult[] {
  return rates.map((rate) => {
    const dividendPv = computeDividendPv(
      annualDividendPerShare,
      rate,
      years,
      dividendGrowthRate
    );
    return {
      discountRate: rate,
      discountRateLabel: `${(rate * 100).toFixed(0)}%`,
      npv: futurePrice / Math.pow(1 + rate, years) + dividendPv,
      dividendPv: dividendPv > 0 ? dividendPv : undefined,
    };
  });
}

// ── Book Value Valuation helpers ────────────────────────────────────

/**
 * Given an array of BVPS values sorted most-recent-first,
 * compute CAGR for 3, 5, and 7 year periods.
 */
export function computeBvpsCagrs(bvpsValues: Array<number | null>): {
  threeYear: number | null;
  fiveYear: number | null;
  sevenYear: number | null;
} {
  return computeSeriesCagrs(bvpsValues);
}

/**
 * Future BVPS = Current BVPS * (1 + expectedCagr)^years
 */
export function computeFutureBvps(
  currentBvps: number,
  expectedCagr: number,
  years: number = PROJECTION_YEARS
): number {
  return currentBvps * Math.pow(1 + expectedCagr, years);
}

/**
 * Future EPS (from book value) = Future BVPS * Expected ROE
 */
export function computeFutureEpsFromBv(
  futureBvps: number,
  expectedRoe: number
): number {
  return futureBvps * expectedRoe;
}

/**
 * Implied annual return (IRR) if you buy at currentPrice, collect growing
 * annual dividends (optional), and sell at futurePrice in `years` years.
 */
export function computeImpliedAnnualReturn(
  futurePrice: number,
  currentPrice: number,
  years: number = PROJECTION_YEARS,
  annualDividendPerShare = 0,
  dividendGrowthRate = 0
): number {
  if (currentPrice <= 0 || years <= 0) return 0;

  // Fast closed-form path when no dividends are modeled
  if (!Number.isFinite(annualDividendPerShare) || annualDividendPerShare <= 0) {
    if (futurePrice <= 0) return -1;
    return Math.pow(futurePrice / currentPrice, 1 / years) - 1;
  }

  // Exact IRR via bisection on NPV(r) - currentPrice = 0
  let lo = -0.95;
  let hi = 3.0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const pv = computeNpv(
      futurePrice,
      mid,
      years,
      annualDividendPerShare,
      dividendGrowthRate
    );
    if (pv > currentPrice) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * Explicit Buy-Below price applying a Margin of Safety discount to fair value.
 */
export function computeBuyBelowPrice(fairValue: number, marginOfSafety: number): number {
  if (!Number.isFinite(fairValue) || fairValue <= 0) return 0;
  const mos = Math.max(0, Math.min(0.75, marginOfSafety));
  return fairValue * (1 - mos);
}

// ── Verdict helpers (shared by ValuationSummary & WatchlistPanel) ───

export type Verdict = "undervalued" | "fairly-valued" | "overvalued";

export function getVerdict(
  currentPrice: number,
  npvAtHurdle: number,
  marginOfSafety = 0.15
): Verdict {
  if (currentPrice <= 0 || !Number.isFinite(npvAtHurdle)) return "fairly-valued";
  const band = Math.max(0.05, Math.min(0.5, marginOfSafety));
  if (npvAtHurdle > currentPrice * (1 + band)) return "undervalued";
  if (npvAtHurdle < currentPrice * (1 - band)) return "overvalued";
  return "fairly-valued";
}

export const verdictConfig: Record<
  Verdict,
  { label: string; className: string; description: string }
> = {
  undervalued: {
    label: "Potentially Undervalued",
    className: "bg-green-100 text-green-800 border-green-200",
    description:
      "Based on your inputs, the stock appears to be trading below its estimated fair value with a margin of safety.",
  },
  "fairly-valued": {
    label: "Fairly Valued",
    className: "bg-yellow-100 text-yellow-800 border-yellow-200",
    description:
      "Based on your inputs, the stock appears to be trading near its estimated fair value at your target discount rate.",
  },
  overvalued: {
    label: "Potentially Overvalued",
    className: "bg-red-100 text-red-800 border-red-200",
    description:
      "Based on your inputs, the stock appears to be trading above its estimated fair value at your target discount rate.",
  },
};
