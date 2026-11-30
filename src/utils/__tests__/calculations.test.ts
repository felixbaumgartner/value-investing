import { describe, it, expect } from "vitest";
import {
  assessEpsPredictability,
  canCompoundBaseline,
  computeBuyBelowPrice,
  computeCagr,
  computeCumulativeDividends,
  computeDividendPv,
  computeEpsCagrs,
  computeFutureEps,
  computeFuturePrice,
  computeImpliedAnnualReturn,
  computeJustifiedPb,
  computeMedian,
  computeNormalizedEps,
  computeNpv,
  getVerdict,
} from "../calculations";

describe("core valuation calculations", () => {
  it("computes CAGR accurately and returns null for non-positive endpoints", () => {
    expect(computeCagr(10, 16.1051, 5)).toBeCloseTo(0.1, 4);
    expect(computeCagr(-2, 5, 5)).toBeNull();
    expect(computeCagr(5, 0, 5)).toBeNull();
    expect(computeCagr(5, 10, 0)).toBeNull();
  });

  it("guards negative/zero baselines from compounding", () => {
    expect(canCompoundBaseline(5.2)).toBe(true);
    expect(canCompoundBaseline(0)).toBe(false);
    expect(canCompoundBaseline(-1.5)).toBe(false);
    expect(canCompoundBaseline(null)).toBe(false);
  });

  it("computes 3/5/7 year CAGRs cleanly from most-recent-first history", () => {
    // 10% per year backwards from 10
    const series = Array.from({ length: 8 }, (_, i) => 10 / Math.pow(1.1, i));
    const cagrs = computeEpsCagrs(series);
    expect(cagrs.threeYear).toBeCloseTo(0.1, 4);
    expect(cagrs.fiveYear).toBeCloseTo(0.1, 4);
    expect(cagrs.sevenYear).toBeCloseTo(0.1, 4);
  });

  it("computes normalized 5-year average EPS for cyclicals", () => {
    const history = [
      { year: "2025", eps: 8, epsDiluted: 8 },
      { year: "2024", eps: 2, epsDiluted: 2 },
      { year: "2023", eps: 5, epsDiluted: 5 },
      { year: "2022", eps: 5, epsDiluted: 5 },
    ];
    expect(computeNormalizedEps(history)).toBeCloseTo(5, 4);
  });

  it("preserves exact 5-year price-only NPV and adds dividend PV when included", () => {
    const futureEps = computeFutureEps(5, 0.1, 5);
    const futurePrice = computeFuturePrice(futureEps, 20);
    const baseNpv = computeNpv(futurePrice, 0.1, 5);
    expect(baseNpv).toBeCloseTo(100, 4);

    const divPv = computeDividendPv(2, 0.1, 5, 0);
    expect(divPv).toBeGreaterThan(7.5);
    expect(computeNpv(futurePrice, 0.1, 5, 2, 0)).toBeCloseTo(baseNpv + divPv, 4);
  });

  it("computes exact dividend-adjusted IRR higher than price-only CAGR", () => {
    const priceOnly = computeImpliedAnnualReturn(150, 100, 5, 0);
    const withDivs = computeImpliedAnnualReturn(150, 100, 5, 4, 0.05);
    expect(priceOnly).toBeCloseTo(Math.pow(1.5, 1 / 5) - 1, 4);
    expect(withDivs).toBeGreaterThan(priceOnly + 0.03);
  });

  it("computes Buy-Below price and margin-of-safety verdicts", () => {
    expect(computeBuyBelowPrice(200, 0.25)).toBeCloseTo(150, 4);
    expect(getVerdict(100, 120, 0.15)).toBe("undervalued");
    expect(getVerdict(100, 105, 0.15)).toBe("fairly-valued");
    expect(getVerdict(100, 80, 0.15)).toBe("overvalued");
  });

  it("computes median P/E resistant to outlier spikes", () => {
    expect(computeMedian([15, 16, 18, 19, 180])).toBeCloseTo(18, 4);
    expect(computeMedian([10, 20, 30, 40])).toBeCloseTo(25, 4);
    expect(computeMedian([])).toBeNull();
  });

  it("computes Buffettology cumulative dividends accurately", () => {
    expect(computeCumulativeDividends(2, 5, 0)).toBeCloseTo(10, 4);
    expect(computeCumulativeDividends(2, 10, 0.05)).toBeGreaterThan(26);
    expect(computeCumulativeDividends(0, 5, 0.05)).toBe(0);
  });

  it("classifies predictable Consumer Monopoly EPS vs cyclical EPS", () => {
    const steady = [
      { year: "2025", eps: 8.0, epsDiluted: 8.0 },
      { year: "2024", eps: 7.2, epsDiluted: 7.2 },
      { year: "2023", eps: 6.5, epsDiluted: 6.5 },
      { year: "2022", eps: 5.9, epsDiluted: 5.9 },
      { year: "2021", eps: 5.2, epsDiluted: 5.2 },
    ];
    expect(assessEpsPredictability(steady).rating).toBe("predictable");

    const cyclical = [
      { year: "2025", eps: 6.0, epsDiluted: 6.0 },
      { year: "2024", eps: -1.5, epsDiluted: -1.5 },
      { year: "2023", eps: 4.0, epsDiluted: 4.0 },
      { year: "2022", eps: 1.0, epsDiluted: 1.0 },
    ];
    expect(assessEpsPredictability(cyclical).rating).toBe("cyclical");
  });

  it("computes Gordon/Wilcox Justified P/B = (ROE - g) / (r - g)", () => {
    // ROE = 20%, g = 5%, r = 10% -> (0.20 - 0.05) / (0.10 - 0.05) = 3.0x
    expect(computeJustifiedPb(0.2, 0.05, 0.1)).toBeCloseTo(3.0, 4);
  });
});
