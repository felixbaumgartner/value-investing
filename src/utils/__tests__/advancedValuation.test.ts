import { describe, it, expect } from "vitest";
import {
  checkBookValueConsistency,
  computeBreakEvenMatrix,
  computeCrossMethodReconciliation,
  computeDuPontHistory,
  computeEpv,
  computeReverseValuation,
  computeScenarioAnalysis,
  decodeValuationFromSearchParams,
  encodeValuationToSearchParams,
  runMonteCarloSimulation,
} from "../advancedValuation";

describe("advanced value investing engine", () => {
  it("inverts price accurately to solve market-implied EPS CAGR", () => {
    // EPS = 5, Exit P/E = 20, Price = 100, Hurdle = 10%, 5 yrs
    // Required future price = 100 * 1.1^5 = 161.051 -> Future EPS = 8.05255 -> Implied CAGR = 10%
    const rev = computeReverseValuation({
      currentPrice: 100,
      currentEps: 5,
      exitPe: 20,
      expectedCagr: 0.1,
      historicalCagr: 0.07,
      hurdleRate: 0.1,
      years: 5,
    });
    expect(rev.impliedCagr).toBeCloseTo(0.1, 4);
    expect(rev.impliedExitPe).toBeCloseTo(20, 4);
    expect(rev.cagrGap).toBeCloseTo(0.03, 4);
  });

  it("builds a 2D break-even matrix with monotonic returns", () => {
    const matrix = computeBreakEvenMatrix({
      currentPrice: 100,
      currentEps: 5,
      cagrSteps: [0.05, 0.1, 0.15],
      peSteps: [15, 20, 25],
      hurdleRate: 0.1,
      marginOfSafety: 0.15,
      years: 5,
    });
    expect(matrix).toHaveLength(3);
    expect(matrix[0]).toHaveLength(3);
    expect(matrix[0][0].beatsHurdle).toBe(false);
    expect(matrix[1][1].beatsHurdle).toBe(true);
    expect(matrix[2][2].beatsMos).toBe(true);
  });

  it("flags BVPS growth exceeding ROE x (1 - payout)", () => {
    const bad = checkBookValueConsistency({
      expectedBvpsCagr: 0.18,
      expectedRoe: 0.14,
      payoutRatio: 0.2,
    });
    expect(bad.isExceedingSustainable).toBe(true);
    expect(bad.maxSustainableGrowth).toBeCloseTo(0.112, 4);
    expect(bad.message).toBeTruthy();

    const good = checkBookValueConsistency({
      expectedBvpsCagr: 0.1,
      expectedRoe: 0.2,
      payoutRatio: 0.2,
    });
    expect(good.isExceedingSustainable).toBe(false);
  });

  it("explains cross-method divergence via implied Year-N ROE", () => {
    const rec = computeCrossMethodReconciliation({
      futureEpsEarnings: 12,
      futureEpsBookValue: 8,
      futureBvps: 40,
      expectedRoe: 0.2,
      expectedPeEarnings: 20,
      expectedPeBv: 20,
    });
    expect(rec.impliedRoeFromEarnings).toBeCloseTo(0.3, 4);
    expect(rec.explanation).toContain("30.0%");
  });

  it("computes Bear/Base/Bull probability-weighted value and asymmetry ratio", () => {
    const result = computeScenarioAnalysis({
      currentPrice: 100,
      currentEps: 5,
      scenarios: [
        { id: "bear", label: "Bear", probability: 0.25, cagr: 0.02, exitPe: 14 },
        { id: "base", label: "Base", probability: 0.5, cagr: 0.1, exitPe: 20 },
        { id: "bull", label: "Bull", probability: 0.25, cagr: 0.18, exitPe: 26 },
      ],
      hurdleRate: 0.1,
      marginOfSafety: 0.15,
      years: 5,
    });
    expect(result.outcomes).toHaveLength(3);
    expect(result.expectedFairValue).toBeGreaterThan(100);
    expect(result.asymmetryRatio).toBeGreaterThan(1);
    expect(result.buyBelowPrice).toBeCloseTo(result.expectedFairValue * 0.85, 2);
  });

  it("runs deterministic Monte Carlo simulation with valid quantiles & sensitivity", () => {
    const mc1 = runMonteCarloSimulation({
      currentPrice: 100,
      currentEps: 5,
      cagrMean: 0.1,
      cagrStdDev: 0.04,
      peMean: 20,
      peStdDev: 3,
      hurdleRate: 0.1,
      marginOfSafety: 0.15,
      years: 5,
      runs: 3000,
      seed: 123,
    });
    const mc2 = runMonteCarloSimulation({
      currentPrice: 100,
      currentEps: 5,
      cagrMean: 0.1,
      cagrStdDev: 0.04,
      peMean: 20,
      peStdDev: 3,
      hurdleRate: 0.1,
      marginOfSafety: 0.15,
      years: 5,
      runs: 3000,
      seed: 123,
    });

    expect(mc1.median).toBeCloseTo(mc2.median, 6);
    expect(mc1.p10).toBeLessThan(mc1.median);
    expect(mc1.median).toBeLessThan(mc1.p90);
    expect(mc1.probBeatHurdle).toBeGreaterThan(0.35);
    expect(mc1.probBeatHurdle).toBeLessThan(0.65);
    expect(
      mc1.sensitivity.cagrVarianceShare + mc1.sensitivity.peVarianceShare
    ).toBeCloseTo(1, 5);
  });

  it("decomposes Greenwald EPV vs implied growth premium", () => {
    const epv = computeEpv({
      normalizedEps: 9,
      discountRate: 0.09,
      currentPrice: 150,
    });
    expect(epv).not.toBeNull();
    expect(epv!.epvPerShare).toBeCloseTo(100, 4);
    expect(epv!.growthPremiumPerShare).toBeCloseTo(50, 4);
    expect(epv!.epvCoveragePct).toBeCloseTo(100 / 150, 4);
  });

  it("computes 3-Factor DuPont equity multiplier accurately", () => {
    const dupont = computeDuPontHistory({
      roeHistory: [{ year: "2024", roe: 0.3 }],
      netMarginHistory: [{ year: "2024", value: 0.2 }],
      assetTurnoverHistory: [{ year: "2024", value: 0.75 }],
      debtEquityHistory: [{ year: "2024", debtToEquity: 1.0 }],
    });
    expect(dupont[0].equityMultiplier).toBeCloseTo(2.0, 4);
  });

  it("round-trips shareable URL query parameters cleanly", () => {
    const query = encodeValuationToSearchParams("msft", {
      expectedCagr: 0.125,
      expectedPe: 26,
      expectedBvpsCagr: 0.14,
      expectedRoe: 0.32,
      expectedPeBv: 25,
      horizonYears: 7,
      hurdleRate: 0.12,
      marginOfSafety: 0.25,
      includeDividends: true,
    });
    const decoded = decodeValuationFromSearchParams(query);
    expect(decoded?.ticker).toBe("MSFT");
    expect(decoded?.assumptions.expectedCagr).toBeCloseTo(0.125, 4);
    expect(decoded?.assumptions.expectedPe).toBeCloseTo(26, 4);
    expect(decoded?.assumptions.horizonYears).toBe(7);
    expect(decoded?.assumptions.hurdleRate).toBeCloseTo(0.12, 4);
    expect(decoded?.assumptions.marginOfSafety).toBeCloseTo(0.25, 4);
    expect(decoded?.assumptions.includeDividends).toBe(true);
  });
});
