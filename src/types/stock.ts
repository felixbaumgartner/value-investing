// --- Finnhub API types ---

/** Finnhub /quote response */
export interface FinnhubQuote {
  c: number;   // current price
  d: number;   // change
  dp: number;  // percent change
  h: number;   // high
  l: number;   // low
  o: number;   // open
  pc: number;  // previous close
  t: number;   // timestamp
}

/** Finnhub /stock/profile2 response */
export interface FinnhubProfile {
  country: string;
  currency: string;
  exchange: string;
  finnhubIndustry: string;
  ipo: string;
  logo: string;
  marketCapitalization: number; // in millions
  name: string;
  ticker: string;
  shareOutstanding: number;
  weburl: string;
}

/** A single line-item inside a Finnhub SEC filing report section */
export interface FinnhubReportItem {
  concept: string;
  label: string;
  value: number;
  unit: string;
}

/** A single annual 10-K filing from Finnhub */
export interface FinnhubFiling {
  accessNumber: string;
  symbol: string;
  cik: string;
  year: number;
  quarter: number;
  form: string;
  startDate: string;
  endDate: string;
  filedDate: string;
  report: {
    bs: FinnhubReportItem[];
    ic: FinnhubReportItem[];
    cf: FinnhubReportItem[];
  };
}

/** Finnhub /stock/financials-reported response */
export interface FinnhubFinancialsReported {
  cik: string;
  data: FinnhubFiling[];
  symbol: string;
}

/** Finnhub /stock/metric response */
export interface FinnhubMetrics {
  metric: Record<string, number>;
  metricType: string;
  series: {
    annual: Record<string, Array<{ period: string; v: number }>>;
    quarterly: Record<string, Array<{ period: string; v: number }>>;
  };
}

// --- Finnhub search types ---

/** Finnhub /search result item */
export interface FinnhubSearchResult {
  description: string;
  displaySymbol: string;
  symbol: string;
  type: string;
}

/** Finnhub /search response */
export interface FinnhubSearchResponse {
  count: number;
  result: FinnhubSearchResult[];
}

// --- Bing / MSN types ---

/** Bing autosuggest stock result */
export interface BingStockSuggestion {
  RT00S: string;    // ticker
  OS01W: string;    // full company name
  AC040: string;    // exchange
  SecId: string;    // MSN instrument ID
}

/** MSN Quotes API response item */
export interface MsnQuote {
  price: number;
  peRatio: number | null;
  marketCap: number | null;
  displayName: string;
  symbol: string;
  exchangeName: string;
}

// --- App-level types ---

/** A stock suggestion for the search dropdown */
export interface StockSuggestion {
  ticker: string;
  name: string;
  type: string;
}

export interface QuoteData {
  symbol: string;
  name: string;
  price: number;
  eps: number | null;
  pe: number | null;
  marketCap: number | null;
  exchange: string;
  currency?: string;
  industry?: string;
  dividendYield?: number | null;       // as decimal, e.g. 0.025 = 2.5%
  dividendPerShare?: number | null;    // annual dividend per share
  payoutRatio?: number | null;         // as decimal, e.g. 0.35 = 35%
  beta?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
}

export interface EpsHistoryEntry {
  year: string;
  eps: number | null;
  epsDiluted: number | null;
}

export interface PeHistoryEntry {
  year: string;
  peRatio: number;
}

export interface EpsCagr {
  threeYear: number | null;
  fiveYear: number | null;
  sevenYear: number | null;
}

export interface NpvResult {
  discountRate: number;
  discountRateLabel: string;
  npv: number;
  dividendPv?: number;
}

export interface BvpsHistoryEntry {
  year: string;
  bvps: number | null;
}

export interface RoeHistoryEntry {
  year: string;
  roe: number | null; // as decimal, e.g. 0.15 = 15%
}

export interface DebtEquityHistoryEntry {
  year: string;
  debtToEquity: number | null;
}

export interface AnnualMetricEntry {
  year: string;
  value: number | null;
}

export interface DuPontEntry {
  year: string;
  roe: number | null;
  netMargin: number | null;
  assetTurnover: number | null;
  equityMultiplier: number | null;
}

export interface QualitySignal {
  id: string;
  label: string;
  passed: boolean | null; // null = insufficient data
  detail: string;
}

export interface StockDiagnostic {
  id: string;
  severity: "info" | "warning" | "danger";
  category: "currency" | "industry" | "accounting" | "valuation" | "quality";
  title: string;
  message: string;
}

export interface QualityMetrics {
  roicHistory: AnnualMetricEntry[];
  currentRoic: number | null;
  operatingMarginHistory: AnnualMetricEntry[];
  netMarginHistory: AnnualMetricEntry[];
  grossMarginHistory: AnnualMetricEntry[];
  assetTurnoverHistory: AnnualMetricEntry[];
  currentRatioHistory: AnnualMetricEntry[];
  fcfPerShareHistory: AnnualMetricEntry[];
  salesPerShareHistory: AnnualMetricEntry[];
  ebitPerShareHistory: AnnualMetricEntry[];
  currentFcfPerShare: number | null;
  currentPfcf: number | null;
  fcfCagr: EpsCagr;
  dupontHistory: DuPontEntry[];
  cashConversion: number | null; // FCF / EPS
  qualitySignals: QualitySignal[];
  bvpsEstimatedFromCurrentShares: boolean;
  currencyMismatch: boolean;
  isFinancialSector: boolean;
  isCyclicalEarnings: boolean;
  normalizedEps: number | null;
}

export interface PeerMetricSummary {
  ticker: string;
  name: string;
  price: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null; // decimal
  roic: number | null; // decimal
  operatingMargin: number | null; // decimal
  marketCap: number | null;
  isTarget?: boolean;
}

export interface ValuationSettings {
  horizonYears: number;
  hurdleRate: number;
  marginOfSafety: number;
  includeDividends: boolean;
  useNormalizedEps: boolean;
}

export interface ReverseValuationResult {
  impliedCagr: number | null;
  impliedExitPe: number | null;
  historicalCagr: number | null;
  cagrGap: number | null; // implied - historical
  requiredFuturePrice: number;
}

export interface BreakEvenCell {
  cagr: number;
  pe: number;
  futurePrice: number;
  impliedReturn: number;
  npvAtHurdle: number;
  beatsHurdle: boolean;
  beatsMos: boolean;
}

export interface ScenarioCase {
  id: "bear" | "base" | "bull";
  label: string;
  probability: number; // 0..1
  cagr: number;        // decimal
  exitPe: number;
}

export interface ScenarioOutcome {
  id: "bear" | "base" | "bull";
  label: string;
  probability: number;
  futureEps: number;
  futurePrice: number;
  fairValue: number;
  impliedReturn: number;
  upsidePct: number;
}

export interface ScenarioAnalysisResult {
  outcomes: ScenarioOutcome[];
  expectedFairValue: number;
  expectedReturn: number;
  buyBelowPrice: number;
  bullUpsidePct: number;
  bearDownsidePct: number;
  asymmetryRatio: number | null;
}

export interface MonteCarloBin {
  min: number;
  max: number;
  count: number;
  pct: number;
}

export interface MonteCarloResult {
  runs: number;
  p10: number;
  p25: number;
  median: number;
  mean: number;
  p75: number;
  p90: number;
  probBeatHurdle: number;
  probBeatMos: number;
  probLoss: number;
  histogram: MonteCarloBin[];
  sensitivity: {
    cagrVarianceShare: number; // 0..1
    peVarianceShare: number;   // 0..1
  };
}

export interface EpvBreakdown {
  normalizedEps: number;
  discountRate: number;
  epvPerShare: number;
  currentPrice: number;
  growthPremiumPerShare: number;
  growthPremiumPct: number; // % of current price attributable to future growth
  epvCoveragePct: number;   // % of current price backed by zero-growth earnings power
}

export type AppStatus = "idle" | "loading" | "loaded" | "error";

// --- Watchlist types ---

export interface WatchlistAssumptions {
  expectedCagr: number | null;
  expectedPe: number | null;
  expectedBvpsCagr: number | null;
  expectedRoe: number | null;
  expectedPeBv: number | null;
  expectedFcfCagr?: number | null;
  expectedPfcf?: number | null;
  sbcHaircut?: number | null;
  horizonYears?: number;
  hurdleRate?: number;
  marginOfSafety?: number;
  includeDividends?: boolean;
}

export interface WatchlistResults {
  futurePrice: number | null;
  npvAt10Earnings: number | null;
  futurePriceFromBv: number | null;
  npvAt10BookValue: number | null;
  npvAtHurdleFcf?: number | null;
  buyBelowPrice?: number | null;
  impliedReturn?: number | null;
}

export interface WatchlistThesis {
  thesis: string;
  preMortem: string;
  killCriteria: string;
}

export interface WatchlistSnapshot {
  savedAt: string;
  priceAtSave: number;
  epsAtSave?: number | null;
  roeAtSave?: number | null;
  assumptions: WatchlistAssumptions;
  results: WatchlistResults;
}

export interface WatchlistItem {
  ticker: string;
  name: string;
  priceAtSave: number;
  epsAtSave?: number | null;
  roeAtSave?: number | null;
  assumptions: WatchlistAssumptions;
  results: WatchlistResults;
  savedAt: string;
  updatedAt?: string;
  thesis?: WatchlistThesis;
  history?: WatchlistSnapshot[];
  livePrice?: number | null;
  livePriceUpdatedAt?: string;
}
