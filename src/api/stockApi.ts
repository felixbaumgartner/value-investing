import { ApiError, finnhubFetch } from "./client";
import type {
  FinnhubQuote,
  FinnhubProfile,
  FinnhubMetrics,
  FinnhubSearchResponse,
  StockSuggestion,
  BingStockSuggestion,
  MsnQuote,
  PeerMetricSummary,
} from "@/types/stock";

// ── Finnhub endpoints ──────────────────────────────────────────────

export async function fetchQuote(
  ticker: string,
  bypassCache = false
): Promise<FinnhubQuote> {
  const data = await finnhubFetch<FinnhubQuote>(
    "/quote",
    { symbol: ticker.toUpperCase() },
    { cacheTtlMs: 2 * 60 * 1000, bypassCache }
  );
  if (!data || data.c === 0) {
    throw new ApiError("No quote data found for this ticker symbol", 404, "/quote");
  }
  return data;
}

export async function fetchProfile(ticker: string): Promise<FinnhubProfile> {
  const data = await finnhubFetch<FinnhubProfile>(
    "/stock/profile2",
    { symbol: ticker.toUpperCase() },
    { cacheTtlMs: 30 * 60 * 1000 }
  );
  if (!data || !data.ticker) {
    throw new ApiError("No profile data found for this ticker symbol", 404, "/stock/profile2");
  }
  return data;
}

export async function fetchBasicFinancials(
  ticker: string
): Promise<FinnhubMetrics> {
  return finnhubFetch<FinnhubMetrics>(
    "/stock/metric",
    { symbol: ticker.toUpperCase(), metric: "all" },
    { cacheTtlMs: 30 * 60 * 1000 }
  );
}

export async function searchStocks(query: string): Promise<StockSuggestion[]> {
  const data = await finnhubFetch<FinnhubSearchResponse>(
    "/search",
    { q: query },
    { cacheTtlMs: 10 * 60 * 1000 }
  );
  if (!data?.result) return [];
  return data.result
    .filter((r) => r.type === "Common Stock" && !r.symbol.includes("."))
    .slice(0, 6)
    .map((r) => ({
      ticker: r.displaySymbol,
      name: r.description,
      type: r.type,
    }));
}

/** Fetch same-industry peer tickers from Finnhub (free tier) */
export async function fetchStockPeers(ticker: string): Promise<string[]> {
  const upper = ticker.toUpperCase();
  const data = await finnhubFetch<string[]>(
    "/stock/peers",
    { symbol: upper },
    { cacheTtlMs: 60 * 60 * 1000 }
  );
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>([upper]);
  const peers: string[] = [];
  for (const sym of data) {
    const clean = sym?.trim().toUpperCase();
    if (!clean || clean.includes(".") || seen.has(clean)) continue;
    seen.add(clean);
    peers.push(clean);
    if (peers.length >= 5) break;
  }
  return peers;
}

function finiteOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function normalizePercentMetric(v: number | null): number | null {
  if (v === null) return null;
  // Finnhub metric scalars (like roeTTM, operatingMarginTTM) are in percentage points (e.g. 24.5 = 24.5%)
  return Math.abs(v) > 2 ? v / 100 : v;
}

/**
 * Fetch compact valuation & quality snapshots for up to 5 peers.
 * Best-effort per peer so one missing ticker never breaks the table.
 */
export async function fetchPeerSummaries(
  tickers: string[]
): Promise<PeerMetricSummary[]> {
  const results = await Promise.all(
    tickers.slice(0, 5).map(async (symbol): Promise<PeerMetricSummary | null> => {
      try {
        const [quoteRes, profileRes, metricsRes] = await Promise.all([
          fetchQuote(symbol).catch(() => null),
          fetchProfile(symbol).catch(() => null),
          fetchBasicFinancials(symbol).catch(() => null),
        ]);

        const m = metricsRes?.metric ?? {};
        const annual = metricsRes?.series?.annual ?? {};

        const pe =
          finiteOrNull(m.peTTM) ??
          finiteOrNull(m.peAnnual) ??
          finiteOrNull(annual.pe?.[0]?.v);
        const pb =
          finiteOrNull(m.pbAnnual) ??
          finiteOrNull(m.pbQuarterly) ??
          finiteOrNull(annual.pb?.[0]?.v);

        const rawRoe =
          finiteOrNull(annual.roe?.[0]?.v) ??
          normalizePercentMetric(finiteOrNull(m.roeTTM) ?? finiteOrNull(m.roeRfy));
        const rawRoic =
          finiteOrNull(annual.roic?.[0]?.v) ??
          normalizePercentMetric(finiteOrNull(m.roic) ?? finiteOrNull(m.roiTTM));
        const rawOpMargin =
          finiteOrNull(annual.operatingMargin?.[0]?.v) ??
          normalizePercentMetric(
            finiteOrNull(m.operatingMarginTTM) ?? finiteOrNull(m.operatingMarginAnnual)
          );

        return {
          ticker: symbol,
          name: profileRes?.name || symbol,
          price: quoteRes?.c ?? null,
          pe: pe !== null && pe > 0 ? pe : null,
          pb: pb !== null && pb > 0 ? pb : null,
          roe: rawRoe,
          roic: rawRoic,
          operatingMargin: rawOpMargin,
          marketCap: profileRes?.marketCapitalization
            ? profileRes.marketCapitalization * 1_000_000
            : null,
        };
      } catch {
        return null;
      }
    })
  );

  return results.filter((r): r is PeerMetricSummary => r !== null);
}

// ── MSN / Bing endpoints (for correct current P/E) ────────────────

const BING_SUGGEST_URL =
  "https://services.bingapis.com/contentservices-finance.csautosuggest/api/v1/Query";
const MSN_QUOTES_URL = "https://assets.msn.com/service/Finance/Quotes";
const MSN_API_KEY = "0QfOX3Vn51YCzitbLaRkTTBadtWpgTN8NZLW0C1SEM";

/** Resolve a ticker to an MSN SecId via Bing autosuggest */
async function resolveSecId(ticker: string): Promise<string | null> {
  try {
    const url = new URL(BING_SUGGEST_URL);
    url.searchParams.set("query", ticker.toUpperCase());
    url.searchParams.set("market", "en-us");
    url.searchParams.set("count", "1");

    const res = await fetch(url.toString());
    if (!res.ok) return null;

    const json = await res.json();
    const stocks: BingStockSuggestion[] = json?.data?.stocks ?? [];
    if (stocks.length === 0) return null;

    const match = stocks.find(
      (s) => s.RT00S.toUpperCase() === ticker.toUpperCase()
    );
    return match?.SecId ?? stocks[0].SecId ?? null;
  } catch {
    return null;
  }
}

/** Fetch the current P/E from MSN Quotes API using a SecId */
export async function fetchMsnPeRatio(ticker: string): Promise<number | null> {
  try {
    const secId = await resolveSecId(ticker);
    if (!secId) return null;

    const url = new URL(MSN_QUOTES_URL);
    url.searchParams.set("apikey", MSN_API_KEY);
    url.searchParams.set("activityId", "s1");
    url.searchParams.set("ocid", "finance-utils-peregrine");
    url.searchParams.set("cm", "en-us");
    url.searchParams.set("it", "web");
    url.searchParams.set("ids", secId);
    url.searchParams.set("wrapodata", "false");

    const res = await fetch(url.toString());
    if (!res.ok) return null;

    const json: MsnQuote[] = await res.json();
    if (!Array.isArray(json) || json.length === 0) return null;

    const pe = json[0].peRatio;
    return typeof pe === "number" && Number.isFinite(pe) && pe > 0 ? pe : null;
  } catch {
    return null;
  }
}
