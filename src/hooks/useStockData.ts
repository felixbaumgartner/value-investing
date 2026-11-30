import { useState, useCallback, useMemo, useRef } from "react";
import {
  fetchQuote,
  fetchProfile,
  fetchBasicFinancials,
  fetchMsnPeRatio,
} from "@/api/stockApi";
import {
  assessEpsPredictability,
  canCompoundBaseline,
  computeCumulativeDividends,
  computeEpsCagrs,
  computeFutureEps,
  computeFuturePrice,
  computeAllNpvs,
  computeBvpsCagrs,
  computeFutureBvps,
  computeFutureEpsFromBv,
  computeNormalizedEps,
  computeSeriesCagrs,
  type EpsPredictability,
} from "@/utils/calculations";
import {
  computeDuPontHistory,
  computeQualitySignals,
  computeStockDiagnostics,
  detectCyclicalEarnings,
  isFinancialIndustry,
} from "@/utils/advancedValuation";
import { DISCOUNT_RATES, PROJECTION_YEARS } from "@/constants/valuation";
import type {
  AppStatus,
  AnnualMetricEntry,
  QuoteData,
  EpsHistoryEntry,
  PeHistoryEntry,
  EpsCagr,
  NpvResult,
  BvpsHistoryEntry,
  RoeHistoryEntry,
  DebtEquityHistoryEntry,
  QualityMetrics,
  StockDiagnostic,
  ValuationSettings,
  WatchlistAssumptions,
} from "@/types/stock";

export interface UseStockDataReturn {
  status: AppStatus;
  error: string | null;
  ticker: string;

  quote: QuoteData | null;
  epsHistory: EpsHistoryEntry[];
  peHistory: PeHistoryEntry[];
  epsCagr: EpsCagr;
  currentEps: number | null;
  currentPe: number | null;

  // Tabs 1 & 2 Buffettology controls (defaults: 5Y, dividends off — identical to original)
  buffettologyHorizon: 5 | 10;
  setBuffettologyHorizon: (years: 5 | 10) => void;
  buffettologyIncludeDividends: boolean;
  setBuffettologyIncludeDividends: (include: boolean) => void;
  epsPredictability: {
    rating: EpsPredictability;
    positiveYears: number;
    totalYears: number;
    upYears: number;
    summary: string;
  };
  earningsCumulativeDividends: number;
  bvCumulativeDividends: number;
  buffettologyDividendPerShare: number;

  // Earnings tab
  expectedCagr: number | null;
  expectedPe: number | null;
  futureEps: number | null;
  futurePrice: number | null;
  npvResults: NpvResult[];

  // Existing Book Value tab (100% untouched calculations)
  bvpsHistory: BvpsHistoryEntry[];
  bvpsCagr: EpsCagr;
  roeHistory: RoeHistoryEntry[];
  debtEquityHistory: DebtEquityHistoryEntry[];
  currentBvps: number | null;
  currentRoe: number | null;
  expectedBvpsCagr: number | null;
  expectedRoe: number | null;
  expectedPeBv: number | null;
  futureBvps: number | null;
  futureEpsFromBv: number | null;
  futurePriceFromBv: number | null;
  npvResultsBv: NpvResult[];

  // Settings & data for the NEW additive tabs (Reverse/Scenarios, Owner Earnings/EPV, Quality/Peers)
  settings: ValuationSettings;
  updateSettings: (partial: Partial<ValuationSettings>) => void;
  quality: QualityMetrics | null;
  diagnostics: StockDiagnostic[];
  effectiveAdvancedBaseEps: number | null;

  // New Tab: Owner Earnings (FCF)
  expectedFcfCagr: number | null;
  expectedPfcf: number | null;
  sbcHaircut: number;
  adjustedBaseFcf: number | null;
  futureFcf: number | null;
  futurePriceFromFcf: number | null;
  npvResultsFcf: NpvResult[];

  fetchStock: (ticker: string, initialAssumptions?: WatchlistAssumptions) => Promise<void>;
  setExpectedCagr: (cagr: number) => void;
  setExpectedPe: (pe: number) => void;
  setExpectedBvpsCagr: (cagr: number) => void;
  setExpectedRoe: (roe: number) => void;
  setExpectedPeBv: (pe: number) => void;
  setExpectedFcfCagr: (cagr: number) => void;
  setExpectedPfcf: (pfcf: number) => void;
  setSbcHaircut: (haircut: number) => void;
  reset: () => void;
}

const DEFAULT_SETTINGS: ValuationSettings = {
  horizonYears: PROJECTION_YEARS,
  hurdleRate: 0.1,
  marginOfSafety: 0.15,
  includeDividends: false,
  useNormalizedEps: false,
};

function toFiniteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function extractYear(date: string): string {
  return date.slice(0, 4);
}

function metricPercentToDecimal(value: number | null | undefined): number | null {
  const n = toFiniteNumber(value);
  if (n === null) return null;
  return n / 100;
}

function parseSeriesRatio(
  series: Array<{ period: string; v: number }> | undefined,
  maxItems = 8
): AnnualMetricEntry[] {
  if (!Array.isArray(series)) return [];
  const raw = series.slice(0, maxItems).map((item) => ({
    year: extractYear(item.period),
    value: toFiniteNumber(item.v),
  }));
  const validAbs = raw
    .map((r) => (r.value !== null ? Math.abs(r.value) : null))
    .filter((v): v is number => v !== null);
  const looksLikePercentPoints =
    validAbs.length > 0 && validAbs.filter((v) => v > 3).length > validAbs.length / 2;

  return raw.map((r) => ({
    year: r.year,
    value:
      r.value === null
        ? null
        : looksLikePercentPoints
          ? r.value / 100
          : r.value,
  }));
}

function parseSeriesNumber(
  series: Array<{ period: string; v: number }> | undefined,
  maxItems = 8
): AnnualMetricEntry[] {
  if (!Array.isArray(series)) return [];
  return series.slice(0, maxItems).map((item) => ({
    year: extractYear(item.period),
    value: toFiniteNumber(item.v),
  }));
}

function isUsExchange(exchange?: string): boolean {
  if (!exchange) return false;
  return /NASDAQ|NEW YORK STOCK EXCHANGE|NYSE|AMEX|BATS|ARCA/i.test(exchange);
}

function buildDiscountRates(hurdleRate: number): number[] {
  const set = new Set<number>([...DISCOUNT_RATES, hurdleRate]);
  return Array.from(set).sort((a, b) => a - b);
}

export function useStockData(): UseStockDataReturn {
  const [status, setStatus] = useState<AppStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [ticker, setTicker] = useState("");

  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [epsHistory, setEpsHistory] = useState<EpsHistoryEntry[]>([]);
  const [peHistory, setPeHistory] = useState<PeHistoryEntry[]>([]);
  const [epsCagr, setEpsCagr] = useState<EpsCagr>({
    threeYear: null,
    fiveYear: null,
    sevenYear: null,
  });

  // Tabs 1 & 2 Buffettology controls (5Y & price-only by default)
  const [buffettologyHorizon, setBuffettologyHorizon] = useState<5 | 10>(5);
  const [buffettologyIncludeDividends, setBuffettologyIncludeDividends] =
    useState<boolean>(false);

  // Existing Earnings tab state
  const [expectedCagr, setExpectedCagrState] = useState<number | null>(null);
  const [expectedPe, setExpectedPeState] = useState<number | null>(null);
  const requestIdRef = useRef(0);

  // Existing Book Value tab state
  const [bvpsHistory, setBvpsHistory] = useState<BvpsHistoryEntry[]>([]);
  const [bvpsCagr, setBvpsCagr] = useState<EpsCagr>({
    threeYear: null,
    fiveYear: null,
    sevenYear: null,
  });
  const [roeHistory, setRoeHistory] = useState<RoeHistoryEntry[]>([]);
  const [debtEquityHistory, setDebtEquityHistory] = useState<DebtEquityHistoryEntry[]>([]);
  const [currentBvps, setCurrentBvps] = useState<number | null>(null);
  const [expectedBvpsCagr, setExpectedBvpsCagrState] = useState<number | null>(null);
  const [expectedRoe, setExpectedRoeState] = useState<number | null>(null);
  const [expectedPeBv, setExpectedPeBvState] = useState<number | null>(null);

  // New additive tabs state
  const [settings, setSettings] = useState<ValuationSettings>(DEFAULT_SETTINGS);
  const [quality, setQuality] = useState<QualityMetrics | null>(null);
  const [expectedFcfCagr, setExpectedFcfCagrState] = useState<number | null>(null);
  const [expectedPfcf, setExpectedPfcfState] = useState<number | null>(null);
  const [sbcHaircut, setSbcHaircutState] = useState<number>(0);

  const currentEps = quote?.eps ?? null;
  const currentPe = quote?.pe ?? null;
  const currentRoe = roeHistory.length > 0 ? roeHistory[0].roe : null;

  const buffettologyDividendPerShare = useMemo(() => {
    if (!buffettologyIncludeDividends) return 0;
    return quote?.dividendPerShare && quote.dividendPerShare > 0
      ? quote.dividendPerShare
      : 0;
  }, [buffettologyIncludeDividends, quote?.dividendPerShare]);

  const epsPredictability = useMemo(
    () => assessEpsPredictability(epsHistory),
    [epsHistory]
  );

  // ── Earnings tab derived values (5Y/10Y + optional dividends + negative-EPS guard) ──
  const futureEps = useMemo(() => {
    if (!canCompoundBaseline(currentEps) || expectedCagr === null) return null;
    return computeFutureEps(currentEps, expectedCagr, buffettologyHorizon);
  }, [currentEps, expectedCagr, buffettologyHorizon]);

  const futurePrice = useMemo(() => {
    if (futureEps === null || expectedPe === null) return null;
    return computeFuturePrice(futureEps, expectedPe);
  }, [futureEps, expectedPe]);

  const earningsDivGrowth = expectedCagr !== null ? Math.min(expectedCagr, 0.1) : 0;

  const earningsCumulativeDividends = useMemo(
    () =>
      computeCumulativeDividends(
        buffettologyDividendPerShare,
        buffettologyHorizon,
        earningsDivGrowth
      ),
    [buffettologyDividendPerShare, buffettologyHorizon, earningsDivGrowth]
  );

  const npvResults = useMemo(() => {
    if (futurePrice === null) return [];
    return computeAllNpvs(
      futurePrice,
      buffettologyHorizon,
      buffettologyDividendPerShare,
      earningsDivGrowth
    );
  }, [
    futurePrice,
    buffettologyHorizon,
    buffettologyDividendPerShare,
    earningsDivGrowth,
  ]);

  // ── Book Value tab derived values (5Y/10Y + optional dividends + negative-BVPS guard) ──
  const futureBvps = useMemo(() => {
    if (!canCompoundBaseline(currentBvps) || expectedBvpsCagr === null) return null;
    return computeFutureBvps(currentBvps, expectedBvpsCagr, buffettologyHorizon);
  }, [currentBvps, expectedBvpsCagr, buffettologyHorizon]);

  const futureEpsFromBv = useMemo(() => {
    if (futureBvps === null || expectedRoe === null) return null;
    return computeFutureEpsFromBv(futureBvps, expectedRoe);
  }, [futureBvps, expectedRoe]);

  const futurePriceFromBv = useMemo(() => {
    if (futureEpsFromBv === null || expectedPeBv === null) return null;
    return computeFuturePrice(futureEpsFromBv, expectedPeBv);
  }, [futureEpsFromBv, expectedPeBv]);

  const bvDivGrowth = expectedBvpsCagr !== null ? Math.min(expectedBvpsCagr, 0.1) : 0;

  const bvCumulativeDividends = useMemo(
    () =>
      computeCumulativeDividends(
        buffettologyDividendPerShare,
        buffettologyHorizon,
        bvDivGrowth
      ),
    [buffettologyDividendPerShare, buffettologyHorizon, bvDivGrowth]
  );

  const npvResultsBv = useMemo(() => {
    if (futurePriceFromBv === null) return [];
    return computeAllNpvs(
      futurePriceFromBv,
      buffettologyHorizon,
      buffettologyDividendPerShare,
      bvDivGrowth
    );
  }, [
    futurePriceFromBv,
    buffettologyHorizon,
    buffettologyDividendPerShare,
    bvDivGrowth,
  ]);

  // ── New Tabs derived values (Reverse/Scenarios & Owner Earnings/EPV) ──
  const effectiveAdvancedBaseEps = useMemo(() => {
    if (settings.useNormalizedEps && quality?.normalizedEps) {
      return quality.normalizedEps;
    }
    return currentEps;
  }, [settings.useNormalizedEps, quality?.normalizedEps, currentEps]);

  const effectiveDividendPerShare = useMemo(() => {
    if (!settings.includeDividends) return 0;
    return quote?.dividendPerShare && quote.dividendPerShare > 0
      ? quote.dividendPerShare
      : 0;
  }, [settings.includeDividends, quote?.dividendPerShare]);

  const advancedDiscountRates = useMemo(
    () => buildDiscountRates(settings.hurdleRate),
    [settings.hurdleRate]
  );

  const adjustedBaseFcf = useMemo(() => {
    const rawFcf = quality?.currentFcfPerShare ?? null;
    if (!canCompoundBaseline(rawFcf)) return null;
    return rawFcf * (1 - sbcHaircut);
  }, [quality?.currentFcfPerShare, sbcHaircut]);

  const futureFcf = useMemo(() => {
    if (!canCompoundBaseline(adjustedBaseFcf) || expectedFcfCagr === null) return null;
    return computeFutureEps(adjustedBaseFcf, expectedFcfCagr, settings.horizonYears);
  }, [adjustedBaseFcf, expectedFcfCagr, settings.horizonYears]);

  const futurePriceFromFcf = useMemo(() => {
    if (futureFcf === null || expectedPfcf === null) return null;
    return computeFuturePrice(futureFcf, expectedPfcf);
  }, [futureFcf, expectedPfcf]);

  const npvResultsFcf = useMemo(() => {
    if (futurePriceFromFcf === null) return [];
    const divGrowth = expectedFcfCagr !== null ? Math.min(expectedFcfCagr, 0.1) : 0;
    return computeAllNpvs(
      futurePriceFromFcf,
      settings.horizonYears,
      effectiveDividendPerShare,
      divGrowth,
      advancedDiscountRates
    );
  }, [
    futurePriceFromFcf,
    settings.horizonYears,
    effectiveDividendPerShare,
    expectedFcfCagr,
    advancedDiscountRates,
  ]);

  const diagnostics = useMemo(() => {
    if (!quote || !quality) return [];
    return computeStockDiagnostics({
      quote,
      currentBvps,
      currentRoe,
      quality,
    });
  }, [quote, quality, currentBvps, currentRoe]);

  const updateSettings = useCallback((partial: Partial<ValuationSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const fetchStock = useCallback(
    async (tickerInput: string, initialAssumptions?: WatchlistAssumptions) => {
      const t = tickerInput.trim().toUpperCase();
      if (!t) return;
      const requestId = ++requestIdRef.current;

      setTicker(t);
      setStatus("loading");
      setError(null);
      setExpectedCagrState(initialAssumptions?.expectedCagr ?? null);
      setExpectedPeState(initialAssumptions?.expectedPe ?? null);
      setExpectedBvpsCagrState(initialAssumptions?.expectedBvpsCagr ?? null);
      setExpectedRoeState(initialAssumptions?.expectedRoe ?? null);
      setExpectedPeBvState(initialAssumptions?.expectedPeBv ?? null);
      setExpectedFcfCagrState(initialAssumptions?.expectedFcfCagr ?? null);
      setExpectedPfcfState(initialAssumptions?.expectedPfcf ?? null);
      setSbcHaircutState(initialAssumptions?.sbcHaircut ?? 0);
      setBuffettologyHorizon(initialAssumptions?.horizonYears === 10 ? 10 : 5);
      setBuffettologyIncludeDividends(initialAssumptions?.includeDividends ?? false);
      setSettings({
        horizonYears: initialAssumptions?.horizonYears ?? PROJECTION_YEARS,
        hurdleRate: initialAssumptions?.hurdleRate ?? 0.1,
        marginOfSafety: initialAssumptions?.marginOfSafety ?? 0.15,
        includeDividends: initialAssumptions?.includeDividends ?? false,
        useNormalizedEps: false,
      });

      try {
        // All calls in parallel — MSN P/E is best-effort (returns null on failure)
        const [quoteData, profileData, metricsData, msnPe] = await Promise.all([
          fetchQuote(t),
          fetchProfile(t),
          fetchBasicFinancials(t),
          fetchMsnPeRatio(t),
        ]);

        if (requestId !== requestIdRef.current) return;

        const price = toFiniteNumber(quoteData.c);
        if (price === null || price <= 0) {
          throw new Error("Quote data did not include a valid stock price");
        }

        const m = metricsData.metric ?? {};
        const annual = metricsData.series?.annual ?? {};

        // Current EPS and P/E — prefer MSN P/E (unchanged core logic)
        const latestEps =
          toFiniteNumber(m.epsTTM) ?? toFiniteNumber(m.epsAnnual);
        const finnhubPe =
          toFiniteNumber(m.peTTM) ?? toFiniteNumber(m.peAnnual);
        const latestPe = msnPe ?? finnhubPe;
        const latestEpsCorrected =
          msnPe !== null && price > 0 ? price / msnPe : latestEps;

        // Extra metadata for new tabs
        const dividendYield = metricPercentToDecimal(
          m.dividendYieldIndicatedAnnual ?? m.currentDividendYieldTTM
        );
        const rawDps = toFiniteNumber(m.dividendPerShareAnnual ?? m.dividendPerShareTTM);
        const dividendPerShare =
          rawDps !== null && rawDps > 0
            ? rawDps
            : dividendYield !== null && dividendYield > 0
              ? price * dividendYield
              : null;
        const payoutRatio = metricPercentToDecimal(
          m.payoutRatioAnnual ?? m.payoutRatioTTM
        );
        const reportingCurrency = profileData.currency?.toUpperCase() || "USD";
        const currencyMismatch =
          isUsExchange(profileData.exchange) && reportingCurrency !== "USD";

        const builtQuote: QuoteData = {
          symbol: profileData.ticker,
          name: profileData.name || profileData.ticker,
          price,
          eps: latestEpsCorrected,
          pe: latestPe,
          marketCap: profileData.marketCapitalization
            ? profileData.marketCapitalization * 1_000_000
            : null,
          exchange: profileData.exchange,
          currency: reportingCurrency,
          industry: profileData.finnhubIndustry || undefined,
          dividendYield,
          dividendPerShare,
          payoutRatio,
          beta: toFiniteNumber(m.beta),
          week52High: toFiniteNumber(m["52WeekHigh"]),
          week52Low: toFiniteNumber(m["52WeekLow"]),
        };
        setQuote(builtQuote);

        // --- EPS history (unchanged core logic) ---
        const epsSeries = annual.eps ?? [];
        const epsEntries: EpsHistoryEntry[] = epsSeries.slice(0, 8).map((item) => {
          const eps = toFiniteNumber(item.v);
          return {
            year: extractYear(item.period),
            eps,
            epsDiluted: eps,
          };
        });
        setEpsHistory(epsEntries);
        setEpsCagr(computeEpsCagrs(epsEntries.map((e) => e.epsDiluted)));

        // --- P/E history (unchanged core logic) ---
        const peSeries = annual.pe ?? [];
        const peEntries: PeHistoryEntry[] = peSeries
          .slice(0, 8)
          .reduce<PeHistoryEntry[]>((entries, item) => {
            const pe = toFiniteNumber(item.v);
            if (pe !== null && pe > 0) {
              entries.push({ year: extractYear(item.period), peRatio: pe });
            }
            return entries;
          }, []);
        setPeHistory(peEntries);

        // --- Smart BVPS history (prefer per-share series, guard against double-dividing) ---
        const metricBvps =
          toFiniteNumber(m.bookValuePerShareAnnual) ??
          toFiniteNumber(m.bookValuePerShareQuarterly);
        const sharesOutstanding = toFiniteNumber(profileData.shareOutstanding);
        const directBvpsSeries = annual.bookValuePerShare ?? [];
        const bookValueSeries = annual.bookValue ?? [];
        let bvpsEstimatedFromCurrentShares = false;
        let bvpsEntries: BvpsHistoryEntry[] = [];

        if (directBvpsSeries.length > 0) {
          bvpsEntries = directBvpsSeries.slice(0, 8).map((item) => ({
            year: extractYear(item.period),
            bvps: toFiniteNumber(item.v),
          }));
        } else if (bookValueSeries.length > 0) {
          const firstRaw = toFiniteNumber(bookValueSeries[0]?.v);
          const alreadyPerShare =
            metricBvps !== null &&
            firstRaw !== null &&
            Math.abs(metricBvps) > 0.01 &&
            Math.abs(firstRaw / metricBvps) > 0.35 &&
            Math.abs(firstRaw / metricBvps) < 2.8;

          if (alreadyPerShare) {
            bvpsEntries = bookValueSeries.slice(0, 8).map((item) => ({
              year: extractYear(item.period),
              bvps: toFiniteNumber(item.v),
            }));
          } else {
            bvpsEstimatedFromCurrentShares = sharesOutstanding !== null;
            bvpsEntries = bookValueSeries.slice(0, 8).map((item) => {
              const totalBv = toFiniteNumber(item.v);
              const bvps =
                totalBv !== null &&
                sharesOutstanding !== null &&
                sharesOutstanding > 0
                  ? totalBv / sharesOutstanding
                  : null;
              return { year: extractYear(item.period), bvps };
            });
          }
        }
        setBvpsHistory(bvpsEntries);
        setBvpsCagr(computeBvpsCagrs(bvpsEntries.map((e) => e.bvps)));
        setCurrentBvps(metricBvps ?? bvpsEntries[0]?.bvps ?? null);

        // --- ROE history (unchanged core logic) ---
        const roeSeries = annual.roe ?? [];
        const roeEntries: RoeHistoryEntry[] = roeSeries.slice(0, 8).map((item) => ({
          year: extractYear(item.period),
          roe: toFiniteNumber(item.v),
        }));
        setRoeHistory(roeEntries);

        // --- Debt-to-Equity history (unchanged core logic) ---
        const deSeries = annual.totalDebtToEquity ?? [];
        const deEntries: DebtEquityHistoryEntry[] = deSeries
          .slice(0, 8)
          .map((item) => ({
            year: extractYear(item.period),
            debtToEquity: toFiniteNumber(item.v),
          }));
        setDebtEquityHistory(deEntries);

        // --- Additional Quality & Owner Earnings data for the new tabs ---
        const roicHistory = parseSeriesRatio(annual.roic ?? annual.roi, 8);
        const currentRoic =
          roicHistory[0]?.value ??
          metricPercentToDecimal(m.roic ?? m.roiTTM ?? m.roiAnnual);

        const operatingMarginHistory = parseSeriesRatio(annual.operatingMargin, 8);
        const netMarginHistory = parseSeriesRatio(annual.netMargin, 8);
        const grossMarginHistory = parseSeriesRatio(annual.grossMargin, 8);
        const assetTurnoverHistory = parseSeriesNumber(annual.assetTurnover, 8);
        const currentRatioHistory = parseSeriesNumber(annual.currentRatio, 8);
        const salesPerShareHistory = parseSeriesNumber(annual.salesPerShare, 8);
        const ebitPerShareHistory = parseSeriesNumber(annual.ebitPerShare, 8);

        let fcfPerShareHistory = parseSeriesNumber(
          annual.fcfPerShare ?? annual.freeCashFlowPerShare,
          8
        );
        if (fcfPerShareHistory.length === 0) {
          const fcfMarginSeries = parseSeriesRatio(annual.fcfMargin, 8);
          if (fcfMarginSeries.length > 0 && salesPerShareHistory.length > 0) {
            const salesByYear = new Map(
              salesPerShareHistory.map((s) => [s.year, s.value])
            );
            fcfPerShareHistory = fcfMarginSeries.map((fm) => {
              const sps = salesByYear.get(fm.year) ?? null;
              return {
                year: fm.year,
                value: fm.value !== null && sps !== null ? fm.value * sps : null,
              };
            });
          }
        }

        const pfcfMetric =
          toFiniteNumber(m.pfcfShareTTM) ?? toFiniteNumber(m.pfcfShareAnnual);
        const scalarFcfPerShare =
          toFiniteNumber(m.fcfPerShare) ??
          toFiniteNumber(m.cashFlowPerShareTTM) ??
          (pfcfMetric !== null && pfcfMetric > 0 ? price / pfcfMetric : null);

        const currentFcfPerShare =
          scalarFcfPerShare ?? fcfPerShareHistory[0]?.value ?? null;
        const currentPfcf =
          pfcfMetric !== null && pfcfMetric > 0
            ? pfcfMetric
            : currentFcfPerShare !== null && currentFcfPerShare > 0
              ? price / currentFcfPerShare
              : null;

        const fcfCagr = computeSeriesCagrs(
          fcfPerShareHistory.map((e) => e.value)
        );

        const dupontHistory = computeDuPontHistory({
          roeHistory: roeEntries,
          netMarginHistory,
          assetTurnoverHistory,
          debtEquityHistory: deEntries,
        });

        const cashConversion =
          currentFcfPerShare !== null &&
          latestEpsCorrected !== null &&
          latestEpsCorrected > 0
            ? currentFcfPerShare / latestEpsCorrected
            : null;

        const financialSector = isFinancialIndustry(profileData.finnhubIndustry);
        const cyclicalEarnings = detectCyclicalEarnings(epsEntries);
        const normalizedEps = computeNormalizedEps(epsEntries);

        const qualitySignals = computeQualitySignals({
          quote: builtQuote,
          epsHistory: epsEntries,
          roeHistory: roeEntries,
          debtEquityHistory: deEntries,
          roicHistory,
          operatingMarginHistory,
          currentRatioHistory,
          currentFcfPerShare,
          isFinancialSector: financialSector,
        });

        setQuality({
          roicHistory,
          currentRoic,
          operatingMarginHistory,
          netMarginHistory,
          grossMarginHistory,
          assetTurnoverHistory,
          currentRatioHistory,
          fcfPerShareHistory,
          salesPerShareHistory,
          ebitPerShareHistory,
          currentFcfPerShare,
          currentPfcf,
          fcfCagr,
          dupontHistory,
          cashConversion,
          qualitySignals,
          bvpsEstimatedFromCurrentShares,
          currencyMismatch,
          isFinancialSector: financialSector,
          isCyclicalEarnings: cyclicalEarnings,
          normalizedEps,
        });

        setStatus("loaded");
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        const message =
          err instanceof Error ? err.message : "An unexpected error occurred";
        setError(message);
        setStatus("error");
      }
    },
    []
  );

  const setExpectedCagr = useCallback((cagr: number) => {
    if (!Number.isFinite(cagr)) return;
    setExpectedCagrState(cagr);
  }, []);

  const setExpectedPe = useCallback((pe: number) => {
    if (!Number.isFinite(pe)) return;
    setExpectedPeState(pe);
  }, []);

  const setExpectedBvpsCagr = useCallback((cagr: number) => {
    if (!Number.isFinite(cagr)) return;
    setExpectedBvpsCagrState(cagr);
  }, []);

  const setExpectedRoe = useCallback((roe: number) => {
    if (!Number.isFinite(roe)) return;
    setExpectedRoeState(roe);
  }, []);

  const setExpectedPeBv = useCallback((pe: number) => {
    if (!Number.isFinite(pe)) return;
    setExpectedPeBvState(pe);
  }, []);

  const setExpectedFcfCagr = useCallback((cagr: number) => {
    if (!Number.isFinite(cagr)) return;
    setExpectedFcfCagrState(cagr);
  }, []);

  const setExpectedPfcf = useCallback((pfcf: number) => {
    if (!Number.isFinite(pfcf)) return;
    setExpectedPfcfState(pfcf);
  }, []);

  const setSbcHaircut = useCallback((haircut: number) => {
    if (!Number.isFinite(haircut)) return;
    setSbcHaircutState(Math.max(0, Math.min(0.5, haircut)));
  }, []);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    setStatus("idle");
    setError(null);
    setTicker("");
    setQuote(null);
    setEpsHistory([]);
    setPeHistory([]);
    setEpsCagr({ threeYear: null, fiveYear: null, sevenYear: null });
    setExpectedCagrState(null);
    setExpectedPeState(null);
    // Book Value tab
    setBvpsHistory([]);
    setBvpsCagr({ threeYear: null, fiveYear: null, sevenYear: null });
    setRoeHistory([]);
    setDebtEquityHistory([]);
    setCurrentBvps(null);
    setExpectedBvpsCagrState(null);
    setExpectedRoeState(null);
    setExpectedPeBvState(null);
    // New tabs
    setQuality(null);
    setSettings(DEFAULT_SETTINGS);
    setBuffettologyHorizon(5);
    setBuffettologyIncludeDividends(false);
    setExpectedFcfCagrState(null);
    setExpectedPfcfState(null);
    setSbcHaircutState(0);
  }, []);

  return {
    status,
    error,
    ticker,
    quote,
    epsHistory,
    peHistory,
    epsCagr,
    currentEps,
    currentPe,
    buffettologyHorizon,
    setBuffettologyHorizon,
    buffettologyIncludeDividends,
    setBuffettologyIncludeDividends,
    epsPredictability,
    earningsCumulativeDividends,
    bvCumulativeDividends,
    buffettologyDividendPerShare,
    expectedCagr,
    expectedPe,
    futureEps,
    futurePrice,
    npvResults,
    // Book Value tab
    bvpsHistory,
    bvpsCagr,
    roeHistory,
    debtEquityHistory,
    currentBvps,
    currentRoe,
    expectedBvpsCagr,
    expectedRoe,
    expectedPeBv,
    futureBvps,
    futureEpsFromBv,
    futurePriceFromBv,
    npvResultsBv,
    // New additive tabs
    settings,
    updateSettings,
    quality,
    diagnostics,
    effectiveAdvancedBaseEps,
    expectedFcfCagr,
    expectedPfcf,
    sbcHaircut,
    adjustedBaseFcf,
    futureFcf,
    futurePriceFromFcf,
    npvResultsFcf,
    fetchStock,
    setExpectedCagr,
    setExpectedPe,
    setExpectedBvpsCagr,
    setExpectedRoe,
    setExpectedPeBv,
    setExpectedFcfCagr,
    setExpectedPfcf,
    setSbcHaircut,
    reset,
  };
}
