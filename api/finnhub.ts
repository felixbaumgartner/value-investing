/**
 * Optional Vercel Serverless Proxy for Finnhub API.
 *
 * Keeps FINNHUB_API_KEY out of the client bundle and adds Vercel edge caching
 * to protect your 60 calls/min free-tier quota.
 *
 * To enable on Vercel:
 *   1. Set `FINNHUB_API_KEY` (server-side env var) in Vercel Project Settings
 *   2. Set `VITE_API_PROXY_URL=/api/finnhub` in Vercel Environment Variables
 *
 * Local `npm run dev` continues to work directly with `VITE_FINNHUB_API_KEY`
 * in `.env` with zero backend setup required.
 */

const ALLOWED_ENDPOINTS = new Set([
  "/quote",
  "/stock/profile2",
  "/stock/metric",
  "/search",
  "/stock/peers",
]);

interface ServerlessRequest {
  method?: string;
  query: Record<string, string | string[] | undefined>;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
) {
  if (req.method && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server FINNHUB_API_KEY not configured" });
  }

  const rawEndpoint = Array.isArray(req.query.endpoint)
    ? req.query.endpoint[0]
    : req.query.endpoint;

  if (!rawEndpoint || !ALLOWED_ENDPOINTS.has(rawEndpoint)) {
    return res.status(400).json({ error: "Unsupported Finnhub endpoint" });
  }

  const upstream = new URL(`https://finnhub.io/api/v1${rawEndpoint}`);
  upstream.searchParams.set("token", apiKey);

  for (const [key, val] of Object.entries(req.query)) {
    if (key === "endpoint" || val === undefined) continue;
    upstream.searchParams.set(key, Array.isArray(val) ? val[0] : val);
  }

  try {
    const upstreamRes = await fetch(upstream.toString());
    const data = await upstreamRes.json();

    // Edge cache: 60s for quotes, 1 hour for fundamentals/profile/peers
    const cacheHeader =
      rawEndpoint === "/quote"
        ? "s-maxage=60, stale-while-revalidate=300"
        : "s-maxage=3600, stale-while-revalidate=86400";

    if (upstreamRes.ok) {
      res.setHeader("Cache-Control", cacheHeader);
    }

    return res.status(upstreamRes.status).json(data);
  } catch {
    return res.status(502).json({ error: "Upstream Finnhub request failed" });
  }
}
