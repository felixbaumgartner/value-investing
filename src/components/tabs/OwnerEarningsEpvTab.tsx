import { useMemo, useState, useEffect } from "react";
import {
  Info,
  Wallet,
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  AlertCircle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { ValuationSettingsBar } from "./ValuationSettingsBar";
import {
  EPV_DISCOUNT_INPUT,
  FCF_CAGR_INPUT,
  PFCF_INPUT,
  SBC_HAIRCUT_INPUT,
} from "@/constants/valuation";
import {
  canCompoundBaseline,
  computeBuyBelowPrice,
  computeImpliedAnnualReturn,
  getVerdict,
  verdictConfig,
} from "@/utils/calculations";
import { computeEpv } from "@/utils/advancedValuation";
import {
  formatCurrency,
  formatPeRatio,
  formatPercent,
} from "@/utils/formatters";
import { cn } from "@/lib/utils";
import type {
  NpvResult,
  QualityMetrics,
  QuoteData,
  ValuationSettings,
} from "@/types/stock";

interface OwnerEarningsEpvTabProps {
  quote: QuoteData;
  quality: QualityMetrics | null;
  effectiveBaseEps: number | null;
  settings: ValuationSettings;
  onUpdateSettings: (partial: Partial<ValuationSettings>) => void;
  expectedFcfCagr: number | null;
  expectedPfcf: number | null;
  sbcHaircut: number;
  adjustedBaseFcf: number | null;
  futureFcf: number | null;
  futurePriceFromFcf: number | null;
  npvResultsFcf: NpvResult[];
  onFcfCagrChange: (cagr: number) => void;
  onPfcfChange: (pfcf: number) => void;
  onSbcHaircutChange: (haircut: number) => void;
}

export function OwnerEarningsEpvTab({
  quote,
  quality,
  effectiveBaseEps,
  settings,
  onUpdateSettings,
  expectedFcfCagr,
  expectedPfcf,
  sbcHaircut,
  adjustedBaseFcf,
  futureFcf,
  futurePriceFromFcf,
  npvResultsFcf,
  onFcfCagrChange,
  onPfcfChange,
  onSbcHaircutChange,
}: OwnerEarningsEpvTabProps) {
  const defaultWacc = useMemo(() => {
    if (quote.beta !== null && quote.beta !== undefined && Number.isFinite(quote.beta)) {
      const capm = 0.042 + Math.max(0.5, Math.min(2.0, quote.beta)) * 0.05;
      return Number(
        Math.max(
          EPV_DISCOUNT_INPUT.min,
          Math.min(EPV_DISCOUNT_INPUT.max, Math.round(capm * 200) / 2)
        ).toFixed(1)
      );
    }
    return EPV_DISCOUNT_INPUT.defaultValue;
  }, [quote.beta]);

  const [epvDiscountPct, setEpvDiscountPct] = useState<number>(defaultWacc);
  const [epvSource, setEpvSource] = useState<"eps" | "fcf">("eps");

  useEffect(() => {
    setEpvDiscountPct(defaultWacc);
  }, [quote.symbol, defaultWacc]);

  const rawFcf = quality?.currentFcfPerShare ?? null;
  const hasValidFcf = canCompoundBaseline(rawFcf);
  const histFcfCagr =
    quality?.fcfCagr.fiveYear ??
    quality?.fcfCagr.threeYear ??
    quality?.fcfCagr.sevenYear ??
    null;

  const fcfCagrSliderVal =
    expectedFcfCagr !== null ? expectedFcfCagr * 100 : 8;
  const pfcfSliderVal =
    expectedPfcf !== null
      ? expectedPfcf
      : quality?.currentPfcf && quality.currentPfcf > 0
        ? Math.min(PFCF_INPUT.max, Math.max(PFCF_INPUT.min, Number(quality.currentPfcf.toFixed(1))))
        : PFCF_INPUT.defaultValue;

  const hurdleResult = npvResultsFcf.find(
    (r) => Math.abs(r.discountRate - settings.hurdleRate) < 0.001
  );

  const annualDiv =
    settings.includeDividends && quote.dividendPerShare
      ? quote.dividendPerShare
      : 0;

  const impliedFcfReturn =
    futurePriceFromFcf !== null
      ? computeImpliedAnnualReturn(
          futurePriceFromFcf,
          quote.price,
          settings.horizonYears,
          annualDiv,
          expectedFcfCagr !== null ? Math.min(expectedFcfCagr, 0.1) : 0
        )
      : null;

  const fcfBuyBelow =
    hurdleResult !== undefined
      ? computeBuyBelowPrice(hurdleResult.npv, settings.marginOfSafety)
      : null;

  const fcfVerdict =
    hurdleResult !== undefined
      ? getVerdict(quote.price, hurdleResult.npv, settings.marginOfSafety)
      : null;

  // Greenwald EPV calculation
  const epvEarningsBase = useMemo(() => {
    if (epvSource === "fcf" && canCompoundBaseline(adjustedBaseFcf)) {
      return adjustedBaseFcf;
    }
    if (canCompoundBaseline(effectiveBaseEps)) {
      return effectiveBaseEps;
    }
    return quality?.normalizedEps ?? null;
  }, [epvSource, adjustedBaseFcf, effectiveBaseEps, quality?.normalizedEps]);

  const epvBreakdown = useMemo(() => {
    if (!canCompoundBaseline(epvEarningsBase)) return null;
    return computeEpv({
      normalizedEps: epvEarningsBase,
      discountRate: epvDiscountPct / 100,
      currentPrice: quote.price,
    });
  }, [epvEarningsBase, epvDiscountPct, quote.price]);

  return (
    <div className="space-y-6">
      <ValuationSettingsBar
        settings={settings}
        onUpdate={onUpdateSettings}
        quote={quote}
        normalizedEps={quality?.normalizedEps ?? null}
      />

      {/* ── Card 1: Buffett Owner Earnings (SBC-Adjusted FCF) ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Owner Earnings (SBC-Adjusted Free Cash Flow)
              </CardTitle>
              <Tooltip>
                <TooltipTrigger>
                  <Info className="h-4 w-4 text-muted-foreground" />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p>
                    Ideal for capital-light compounders and buyback-heavy
                    companies where Book Value is low or negative. Apply an SBC
                    haircut to reflect real dilution cost from stock-based
                    compensation.
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
            {quality?.currentPfcf != null && (
              <Badge variant="secondary" className="text-xs">
                Current P/FCF: {formatPeRatio(quality.currentPfcf)}
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {!hasValidFcf ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 flex gap-3 text-sm">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-900">
                  Positive Free Cash Flow per share unavailable for {quote.symbol}
                </p>
                <p className="text-amber-800 text-xs">
                  {quality?.isFinancialSector
                    ? "Free Cash Flow is generally not meaningful for banks and insurers. Use the Book Value Valuation tab instead."
                    : "Finnhub did not report positive FCF/share for this ticker (negative cash flow or missing data)."}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* FCF Baseline Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-muted/40 p-3.5 text-center">
                <div>
                  <p className="text-xs text-muted-foreground">Reported FCF/sh</p>
                  <p className="text-base font-bold">{formatCurrency(rawFcf)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    True Owner FCF/sh
                  </p>
                  <p className="text-base font-bold text-primary">
                    {adjustedBaseFcf !== null
                      ? formatCurrency(adjustedBaseFcf)
                      : "N/A"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Cash Conversion
                  </p>
                  <p
                    className={cn(
                      "text-base font-bold",
                      quality?.cashConversion != null && quality.cashConversion >= 0.85
                        ? "text-green-600"
                        : quality?.cashConversion != null && quality.cashConversion < 0.65
                          ? "text-amber-600"
                          : ""
                    )}
                  >
                    {quality?.cashConversion != null
                      ? formatPercent(quality.cashConversion)
                      : "N/A"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">FCF Yield</p>
                  <p className="text-base font-bold">
                    {adjustedBaseFcf !== null && quote.price > 0
                      ? formatPercent(adjustedBaseFcf / quote.price)
                      : "N/A"}
                  </p>
                </div>
              </div>

              {/* Historical FCF/sh grid if available */}
              {quality && quality.fcfPerShareHistory.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Annual FCF / Share History</span>
                    {histFcfCagr !== null && (
                      <span>
                        Hist CAGR:{" "}
                        <strong className="text-foreground">
                          {formatPercent(histFcfCagr)}
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-xs rounded-md border p-2.5">
                    {quality.fcfPerShareHistory.map((e) => (
                      <div key={e.year} className="text-center">
                        <div className="text-muted-foreground text-[11px]">
                          {e.year}
                        </div>
                        <div className="font-medium">
                          {e.value !== null ? formatCurrency(e.value) : "N/A"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step A: SBC / Maintenance CapEx Haircut */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    SBC &amp; Maintenance CapEx Haircut
                  </span>
                  <span className="font-semibold text-foreground">
                    -{(sbcHaircut * 100).toFixed(0)}%
                    {sbcHaircut > 0 && (
                      <span className="text-muted-foreground font-normal ml-1.5">
                        ({formatCurrency(rawFcf)} →{" "}
                        {formatCurrency(adjustedBaseFcf ?? 0)})
                      </span>
                    )}
                  </span>
                </div>
                <Slider
                  min={SBC_HAIRCUT_INPUT.min}
                  max={SBC_HAIRCUT_INPUT.max}
                  step={SBC_HAIRCUT_INPUT.step}
                  value={[Math.round(sbcHaircut * 100)]}
                  onValueChange={(v) =>
                    v[0] !== undefined && onSbcHaircutChange(v[0] / 100)
                  }
                />
                <div className="flex gap-1.5 flex-wrap">
                  {[
                    { label: "0% (No Haircut)", val: 0 },
                    { label: "10% (Moderate SBC)", val: 0.1 },
                    { label: "20% (Tech / Heavy SBC)", val: 0.2 },
                    { label: "30% (Conservative)", val: 0.3 },
                  ].map((preset) => (
                    <Button
                      key={preset.label}
                      type="button"
                      size="sm"
                      variant={
                        Math.abs(sbcHaircut - preset.val) < 0.005
                          ? "default"
                          : "outline"
                      }
                      className="h-6 text-[11px] px-2"
                      onClick={() => onSbcHaircutChange(preset.val)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Step B: Expected Owner Earnings Growth & Exit P/FCF */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Expected FCF Growth ({settings.horizonYears}Y CAGR)
                    </span>
                    <span className="font-semibold text-primary">
                      {expectedFcfCagr !== null
                        ? formatPercent(expectedFcfCagr)
                        : "Set slider"}
                    </span>
                  </div>
                  <Slider
                    min={FCF_CAGR_INPUT.min}
                    max={FCF_CAGR_INPUT.max}
                    step={FCF_CAGR_INPUT.step}
                    value={[fcfCagrSliderVal]}
                    onValueChange={(v) =>
                      v[0] !== undefined && onFcfCagrChange(v[0] / 100)
                    }
                  />
                  <div className="flex gap-1.5 flex-wrap">
                    {[
                      { label: "Conservative 6%", val: 0.06 },
                      { label: "Base 10%", val: 0.1 },
                      ...(histFcfCagr !== null
                        ? [
                            {
                              label: `Hist (${formatPercent(histFcfCagr)})`,
                              val: Math.max(-0.1, Math.min(0.4, histFcfCagr)),
                            },
                          ]
                        : []),
                    ].map((preset) => (
                      <Button
                        key={preset.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px] px-2"
                        onClick={() => onFcfCagrChange(preset.val)}
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Expected Exit P/FCF Multiple (Year {settings.horizonYears})
                    </span>
                    <span className="font-semibold text-primary">
                      {expectedPfcf !== null
                        ? formatPeRatio(expectedPfcf)
                        : "Set slider"}
                    </span>
                  </div>
                  <Slider
                    min={PFCF_INPUT.min}
                    max={PFCF_INPUT.max}
                    step={PFCF_INPUT.step}
                    value={[pfcfSliderVal]}
                    onValueChange={(v) =>
                      v[0] !== undefined && onPfcfChange(v[0])
                    }
                  />
                  <div className="flex gap-1.5 flex-wrap">
                    {[
                      { label: "15x Value", val: 15 },
                      { label: "20x Quality", val: 20 },
                      ...(quality?.currentPfcf != null &&
                      quality.currentPfcf >= 5 &&
                      quality.currentPfcf <= 60
                        ? [
                            {
                              label: `Current (${formatPeRatio(quality.currentPfcf)})`,
                              val: Number(quality.currentPfcf.toFixed(1)),
                            },
                          ]
                        : []),
                    ].map((preset) => (
                      <Button
                        key={preset.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px] px-2"
                        onClick={() => onPfcfChange(preset.val)}
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Owner Earnings Output Table & Verdict */}
              {futureFcf !== null &&
                futurePriceFromFcf !== null &&
                npvResultsFcf.length > 0 &&
                hurdleResult &&
                fcfVerdict && (
                  <div className="space-y-4 pt-3 border-t">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                      <div className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">
                          Year-{settings.horizonYears} FCF / Price
                        </p>
                        <p className="text-sm font-bold">
                          {formatCurrency(futureFcf)} →{" "}
                          {formatCurrency(futurePriceFromFcf)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">
                          Fair Value ({(settings.hurdleRate * 100).toFixed(0)}%)
                        </p>
                        <p className="text-lg font-bold text-primary">
                          {formatCurrency(hurdleResult.npv)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">
                          Buy-Below ({(settings.marginOfSafety * 100).toFixed(0)}% MoS)
                        </p>
                        <p className="text-lg font-bold">
                          {fcfBuyBelow !== null ? formatCurrency(fcfBuyBelow) : "N/A"}
                        </p>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">
                          Implied IRR
                        </p>
                        <p
                          className={cn(
                            "text-lg font-bold",
                            (impliedFcfReturn ?? 0) >= settings.hurdleRate
                              ? "text-green-600"
                              : "text-red-600"
                          )}
                        >
                          {impliedFcfReturn !== null
                            ? formatPercent(impliedFcfReturn)
                            : "N/A"}
                        </p>
                      </div>
                    </div>

                    <div className="flex justify-center">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs px-3 py-1",
                          verdictConfig[fcfVerdict].className
                        )}
                      >
                        {verdictConfig[fcfVerdict].label} (Owner Earnings)
                      </Badge>
                    </div>

                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Discount Rate</TableHead>
                          <TableHead className="text-right">
                            Fair Value Today
                          </TableHead>
                          <TableHead className="text-right">
                            vs Current Price
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {npvResultsFcf.map((r) => {
                          const diff =
                            quote.price > 0
                              ? (r.npv - quote.price) / quote.price
                              : 0;
                          const isUp = diff >= 0;
                          const isTarget =
                            Math.abs(r.discountRate - settings.hurdleRate) < 0.001;
                          return (
                            <TableRow
                              key={r.discountRate}
                              className={cn(isTarget && "bg-primary/5 font-medium")}
                            >
                              <TableCell>
                                {r.discountRateLabel}
                                {isTarget && (
                                  <span className="ml-2 text-xs text-muted-foreground">
                                    (target hurdle)
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right font-semibold">
                                {formatCurrency(r.npv)}
                                {r.dividendPv != null && r.dividendPv > 0 && (
                                  <span className="ml-1.5 text-[11px] text-muted-foreground font-normal">
                                    (incl. {formatCurrency(r.dividendPv)} div)
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 font-semibold",
                                    isUp ? "text-green-600" : "text-red-600"
                                  )}
                                >
                                  {isUp ? (
                                    <TrendingUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <TrendingDown className="h-3.5 w-3.5" />
                                  )}
                                  {formatPercent(Math.abs(diff))}{" "}
                                  {isUp ? "upside" : "downside"}
                                </span>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
            </>
          )}
        </CardContent>
      </Card>

      {/* ── Card 2: Bruce Greenwald's Earnings Power Value (EPV) ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Earnings Power Value (Zero-Growth Value vs. Growth Speculation)
              </CardTitle>
              <Tooltip>
                <TooltipTrigger>
                  <Info className="h-4 w-4 text-muted-foreground" />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p>
                    Bruce Greenwald's EPV values a business assuming ZERO future
                    growth (Sustainable Earnings ÷ Cost of Capital). Anything
                    you pay above EPV is pure bet on future growth.
                  </p>
                </TooltipContent>
              </Tooltip>
            </div>
            <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setEpvSource("eps")}
                className={cn(
                  "px-2.5 py-0.5 rounded font-medium",
                  epvSource === "eps"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                )}
              >
                EPS Base
              </button>
              <button
                type="button"
                disabled={!canCompoundBaseline(adjustedBaseFcf)}
                onClick={() => setEpvSource("fcf")}
                className={cn(
                  "px-2.5 py-0.5 rounded font-medium disabled:opacity-40",
                  epvSource === "fcf"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                )}
              >
                Owner FCF Base
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Cost of Capital slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Cost of Capital / Discount Rate (WACC)
                {quote.beta != null && (
                  <> — Beta: {quote.beta.toFixed(2)}</>
                )}
              </span>
              <span className="font-semibold text-foreground">
                {epvDiscountPct.toFixed(1)}%
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground w-8 text-right">
                {EPV_DISCOUNT_INPUT.min}%
              </span>
              <Slider
                min={EPV_DISCOUNT_INPUT.min}
                max={EPV_DISCOUNT_INPUT.max}
                step={EPV_DISCOUNT_INPUT.step}
                value={[epvDiscountPct]}
                onValueChange={(v) => v[0] !== undefined && setEpvDiscountPct(v[0])}
                className="flex-1"
              />
              <span className="text-xs text-muted-foreground w-8">
                {EPV_DISCOUNT_INPUT.max}%
              </span>
            </div>
          </div>

          {!epvBreakdown ? (
            <p className="text-sm text-muted-foreground">
              Positive normalized earnings or Owner FCF are required to compute
              Earnings Power Value.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-muted/40 p-4 text-center">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Zero-Growth EPV / Share
                  </p>
                  <p className="text-xl font-bold text-primary">
                    {formatCurrency(epvBreakdown.epvPerShare)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatCurrency(epvBreakdown.normalizedEps)} ÷{" "}
                    {epvDiscountPct.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Current Price</p>
                  <p className="text-xl font-bold">
                    {formatCurrency(epvBreakdown.currentPrice)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    EPV covers {formatPercent(epvBreakdown.epvCoveragePct)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Implied Growth Premium
                  </p>
                  <p
                    className={cn(
                      "text-xl font-bold",
                      epvBreakdown.growthPremiumPerShare <= 0
                        ? "text-green-600"
                        : epvBreakdown.growthPremiumPct <= 0.35
                          ? "text-amber-600"
                          : "text-red-600"
                    )}
                  >
                    {epvBreakdown.growthPremiumPerShare <= 0
                      ? `Free (${formatCurrency(Math.abs(epvBreakdown.growthPremiumPerShare))} discount)`
                      : `${formatCurrency(epvBreakdown.growthPremiumPerShare)} (${formatPercent(epvBreakdown.growthPremiumPct)})`}
                  </p>
                </div>
              </div>

              {/* Stacked visual bar */}
              <div className="space-y-1.5">
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="bg-primary transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, epvBreakdown.epvCoveragePct * 100)).toFixed(0)}%`,
                    }}
                  />
                  {epvBreakdown.growthPremiumPct > 0 && (
                    <div
                      className="bg-amber-400 transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, epvBreakdown.growthPremiumPct * 100)).toFixed(0)}%`,
                      }}
                    />
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {epvBreakdown.growthPremiumPerShare <= 0
                    ? "You are paying less than zero-growth Earnings Power Value — you get any future business growth effectively for free."
                    : `${formatPercent(epvBreakdown.growthPremiumPct)} of today's share price depends on future profitable growth beyond current earnings power.`}
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
