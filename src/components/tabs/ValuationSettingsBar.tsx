import { SlidersHorizontal } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  HORIZON_OPTIONS,
  HURDLE_RATE_OPTIONS,
  MARGIN_OF_SAFETY_OPTIONS,
} from "@/constants/valuation";
import { formatCurrency, formatPercent } from "@/utils/formatters";
import type { QuoteData, ValuationSettings } from "@/types/stock";

interface ValuationSettingsBarProps {
  settings: ValuationSettings;
  onUpdate: (partial: Partial<ValuationSettings>) => void;
  quote: QuoteData;
  normalizedEps: number | null;
  showNormalizedToggle?: boolean;
}

export function ValuationSettingsBar({
  settings,
  onUpdate,
  quote,
  normalizedEps,
  showNormalizedToggle = true,
}: ValuationSettingsBarProps) {
  const hasDividend =
    quote.dividendPerShare != null && quote.dividendPerShare > 0;

  return (
    <Card className="bg-muted/30">
      <CardContent className="py-3 px-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
            <span>Model Settings</span>
          </div>

          {/* Horizon */}
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">Horizon:</span>
            <div className="inline-flex rounded-md border bg-background p-0.5">
              {HORIZON_OPTIONS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => onUpdate({ horizonYears: yr })}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    settings.horizonYears === yr
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {yr}Y
                </button>
              ))}
            </div>
          </div>

          {/* Hurdle Rate */}
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">Hurdle:</span>
            <div className="inline-flex rounded-md border bg-background p-0.5">
              {HURDLE_RATE_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdate({ hurdleRate: rate })}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    Math.abs(settings.hurdleRate - rate) < 0.001
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {(rate * 100).toFixed(0)}%
                </button>
              ))}
            </div>
          </div>

          {/* Margin of Safety */}
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">MoS:</span>
            <div className="inline-flex rounded-md border bg-background p-0.5">
              {MARGIN_OF_SAFETY_OPTIONS.map((mos) => (
                <button
                  key={mos}
                  type="button"
                  onClick={() => onUpdate({ marginOfSafety: mos })}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    Math.abs(settings.marginOfSafety - mos) < 0.001
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {(mos * 100).toFixed(0)}%
                </button>
              ))}
            </div>
          </div>

          {/* Optional Toggles */}
          <div className="flex items-center gap-2 ml-auto flex-wrap">
            {hasDividend && (
              <Button
                type="button"
                size="sm"
                variant={settings.includeDividends ? "default" : "outline"}
                className="h-7 text-xs px-2.5"
                onClick={() =>
                  onUpdate({ includeDividends: !settings.includeDividends })
                }
              >
                {settings.includeDividends ? "✓ " : "+ "}
                Dividends (
                {quote.dividendYield != null
                  ? formatPercent(quote.dividendYield)
                  : formatCurrency(quote.dividendPerShare ?? 0)}
                )
              </Button>
            )}

            {showNormalizedToggle && normalizedEps != null && (
              <Button
                type="button"
                size="sm"
                variant={settings.useNormalizedEps ? "default" : "outline"}
                className="h-7 text-xs px-2.5"
                onClick={() =>
                  onUpdate({ useNormalizedEps: !settings.useNormalizedEps })
                }
                title="Use 5-year average EPS instead of TTM EPS to avoid peak/trough cyclical distortions"
              >
                {settings.useNormalizedEps ? "✓ " : ""}
                5Y Avg EPS ({formatCurrency(normalizedEps)})
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
