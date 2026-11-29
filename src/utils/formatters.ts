/**
 * Format a number as currency (defaults to USD, supports reporting currencies).
 */
export function formatCurrency(value: number, currency = "USD"): string {
  if (!Number.isFinite(value)) return "N/A";
  const normalizedCurrency =
    currency && /^[A-Z]{3}$/.test(currency.toUpperCase())
      ? currency.toUpperCase()
      : "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalizedCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }
}

/**
 * Format a number as a percentage (e.g., 0.163 -> "16.3%").
 */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return "N/A";
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * Format a signed percentage with explicit + / - prefix.
 */
export function formatSignedPercent(value: number): string {
  if (!Number.isFinite(value)) return "N/A";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${(value * 100).toFixed(1)}%`;
}

/**
 * Format P/E or valuation multiple with "x" suffix (e.g., 30.2 -> "30.2x").
 */
export function formatPeRatio(value: number): string {
  if (!Number.isFinite(value)) return "N/A";
  return `${value.toFixed(1)}x`;
}

/**
 * Format a ratio/multiple with 2 decimal places (e.g., P/B 3.42x).
 */
export function formatMultiple(value: number): string {
  if (!Number.isFinite(value)) return "N/A";
  return `${value.toFixed(2)}x`;
}

/**
 * Format large numbers with abbreviations (e.g., $2.50T, $150.00B).
 */
export function formatMarketCap(value: number | null, currency = "USD"): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  const symbol = currency === "USD" ? "$" : `${currency} `;
  if (value >= 1e12) return `${symbol}${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `${symbol}${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${symbol}${(value / 1e6).toFixed(2)}M`;
  return formatCurrency(value, currency);
}
