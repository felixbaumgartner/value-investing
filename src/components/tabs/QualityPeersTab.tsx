import { useState, useEffect, useMemo } from "react";
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  MinusCircle,
  AlertTriangle,
  Info,
  Users,
  Loader2,
  Layers,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fetchPeerSummaries, fetchStockPeers } from "@/api/stockApi";
import {
  checkBookValueConsistency,
  computeCrossMethodReconciliation,
} from "@/utils/advancedValuation";
import {
  formatCurrency,
  formatMarketCap,
  formatMultiple,
  formatPeRatio,
  formatPercent,
} from "@/utils/formatters";
import { cn } from "@/lib/utils";
import type {
  PeerMetricSummary,
  QualityMetrics,
  QuoteData,
  StockDiagnostic,
} from "@/types/stock";

interface QualityPeersTabProps {
  quote: QuoteData;
  currentBvps: number | null;
  currentRoe: number | null;
  quality: QualityMetrics | null;
  diagnostics: StockDiagnostic[];
  // Read-only inputs from Tabs 1 & 2 for live Munger Assumption Audit
  expectedBvpsCagr: number | null;
  expectedRoe: number | null;
  expectedPe: number | null;
  expectedPeBv: number | null;
  futureEps: number | null;
  futureEpsFromBv: number | null;
  futureBvps: number | null;
  onSelectPeer: (ticker: string) => void;
}

export function QualityPeersTab({
  quote,
  currentBvps,
  currentRoe,
  quality,
  diagnostics,
  expectedBvpsCagr,
  expectedRoe,
  expectedPe,
  expectedPeBv,
  futureEps,
  futureEpsFromBv,
  futureBvps,
  onSelectPeer,
}: QualityPeersTabProps) {
  const [peers, setPeers] = useState<PeerMetricSummary[]>([]);
  const [peersStatus, setPeersStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [peersError, setPeersError] = useState<string | null>(null);

  useEffect(() => {
    setPeers([]);
    setPeersStatus("idle");
    setPeersError(null);
  }, [quote.symbol]);

  const handleLoadPeers = async () => {
    setPeersStatus("loading");
    setPeersError(null);
    try {
      const peerTickers = await fetchStockPeers(quote.symbol);
      if (peerTickers.length === 0) {
        setPeers([]);
        setPeersStatus("loaded");
        return;
      }
      const fetched = await fetchPeerSummaries(peerTickers);
      setPeers(fetched);
      setPeersStatus("loaded");
    } catch (err) {
      setPeersError(
        err instanceof Error ? err.message : "Failed to load peer companies."
      );
      setPeersStatus("error");
    }
  };

  // Munger Assumption Audit on whatever the user set in Tabs 1 & 2
  const bvConsistency = useMemo(
    () =>
      checkBookValueConsistency({
        expectedBvpsCagr,
        expectedRoe,
        payoutRatio: quote.payoutRatio,
      }),
    [expectedBvpsCagr, expectedRoe, quote.payoutRatio]
  );

  const crossReconciliation = useMemo(
    () =>
      computeCrossMethodReconciliation({
        futureEpsEarnings: futureEps,
        futureEpsBookValue: futureEpsFromBv,
        futureBvps,
        expectedRoe,
        expectedPeEarnings: expectedPe,
        expectedPeBv,
      }),
    [futureEps, futureEpsFromBv, futureBvps, expectedRoe, expectedPe, expectedPeBv]
  );

  // Quality score tally
  const qualitySummary = useMemo(() => {
    const signals = quality?.qualitySignals ?? [];
    const evaluable = signals.filter((s) => s.passed !== null);
    const passed = evaluable.filter((s) => s.passed === true).length;
    return { passed, total: evaluable.length, signals };
  }, [quality]);

  // DuPont driver insight
  const dupontInsight = useMemo(() => {
    const latest = quality?.dupontHistory[0];
    if (!latest) return null;
    if (latest.equityMultiplier !== null && latest.equityMultiplier > 4 && !quality?.isFinancialSector) {
      return `High leverage alert: Equity Multiplier of ${latest.equityMultiplier.toFixed(2)}x is heavily amplifying ROE. Verify debt serviceability.`;
    }
    if (latest.netMargin !== null && latest.netMargin >= 0.2) {
      return `High pricing power: Net Margin of ${formatPercent(latest.netMargin)} is a primary driver of capital returns — classic moat characteristic.`;
    }
    if (latest.assetTurnover !== null && latest.assetTurnover >= 1.5) {
      return `Capital-efficient operations: High Asset Turnover (${latest.assetTurnover.toFixed(2)}x) drives returns without excessive leverage.`;
    }
    return null;
  }, [quality]);

  // Combined target + peers list for scatter & table
  const allPeerRows = useMemo((): PeerMetricSummary[] => {
    const currentPb =
      currentBvps !== null && currentBvps > 0 ? quote.price / currentBvps : null;
    const targetRow: PeerMetricSummary = {
      ticker: quote.symbol,
      name: quote.name,
      price: quote.price,
      pe: quote.pe,
      pb: currentPb,
      roe: currentRoe,
      roic: quality?.currentRoic ?? null,
      operatingMargin: quality?.operatingMarginHistory[0]?.value ?? null,
      marketCap: quote.marketCap,
      isTarget: true,
    };
    return [targetRow, ...peers];
  }, [quote, currentBvps, currentRoe, quality, peers]);

  // Scatter plot points (P/E vs Quality ROE/ROIC)
  const scatterPoints = useMemo(() => {
    return allPeerRows
      .map((row) => {
        const qualityMetric = row.roic ?? row.roe;
        if (
          row.pe === null ||
          row.pe <= 0 ||
          row.pe > 100 ||
          qualityMetric === null ||
          !Number.isFinite(qualityMetric)
        ) {
          return null;
        }
        return {
          ticker: row.ticker,
          pe: row.pe,
          qualityPct: qualityMetric * 100,
          isTarget: Boolean(row.isTarget),
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [allPeerRows]);

  return (
    <div className="space-y-6">
      {/* ── Card 1: Munger Assumption Auditor & Stock Diagnostics ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">
              Assumption Auditor &amp; Value-Trap Diagnostics
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {bvConsistency.isExceedingSustainable && bvConsistency.message && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 flex gap-2.5 text-xs text-red-900">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Book Value Tab Consistency Warning</p>
                <p className="mt-0.5">{bvConsistency.message}</p>
              </div>
            </div>
          )}

          {crossReconciliation.explanation && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 flex gap-2.5 text-xs text-blue-950">
              <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Why Your Earnings &amp; Book Value Tabs Differ
                </p>
                <p className="mt-0.5">{crossReconciliation.explanation}</p>
              </div>
            </div>
          )}

          {diagnostics.length === 0 &&
          !bvConsistency.isExceedingSustainable &&
          !crossReconciliation.explanation ? (
            <div className="rounded-lg border border-green-200 bg-green-50/70 p-3 flex items-center gap-2 text-xs text-green-900">
              <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
              <span>
                No structural accounting red flags or assumption contradictions
                detected for {quote.symbol}.
              </span>
            </div>
          ) : (
            diagnostics.map((d) => (
              <div
                key={d.id}
                className={cn(
                  "rounded-lg border p-3 flex gap-2.5 text-xs",
                  d.severity === "danger"
                    ? "bg-red-50 border-red-200 text-red-900"
                    : d.severity === "warning"
                      ? "bg-amber-50 border-amber-200 text-amber-900"
                      : "bg-muted/40 border-border text-foreground"
                )}
              >
                {d.severity === "info" ? (
                  <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={cn(
                      "h-4 w-4 shrink-0 mt-0.5",
                      d.severity === "danger" ? "text-red-600" : "text-amber-600"
                    )}
                  />
                )}
                <div>
                  <p className="font-semibold">{d.title}</p>
                  <p className="mt-0.5 opacity-90">{d.message}</p>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* ── Card 2: Forensic Quality Scorecard & DuPont ROE Decomposition ── */}
      {quality && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Quality Checklist */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Quality X-Ray Checklist</CardTitle>
                {qualitySummary.total > 0 && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs",
                      qualitySummary.passed / qualitySummary.total >= 0.75
                        ? "bg-green-100 text-green-800 border-green-200"
                        : qualitySummary.passed / qualitySummary.total >= 0.5
                          ? "bg-yellow-100 text-yellow-800 border-yellow-200"
                          : "bg-red-100 text-red-800 border-red-200"
                    )}
                  >
                    {qualitySummary.passed} / {qualitySummary.total} Passed
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {qualitySummary.signals.map((sig) => (
                <div
                  key={sig.id}
                  className="flex items-start justify-between gap-2 text-xs py-1.5 border-b last:border-0"
                >
                  <div className="flex items-start gap-2">
                    {sig.passed === true && (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />
                    )}
                    {sig.passed === false && (
                      <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    )}
                    {sig.passed === null && (
                      <MinusCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-medium text-foreground">{sig.label}</p>
                      <p className="text-muted-foreground">{sig.detail}</p>
                    </div>
                  </div>
                </div>
              ))}

              {/* Key Margin & ROIC snapshot */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t text-center text-xs">
                <div className="rounded bg-muted/40 p-2">
                  <p className="text-muted-foreground">ROIC</p>
                  <p className="font-bold text-sm">
                    {quality.currentRoic !== null
                      ? formatPercent(quality.currentRoic)
                      : "N/A"}
                  </p>
                </div>
                <div className="rounded bg-muted/40 p-2">
                  <p className="text-muted-foreground">Op Margin</p>
                  <p className="font-bold text-sm">
                    {quality.operatingMarginHistory[0]?.value != null
                      ? formatPercent(quality.operatingMarginHistory[0].value)
                      : "N/A"}
                  </p>
                </div>
                <div className="rounded bg-muted/40 p-2">
                  <p className="text-muted-foreground">Gross Margin</p>
                  <p className="font-bold text-sm">
                    {quality.grossMarginHistory[0]?.value != null
                      ? formatPercent(quality.grossMarginHistory[0].value)
                      : "N/A"}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 3-Factor DuPont ROE Decomposition */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">
                  3-Factor DuPont ROE Decomposition
                </CardTitle>
              </div>
              <p className="text-xs text-muted-foreground">
                ROE = Net Margin × Asset Turnover × Equity Multiplier (Leverage)
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {quality.dupontHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Insufficient annual history to decompose ROE.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Year</TableHead>
                      <TableHead className="text-right">ROE</TableHead>
                      <TableHead className="text-right">Net Margin</TableHead>
                      <TableHead className="text-right">Turnover</TableHead>
                      <TableHead className="text-right">Leverage</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quality.dupontHistory.map((row) => (
                      <TableRow key={row.year}>
                        <TableCell className="font-medium">{row.year}</TableCell>
                        <TableCell className="text-right font-semibold">
                          {row.roe !== null ? formatPercent(row.roe) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.netMargin !== null
                            ? formatPercent(row.netMargin)
                            : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.assetTurnover !== null
                            ? `${row.assetTurnover.toFixed(2)}x`
                            : "N/A"}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right",
                            row.equityMultiplier !== null &&
                              row.equityMultiplier > 4 &&
                              !quality.isFinancialSector
                              ? "text-amber-600 font-semibold"
                              : ""
                          )}
                        >
                          {row.equityMultiplier !== null
                            ? `${row.equityMultiplier.toFixed(2)}x`
                            : "N/A"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}

              {dupontInsight && (
                <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  {dupontInsight}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Card 3: Peer Valuation & Quality Triangulation ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Peer Quality-vs-Valuation Comparison
              </CardTitle>
            </div>
            {peersStatus !== "loaded" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={peersStatus === "loading"}
                onClick={handleLoadPeers}
              >
                {peersStatus === "loading" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Fetching Peers...
                  </>
                ) : (
                  "Load Industry Peers"
                )}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Compare {quote.symbol} against direct industry peers to sanity-check
            your Exit P/E and ROE assumptions (loaded on demand to preserve API
            quota).
          </p>
        </CardHeader>

        <CardContent className="space-y-5">
          {peersError && (
            <p className="text-xs text-red-600">{peersError}</p>
          )}

          {peersStatus === "idle" && (
            <div className="text-center py-6 text-xs text-muted-foreground border rounded-lg border-dashed">
              Click <strong>Load Industry Peers</strong> to plot P/E vs. ROIC/ROE
              against up to 5 comparable companies.
            </div>
          )}

          {peersStatus === "loaded" && peers.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No direct US peer tickers were returned by Finnhub for {quote.symbol}.
            </p>
          )}

          {peersStatus === "loaded" && peers.length > 0 && (
            <>
              {/* SVG Scatter Plot: P/E (X) vs ROIC/ROE (Y) */}
              {scatterPoints.length >= 2 && (() => {
                const maxPe = Math.max(...scatterPoints.map((p) => p.pe), 20) * 1.15;
                const minPe = Math.max(0, Math.min(...scatterPoints.map((p) => p.pe)) * 0.8);
                const maxQ = Math.max(...scatterPoints.map((p) => p.qualityPct), 20) * 1.15;
                const minQ = Math.min(0, ...scatterPoints.map((p) => p.qualityPct));
                const W = 560;
                const H = 220;
                const padL = 44;
                const padR = 24;
                const padT = 18;
                const padB = 34;

                const xScale = (pe: number) =>
                  padL + ((pe - minPe) / Math.max(1, maxPe - minPe)) * (W - padL - padR);
                const yScale = (q: number) =>
                  H - padB - ((q - minQ) / Math.max(1, maxQ - minQ)) * (H - padT - padB);

                return (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      Quality (ROIC/ROE %) vs. Price (P/E) — top-left is the
                      high-quality, low-multiple sweet spot
                    </p>
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="w-full h-52 border rounded-lg bg-muted/20"
                    >
                      {/* Sweet spot top-left quadrant tint */}
                      <rect
                        x={padL}
                        y={padT}
                        width={(W - padL - padR) / 2}
                        height={(H - padT - padB) / 2}
                        fill="rgba(34, 197, 94, 0.08)"
                      />
                      <text
                        x={padL + 6}
                        y={padT + 12}
                        fontSize="9"
                        fill="#15803d"
                      >
                        Sweet Spot (High Return, Lower P/E)
                      </text>

                      {/* Axes */}
                      <line
                        x1={padL}
                        y1={H - padB}
                        x2={W - padR}
                        y2={H - padB}
                        stroke="#cbd5e1"
                      />
                      <line
                        x1={padL}
                        y1={padT}
                        x2={padL}
                        y2={H - padB}
                        stroke="#cbd5e1"
                      />

                      {/* Axis labels */}
                      <text
                        x={(padL + W - padR) / 2}
                        y={H - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#64748b"
                      >
                        P/E Ratio ({minPe.toFixed(0)}x → {maxPe.toFixed(0)}x)
                      </text>
                      <text
                        x={12}
                        y={(padT + H - padB) / 2}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#64748b"
                        transform={`rotate(-90 12 ${(padT + H - padB) / 2})`}
                      >
                        ROIC / ROE (%)
                      </text>

                      {/* Points */}
                      {scatterPoints.map((pt) => {
                        const cx = xScale(pt.pe);
                        const cy = yScale(pt.qualityPct);
                        return (
                          <g key={pt.ticker}>
                            <circle
                              cx={cx}
                              cy={cy}
                              r={pt.isTarget ? 7 : 5}
                              fill={pt.isTarget ? "#1d4ed8" : "#64748b"}
                              opacity={pt.isTarget ? 1 : 0.75}
                            />
                            <text
                              x={cx}
                              y={cy - 10}
                              textAnchor="middle"
                              fontSize={pt.isTarget ? "10" : "9"}
                              fontWeight={pt.isTarget ? "700" : "500"}
                              fill={pt.isTarget ? "#1d4ed8" : "#334155"}
                            >
                              {pt.ticker}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}

              {/* Peer Comparison Table */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Mkt Cap</TableHead>
                      <TableHead className="text-right">P/E</TableHead>
                      <TableHead className="text-right">P/B</TableHead>
                      <TableHead className="text-right">ROE</TableHead>
                      <TableHead className="text-right">ROIC</TableHead>
                      <TableHead className="text-right">Op Margin</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allPeerRows.map((row) => (
                      <TableRow
                        key={row.ticker}
                        className={cn(
                          row.isTarget
                            ? "bg-primary/5 font-semibold"
                            : "cursor-pointer hover:bg-muted/50"
                        )}
                        onClick={() => !row.isTarget && onSelectPeer(row.ticker)}
                      >
                        <TableCell>
                          <span className="font-semibold">{row.ticker}</span>
                          {row.isTarget && (
                            <Badge variant="secondary" className="ml-2 text-[10px]">
                              Current
                            </Badge>
                          )}
                          <div className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                            {row.name}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {row.price !== null ? formatCurrency(row.price) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatMarketCap(row.marketCap)}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.pe !== null ? formatPeRatio(row.pe) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.pb !== null ? formatMultiple(row.pb) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.roe !== null ? formatPercent(row.roe) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.roic !== null ? formatPercent(row.roic) : "N/A"}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.operatingMargin !== null
                            ? formatPercent(row.operatingMargin)
                            : "N/A"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
