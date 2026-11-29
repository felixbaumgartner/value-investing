const FINNHUB_BASE_URL = "https://finnhub.io/api/v1";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function getProxyBaseUrl(): string | null {
  const proxy = import.meta.env.VITE_API_PROXY_URL;
  return typeof proxy === "string" && proxy.trim().length > 0
    ? proxy.trim().replace(/\/+$/, "")
    : null;
}

function getApiKey(): string {
  const key = import.meta.env.VITE_FINNHUB_API_KEY;
  if (!key) {
    throw new ApiError(
      "Finnhub API key not configured. Create a .env file with VITE_FINNHUB_API_KEY=your_key (or set VITE_API_PROXY_URL).",
      0,
      ""
    );
  }
  return key;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public endpoint: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface FetchOptions {
  /** Cache TTL in milliseconds (0 disables caching). Defaults to 5 minutes. */
  cacheTtlMs?: number;
  /** Skip reading cached response and force fresh fetch. */
  bypassCache?: boolean;
  /** Number of retries on HTTP 429 rate-limit responses. Defaults to 1. */
  retries?: number;
}

function buildCacheKey(endpoint: string, params?: Record<string, string>): string {
  const sorted = params
    ? Object.entries(params)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join("&")
    : "";
  return `${endpoint}?${sorted}`;
}

export function clearFinnhubCache(): void {
  responseCache.clear();
}

export async function finnhubFetch<T>(
  endpoint: string,
  params?: Record<string, string>,
  options?: FetchOptions
): Promise<T> {
  const cacheTtlMs = options?.cacheTtlMs ?? 5 * 60 * 1000;
  const bypassCache = options?.bypassCache ?? false;
  const maxRetries = options?.retries ?? 1;
  const cacheKey = buildCacheKey(endpoint, params);

  if (!bypassCache && cacheTtlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  }

  if (!bypassCache) {
    const existing = inFlightRequests.get(cacheKey);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const execute = async (): Promise<T> => {
    const proxyBase = getProxyBaseUrl();
    let requestUrl: string;

    if (proxyBase) {
      const url = new URL(proxyBase, window.location.origin);
      url.searchParams.set("endpoint", endpoint);
      if (params) {
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      }
      requestUrl = url.toString();
    } else {
      const url = new URL(`${FINNHUB_BASE_URL}${endpoint}`);
      url.searchParams.set("token", getApiKey());
      if (params) {
        Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      }
      requestUrl = url.toString();
    }

    let attempt = 0;
    while (true) {
      const response = await fetch(requestUrl);

      if (response.status === 429 && attempt < maxRetries) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
        continue;
      }

      if (!response.ok) {
        if (response.status === 429) {
          throw new ApiError(
            "API rate limit reached. Free tier allows 60 calls/minute. Wait a few seconds and retry.",
            429,
            endpoint
          );
        }
        if (response.status === 403) {
          throw new ApiError(
            "This endpoint requires a premium Finnhub subscription.",
            403,
            endpoint
          );
        }
        throw new ApiError(
          `API request failed: ${response.statusText}`,
          response.status,
          endpoint
        );
      }

      const data = await response.json();

      if (
        data &&
        typeof data === "object" &&
        "error" in data &&
        typeof data.error === "string"
      ) {
        throw new ApiError(data.error, 400, endpoint);
      }

      if (cacheTtlMs > 0) {
        responseCache.set(cacheKey, {
          data,
          expiresAt: Date.now() + cacheTtlMs,
        });
      }

      return data as T;
    }
  };

  const promise = execute().finally(() => {
    inFlightRequests.delete(cacheKey);
  });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}
