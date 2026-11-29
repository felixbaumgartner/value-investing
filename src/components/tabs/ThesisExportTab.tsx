import { useState, useEffect, useMemo } from "react";
import {
  BookOpen,
  Link2,
  FileText,
  Check,
  History,
  Save,
  Download,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  computeReverseValuation,
  encodeValuationToSearchParams,
  generateMarkdownMemo,
} from "@/utils/advancedValuation";
import { computeImpliedAnnualReturn } from "@/utils/calculations";
import { formatCurrency, formatPeRatio, formatPercent } from "@/utils/formatters";
import { cn } from "@/lib/utils";
import type {
  EpsCagr,
  NpvResult,
  QuoteData,
  ValuationSettings,
  WatchlistAssumptions,
  WatchlistItem,
  WatchlistThesis,
} from "@/types/stock";

interface ThesisExportTabProps {
  quote: QuoteData;
  currentRoe: number | null;
  epsCagr: EpsCagr;
  watchlistItem: WatchlistItem | undefined;
  assumptions: WatchlistAssumptions;
  settings: ValuationSettings;
  futurePrice: number | null;
  npvResults: NpvResult[];
  npvResultsBv: NpvResult[];
  onSaveThesis: (thesis: WatchlistThesis) => void;
  onSaveSnapshot: (thesis: WatchlistThesis) => void;
}

const EMPTY_THESIS: WatchlistThesis = {
  thesis: "",
  preMortem: "",
  killCriteria: "",
};

export function ThesisExportTab({
  quote,
  currentRoe,
  epsCagr,
  watchlistItem,
  assumptions,
  settings,
  futurePrice,
  npvResults,
  npvResultsBv,
  onSaveThesis,
  onSaveSnapshot,
}: ThesisExportTabProps) {
  const [draft, setDraft] = useState<WatchlistThesis>(
    watchlistItem?.thesis ?? EMPTY_THESIS
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraft(watchlistItem?.thesis ?? EMPTY_THESIS);
  }, [quote.symbol, watchlistItem?.ticker]); // eslint-disable-line react-hooks/exhaustive-deps

  const earningsFairValue =
    npvResults.find((r) => r.discountRate === 0.1)?.npv ?? null;
  const bookValueFairValue =
    npvResultsBv.find((r) => r.discountRate === 0.1)?.npv ?? null;
  const earningsImpliedReturn =
    futurePrice !== null
      ? computeImpliedAnnualReturn(futurePrice, quote.price)
      : null;

  const reverseSummary = useMemo(
    () =>
      computeReverseValuation({
        currentPrice: quote.price,
        currentEps: quote.eps,
        exitPe: assumptions.expectedPe ?? quote.pe ?? 15,
        expectedCagr: assumptions.expectedCagr,
        historicalCagr:
          epsCagr.fiveYear ?? epsCagr.threeYear ?? epsCagr.sevenYear,
        hurdleRate: settings.hurdleRate,
        years: settings.horizonYears,
      }),
    [quote, assumptions.expectedPe, assumptions.expectedCagr, epsCagr, settings]
  );

  const shareUrl = useMemo(() => {
    const query = encodeValuationToSearchParams(quote.symbol, assumptions);
    if (typeof window === "undefined") return query;
    return `${window.location.origin}${window.location.pathname}${query}`;
  }, [quote.symbol, assumptions]);

  const markdownMemo = useMemo(
    () =>
      generateMarkdownMemo({
        quote,
        horizonYears: settings.horizonYears,
        hurdleRate: settings.hurdleRate,
        marginOfSafety: settings.marginOfSafety,
        earningsFairValue,
        earningsImpliedReturn,
        bookValueFairValue,
        expectedCagr: assumptions.expectedCagr,
        expectedPe: assumptions.expectedPe,
        expectedBvpsCagr: assumptions.expectedBvpsCagr,
        expectedRoe: assumptions.expectedRoe,
        impliedMarketCagr: reverseSummary.impliedCagr,
        thesis: draft,
      }),
    [
      quote,
      settings,
      earningsFairValue,
      earningsImpliedReturn,
      bookValueFairValue,
      assumptions,
      reverseSummary.impliedCagr,
      draft,
    ]
  );

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback: update URL bar directly
      window.history.replaceState(null, "", shareUrl);
    }
  };

  const handleCopyMemo = async () => {
    try {
      await navigator.clipboard.writeText(markdownMemo);
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadMemo = () => {
    const blob = new Blob([markdownMemo], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${quote.symbol.toLowerCase()}-valuation-memo.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = () => {
    if (watchlistItem) {
      onSaveThesis(draft);
    } else {
      onSaveSnapshot(draft);
    }
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  // Forecast Calibration check against oldest saved snapshot
  const calibrationCheck = useMemo(() => {
    const history = watchlistItem?.history ?? [];
    if (history.length === 0) return null;
    const oldest = history[history.length - 1];
    const daysElapsed = Math.floor(
      (Date.now() - new Date(oldest.savedAt).getTime()) / (1000 * 60 * 60 * 24)
    );
    const priceChangePct =
      oldest.priceAtSave > 0
        ? (quote.price - oldest.priceAtSave) / oldest.priceAtSave
        : null;
    const epsChangePct =
      oldest.epsAtSave != null && oldest.epsAtSave > 0 && quote.eps != null
        ? (quote.eps - oldest.epsAtSave) / oldest.epsAtSave
        : null;
    const roeDelta =
      oldest.roeAtSave != null && currentRoe != null
        ? currentRoe - oldest.roeAtSave
        : null;

    return {
      firstSavedDate: oldest.savedAt.slice(0, 10),
      daysElapsed,
      priceAtFirst: oldest.priceAtSave,
      priceChangePct,
      epsChangePct,
      roeDelta,
      projectedCagr: oldest.assumptions.expectedCagr,
      projectedRoe: oldest.assumptions.expectedRoe,
    };
  }, [watchlistItem?.history, quote.price, quote.eps, currentRoe]);

  return (
    <div className="space-y-6">
      {/* ── Card 1: Investment Thesis, Pre-Mortem & Kill Criteria ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Thesis Journal &amp; Pre-Mortem ({quote.symbol})
              </CardTitle>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={handleSave}>
                {savedToast ? (
                  <>
                    <Check className="h-3.5 w-3.5 mr-1 text-green-600" />
                    Saved
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5 mr-1" />
                    {watchlistItem ? "Save Notes" : "Save to Watchlist + Notes"}
                  </>
                )}
              </Button>
              {watchlistItem && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onSaveSnapshot(draft);
                    setSavedToast(true);
                    setTimeout(() => setSavedToast(false), 2000);
                  }}
                >
                  Log New Snapshot
                </Button>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Document why you're right — and explicitly define what would prove
            you wrong — before anchoring to stock price movements.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="thesis-core" className="text-xs font-semibold">
              1. Core Moat &amp; Thesis (Why will earnings/cash flow compound?)
            </Label>
            <textarea
              id="thesis-core"
              rows={3}
              value={draft.thesis}
              onChange={(e) => setDraft({ ...draft, thesis: e.target.value })}
              placeholder="e.g. Dominant switching-cost moat in enterprise software; high incremental ROIC with recurring pricing power..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="thesis-premortem" className="text-xs font-semibold">
              2. Pre-Mortem (It's 3 years later and we lost 40%. What happened?)
            </Label>
            <textarea
              id="thesis-premortem"
              rows={2}
              value={draft.preMortem}
              onChange={(e) => setDraft({ ...draft, preMortem: e.target.value })}
              placeholder="e.g. Margin compression from new low-cost competitor; debt refinancing at higher rates; capital misallocation in M&A..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="thesis-kill" className="text-xs font-semibold">
              3. Objective Kill Criteria (Exact metric that forces a re-evaluation or sell)
            </Label>
            <textarea
              id="thesis-kill"
              rows={2}
              value={draft.killCriteria}
              onChange={(e) => setDraft({ ...draft, killCriteria: e.target.value })}
              placeholder="e.g. Exit or cut position if Gross Margin falls below 42% for 2 consecutive quarters or ROIC drops below 12%."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </CardContent>
      </Card>

      {/* ── Card 2: Shareable Valuation URL & Markdown Tear-Sheet Export ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">
              Share Valuation &amp; Export Investment Memo
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyLink}>
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1.5 text-green-600" />
                  Link Copied!
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 mr-1.5" />
                  Copy Shareable Valuation Link
                </>
              )}
            </Button>

            <Button type="button" variant="outline" size="sm" onClick={handleCopyMemo}>
              {copiedMemo ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1.5 text-green-600" />
                  Memo Copied!
                </>
              ) : (
                <>
                  <FileText className="h-3.5 w-3.5 mr-1.5" />
                  Copy Markdown Tear-Sheet
                </>
              )}
            </Button>

            <Button type="button" variant="outline" size="sm" onClick={handleDownloadMemo}>
              <Download className="h-3.5 w-3.5 mr-1.5" />
              Download .md Memo
            </Button>
          </div>

          <pre className="rounded-lg bg-muted/40 border p-3 text-xs overflow-x-auto whitespace-pre-wrap font-mono text-muted-foreground max-h-56 overflow-y-auto">
            {markdownMemo}
          </pre>
        </CardContent>
      </Card>

      {/* ── Card 3: Assumption Drift & Forecast Calibration History ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Valuation History &amp; Forecast Calibration
              </CardTitle>
            </div>
            {watchlistItem?.history && (
              <Badge variant="secondary" className="text-xs">
                {watchlistItem.history.length} snapshot
                {watchlistItem.history.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Each time you click Save / Update or Log New Snapshot, your
            assumptions and actual metrics are archived so you can measure your
            forecasting accuracy over time.
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {calibrationCheck && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-muted/40 p-3 text-center text-xs">
              <div>
                <p className="text-muted-foreground">First Analyzed</p>
                <p className="font-semibold text-sm">
                  {calibrationCheck.firstSavedDate}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {calibrationCheck.daysElapsed}d ago
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Price Since First Save</p>
                <p
                  className={cn(
                    "font-semibold text-sm",
                    (calibrationCheck.priceChangePct ?? 0) >= 0
                      ? "text-green-600"
                      : "text-red-600"
                  )}
                >
                  {calibrationCheck.priceChangePct !== null
                    ? `${calibrationCheck.priceChangePct >= 0 ? "+" : ""}${formatPercent(calibrationCheck.priceChangePct)}`
                    : "N/A"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  from {formatCurrency(calibrationCheck.priceAtFirst)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Actual EPS Drift</p>
                <p className="font-semibold text-sm">
                  {calibrationCheck.epsChangePct !== null
                    ? `${calibrationCheck.epsChangePct >= 0 ? "+" : ""}${formatPercent(calibrationCheck.epsChangePct)}`
                    : "Baseline set"}
                </p>
                {calibrationCheck.projectedCagr !== null && (
                  <p className="text-[11px] text-muted-foreground">
                    Modeled {formatPercent(calibrationCheck.projectedCagr)}/yr
                  </p>
                )}
              </div>
              <div>
                <p className="text-muted-foreground">Actual ROE vs Modeled</p>
                <p className="font-semibold text-sm">
                  {currentRoe !== null ? formatPercent(currentRoe) : "N/A"}
                </p>
                {calibrationCheck.projectedRoe !== null && (
                  <p className="text-[11px] text-muted-foreground">
                    Modeled {formatPercent(calibrationCheck.projectedRoe)}
                  </p>
                )}
              </div>
            </div>
          )}

          {!watchlistItem?.history || watchlistItem.history.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Save {quote.symbol} to your watchlist to begin recording dated
              valuation snapshots and tracking forecast calibration.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">EPS CAGR</TableHead>
                    <TableHead className="text-right">Exit P/E</TableHead>
                    <TableHead className="text-right">NPV (Earnings)</TableHead>
                    <TableHead className="text-right">NPV (Book)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {watchlistItem.history.map((snap, idx) => (
                    <TableRow key={`${snap.savedAt}-${idx}`}>
                      <TableCell className="text-xs">
                        {snap.savedAt.slice(0, 10)}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatCurrency(snap.priceAtSave)}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {snap.assumptions.expectedCagr !== null
                          ? formatPercent(snap.assumptions.expectedCagr)
                          : "--"}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {snap.assumptions.expectedPe !== null
                          ? formatPeRatio(snap.assumptions.expectedPe)
                          : "--"}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium">
                        {snap.results.npvAt10Earnings !== null
                          ? formatCurrency(snap.results.npvAt10Earnings)
                          : "--"}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium">
                        {snap.results.npvAt10BookValue !== null
                          ? formatCurrency(snap.results.npvAt10BookValue)
                          : "--"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
