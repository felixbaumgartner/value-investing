import { CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { formatCurrency, formatPercent } from "@/utils/formatters";
import { cn } from "@/lib/utils";
import type { EpsPredictability } from "@/utils/calculations";
import type { QuoteData } from "@/types/stock";

interface BuffettologyToolbarProps {
  mode: "earnings" | "bookvalue";
  horizonYears: 5 | 10;
  onHorizonChange: (years: 5 | 10) => void;
  includeDividends: boolean;
  onIncludeDividendsChange: (include: boolean) => void;
  quote: QuoteData;
  // Tab 1 predictability
  epsPredictability?: {
    rating: EpsPredictability;
    summary: string;
  };
  // Tab 2 buyback / book-equity fit
  currentBvps?: number | null;
  currentRoe?: number | null;
}

export function BuffettologyToolbar({
  mode,
  horizonYears,
  onHorizonChange,
  includeDividends,
  onIncludeDividendsChange,
  quote,
  epsPredictability,
  currentBvps,
  currentRoe,
}: BuffettologyToolbarProps) {
  const hasDividend =
    quote.dividendPerShare != null && quote.dividendPerShare > 0;

  const isBuybackDistortedBv =
    mode === "bookvalue" &&
    ((currentBvps != null && currentBvps <= 0) ||
      (currentBvps != null &&
        currentBvps > 0 &&
        quote.price / currentBvps > 15 &&
        (currentRoe ?? 0) > 0.5) ||
      (currentRoe != null && currentRoe > 0.6));

  return (
    <div className="space-y-3">
      <Card className="bg-muted/30">
        <CardContent className="py-2.5 px-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            {/* 5Y | 10Y Horizon Toggle */}
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground font-medium">Horizon:</span>
              <div className="inline-flex rounded-md border bg-background p-0.5">
                {([5, 10] as const).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => onHorizonChange(yr)}
                    className={cn(
                      "px-2.5 py-0.5 rounded text-xs font-medium transition-colors",
                      horizonYears === yr
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {yr}Y{yr === 10 ? " (Buffettology)" : ""}
                  </button>
                ))}
              </div>
            </div>

            {/* Opt-in Dividends Toggle */}
            {hasDividend && (
              <Button
                type="button"
                size="sm"
                variant={includeDividends ? "default" : "outline"}
                className="h-7 text-xs px-2.5"
                onClick={() => onIncludeDividendsChange(!includeDividends)}
                title="Buffettology adds projected dividends collected over the holding period to future value"
              >
                {includeDividends ? "✓ " : "+ "}
                Include Dividends (
                {quote.dividendYield != null
                  ? formatPercent(quote.dividendYield)
                  : formatCurrency(quote.dividendPerShare ?? 0)}
                )
              </Button>
            )}

            {/* Suitability Fit Pill */}
            {mode === "earnings" &&
              epsPredictability &&
              epsPredictability.rating !== "insufficient" && (
                <div className="ml-auto flex items-center gap-1.5">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[11px] cursor-help gap-1",
                          epsPredictability.rating === "predictable"
                            ? "bg-green-50 text-green-800 border-green-200"
                            : epsPredictability.rating === "mixed"
                              ? "bg-yellow-50 text-yellow-800 border-yellow-200"
                              : "bg-amber-50 text-amber-900 border-amber-300"
                        )}
                      >
                        {epsPredictability.rating === "predictable" ? (
                          <CheckCircle2 className="h-3 w-3 text-green-600" />
                        ) : (
                          <AlertTriangle className="h-3 w-3 text-amber-600" />
                        )}
                        {epsPredictability.rating === "predictable"
                          ? "Predictable EPS"
                          : epsPredictability.rating === "mixed"
                            ? "Mixed EPS History"
                            : "Volatile / Cyclical EPS"}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <p>{epsPredictability.summary}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              )}

            {mode === "bookvalue" && (
              <div className="ml-auto flex items-center gap-1.5">
                {isBuybackDistortedBv ? (
                  <Badge
                    variant="outline"
                    className="text-[11px] gap-1 bg-amber-50 text-amber-900 border-amber-300"
                  >
                    <AlertTriangle className="h-3 w-3 text-amber-600" />
                    Buyback-Distorted Book Equity
                  </Badge>
                ) : (
                  currentBvps != null &&
                  currentBvps > 0 && (
                    <Badge
                      variant="outline"
                      className="text-[11px] gap-1 bg-green-50 text-green-800 border-green-200"
                    >
                      <CheckCircle2 className="h-3 w-3 text-green-600" />
                      Book Value Suitable
                    </Badge>
                  )
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Buyback-distorted Book Value guardrail banner (e.g. AAPL, MCD, HD) */}
      {isBuybackDistortedBv && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex gap-2.5 text-xs text-amber-900">
          <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong>Modern Buffettology note:</strong> {quote.symbol} has{" "}
            {currentBvps != null && currentBvps <= 0
              ? "negative book value per share"
              : `very low book equity relative to earnings (ROE ${currentRoe != null ? formatPercent(currentRoe) : "> 60%"})`}
            , typically caused by heavy share buybacks at high P/B. Book Value
            projections can be unreliable here — cross-check with{" "}
            <strong>Earnings Valuation</strong> or the{" "}
            <strong>Owner FCF &amp; EPV</strong> tab.
          </p>
        </div>
      )}
    </div>
  );
}
