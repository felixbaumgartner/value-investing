import { useState, useMemo, useEffect } from "react";
import {
  Info,
  RotateCcw,
  Target,
  Activity,
  Scale,
  AlertTriangle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { ValuationSettingsBar } from "./ValuationSettingsBar";
import {
  computeBreakEvenMatrix,
  computeReverseValuation,
  computeScenarioAnalysis,
  runMonteCarloSimulation,
  seedDefaultScenarios,
} from "@/utils/advancedValuation";
import { canCompoundBaseline } from "@/utils/calculations";
import {
  formatCurrency,
  formatPeRatio,
  formatPercent,
  formatSignedPercent,
} from "@/utils/formatters";
import { cn } from "@/lib/utils";
import type {
  EpsCagr,
  PeHistoryEntry,
  QualityMetrics,
  QuoteData,
  ScenarioCase,
  ValuationSettings,
} from "@/types/stock";

interface ReverseScenariosTabProps {
  quote: QuoteData;
  effectiveBaseEps: number | null;
  epsCagr: EpsCagr;
  peHistory: PeHistoryEntry[];
  currentPe: number | null;
  expectedCagr: number | null;
  expectedPe: number | null;
  quality: QualityMetrics | null;
  settings: ValuationSettings;
  onUpdateSettings: (partial: Partial<ValuationSettings>) => void;
}

export function ReverseScenariosTab({
  quote,
  effectiveBaseEps,
  epsCagr,
  peHistory,
  currentPe,
  expectedCagr,
  expectedPe,
  quality,
  settings,
  onUpdateSettings,
}: ReverseScenariosTabProps) {
  const histAvgPe = useMemo(() => {
    if (peHistory.length === 0) return null;
    return peHistory.reduce((s, e) => s + e.peRatio, 0) / peHistory.length;
  }, [peHistory]);

  const historicalBenchmarkCagr =
    epsCagr.fiveYear ?? epsCagr.threeYear ?? epsCagr.sevenYear;

  const defaultExitPe = useMemo(() => {
    const raw = expectedPe ?? histAvgPe ?? currentPe ?? 15;
    return Number(Math.max(5, Math.min(60, raw)).toFixed(1));
  }, [expectedPe, histAvgPe, currentPe]);

  // Reverse valuation exit P/E slider
  const [reverseExitPe, setReverseExitPe] = useState<number>(defaultExitPe);
  useEffect(() => {
    setReverseExitPe(defaultExitPe);
  }, [quote.symbol, defaultExitPe]);

  // Bear / Base / Bull scenarios
  const seededScenarios = useMemo(
    () =>
      seedDefaultScenarios({
        epsCagr,
        peHistory,
        currentPe,
        expectedCagr,
        expectedPe,
      }),
    [epsCagr, peHistory, currentPe, expectedCagr, expectedPe]
  );

  const [scenarios, setScenarios] = useState<ScenarioCase[]>(seededScenarios);
  useEffect(() => {
    setScenarios(seededScenarios);
  }, [quote.symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  // Monte Carlo uncertainty controls
  const [cagrUncertainty, setCagrUncertainty] = useState<number>(4); // ± percentage points (1-sigma)
  const [peUncertainty, setPeUncertainty] = useState<number>(3.5);   // ± multiple points (1-sigma)

  const annualDividend =
    settings.includeDividends && quote.dividendPerShare
      ? quote.dividendPerShare
      : 0;

  const hasValidEps = canCompoundBaseline(effectiveBaseEps);

  // 1. Reverse Valuation computation
  const reverseResult = useMemo(() => {
    if (!hasValidEps) return null;
    return computeReverseValuation({
      currentPrice: quote.price,
      currentEps: effectiveBaseEps,
      exitPe: reverseExitPe,
      expectedCagr: expectedCagr ?? historicalBenchmarkCagr,
      historicalCagr: historicalBenchmarkCagr,
      hurdleRate: settings.hurdleRate,
      years: settings.horizonYears,
      annualDividendPerShare: annualDividend,
    });
  }, [
    hasValidEps,
    quote.price,
    effectiveBaseEps,
    reverseExitPe,
    expectedCagr,
    historicalBenchmarkCagr,
    settings.hurdleRate,
    settings.horizonYears,
    annualDividend,
  ]);

  // 2. 2D Break-Even Sensitivity Matrix (5 CAGRs x 5 Exit P/Es)
  const { cagrSteps, peSteps, matrix } = useMemo(() => {
    if (!hasValidEps) {
      return { cagrSteps: [] as number[], peSteps: [] as number[], matrix: [] };
    }
    const centerCagr =
      reverseResult?.impliedCagr !== null &&
      reverseResult?.impliedCagr !== undefined &&
      Number.isFinite(reverseResult.impliedCagr)
        ? Math.max(-0.05, Math.min(0.28, Math.round(reverseResult.impliedCagr * 20) / 20))
        : 0.1;

    const cSteps = [-0.06, -0.03, 0, 0.03, 0.06].map((d) =>
      Number(Math.max(-0.1, centerCagr + d).toFixed(3))
    );
    const centerPe = Math.max(8, Math.round(reverseExitPe));
    const stepPe = Math.max(2, Math.round(centerPe * 0.15));
    const pSteps = [-2, -1, 0, 1, 2].map((m) =>
      Math.max(5, centerPe + m * stepPe)
    );

    const grid = computeBreakEvenMatrix({
      currentPrice: quote.price,
      currentEps: effectiveBaseEps,
      cagrSteps: cSteps,
      peSteps: pSteps,
      hurdleRate: settings.hurdleRate,
      marginOfSafety: settings.marginOfSafety,
      years: settings.horizonYears,
      annualDividendPerShare: annualDividend,
    });

    return { cagrSteps: cSteps, peSteps: pSteps, matrix: grid };
  }, [
    hasValidEps,
    reverseResult?.impliedCagr,
    reverseExitPe,
    quote.price,
    effectiveBaseEps,
    settings.hurdleRate,
    settings.marginOfSafety,
    settings.horizonYears,
    annualDividend,
  ]);

  // 3. Bear / Base / Bull Scenario Analysis
  const scenarioAnalysis = useMemo(() => {
    if (!hasValidEps) return null;
    return computeScenarioAnalysis({
      currentPrice: quote.price,
      currentEps: effectiveBaseEps,
      scenarios,
      hurdleRate: settings.hurdleRate,
      marginOfSafety: settings.marginOfSafety,
      years: settings.horizonYears,
      annualDividendPerShare: annualDividend,
    });
  }, [
    hasValidEps,
    quote.price,
    effectiveBaseEps,
    scenarios,
    settings.hurdleRate,
    settings.marginOfSafety,
    settings.horizonYears,
    annualDividend,
  ]);

  // 4. Monte Carlo Simulation centered on Base Case
  const baseScenario = scenarios.find((s) => s.id === "base") ?? scenarios[1];
  const monteCarlo = useMemo(() => {
    if (!hasValidEps || !baseScenario) return null;
    return runMonteCarloSimulation({
      currentPrice: quote.price,
      currentEps: effectiveBaseEps,
      cagrMean: baseScenario.cagr,
      cagrStdDev: cagrUncertainty / 100,
      peMean: baseScenario.exitPe,
      peStdDev: peUncertainty,
      hurdleRate: settings.hurdleRate,
      marginOfSafety: settings.marginOfSafety,
      years: settings.horizonYears,
      annualDividendPerShare: annualDividend,
      runs: 5000,
      seed: 2025,
    });
  }, [
    hasValidEps,
    baseScenario,
    quote.price,
    effectiveBaseEps,
    cagrUncertainty,
    peUncertainty,
    settings.hurdleRate,
    settings.marginOfSafety,
    settings.horizonYears,
    annualDividend,
  ]);

  const updateScenarioField = (
    id: ScenarioCase["id"],
    field: "probability" | "cagr" | "exitPe",
    rawVal: string
  ) => {
    const parsed = parseFloat(rawVal);
    if (Number.isNaN(parsed)) return;
    setScenarios((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (field === "probability") {
          return { ...s, probability: Math.max(0, Math.min(1, parsed / 100)) };
        }
        if (field === "cagr") {
          return { ...s, cagr: Math.max(-0.2, Math.min(0.5, parsed / 100)) };
        }
        return { ...s, exitPe: Math.max(3, Math.min(80, parsed)) };
      })
    );
  };

  return (
    <div className="space-y-6">
      <ValuationSettingsBar
        settings={settings}
        onUpdate={onUpdateSettings}
        quote={quote}
        normalizedEps={quality?.normalizedEps ?? null}
      />

      {!hasValidEps && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="pt-6 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-amber-900">
                Positive baseline EPS required for Reverse &amp; Scenario analysis
              </p>
              <p className="text-amber-800">
                Current TTM EPS is{" "}
                {effectiveBaseEps !== null
                  ? formatCurrency(effectiveBaseEps)
                  : "unavailable"}
                .{" "}
                {quality?.normalizedEps
                  ? "Toggle '5Y Avg EPS' above to value using normalized through-the-cycle earnings, or switch to the Owner Earnings & EPV tab."
                  : "Switch to the Book Value or Owner Earnings & EPV tab for this stock."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Card 1: Reverse Valuation ("What Is Mr. Market Pricing In?") ── */}
      {hasValidEps && reverseResult && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">
                  Reverse Valuation: What Is Mr. Market Pricing In?
                </CardTitle>
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="h-4 w-4 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <p>
                      Instead of guessing future growth, this inverts today's
                      market price to solve the exact EPS growth rate required to
                      achieve your hurdle return at a given exit P/E.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
              <Badge variant="outline" className="text-xs">
                Base EPS: {formatCurrency(effectiveBaseEps)}{" "}
                {settings.useNormalizedEps ? "(5Y Avg)" : "(TTM)"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Exit P/E assumption slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Assumed Exit P/E in Year {settings.horizonYears}
                  {histAvgPe != null && (
                    <> (Hist Avg: {formatPeRatio(histAvgPe)})</>
                  )}
                </span>
                <span className="font-semibold text-foreground">
                  {formatPeRatio(reverseExitPe)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground w-8 text-right">
                  5x
                </span>
                <Slider
                  min={5}
                  max={60}
                  step={0.5}
                  value={[reverseExitPe]}
                  onValueChange={(v) => v[0] !== undefined && setReverseExitPe(v[0])}
                  className="flex-1"
                />
                <span className="text-xs text-muted-foreground w-8">60x</span>
              </div>
            </div>

            {/* Headline KPI Readout */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg bg-muted/40 p-4">
              <div>
                <p className="text-xs text-muted-foreground">
                  Market-Implied EPS CAGR
                </p>
                <p className="text-2xl font-bold text-primary">
                  {reverseResult.impliedCagr !== null
                    ? formatPercent(reverseResult.impliedCagr)
                    : "N/A"}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  needed for {formatPercent(settings.hurdleRate)}/yr over{" "}
                  {settings.horizonYears} yrs
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  Historical EPS CAGR
                </p>
                <p className="text-2xl font-bold">
                  {reverseResult.historicalCagr !== null
                    ? formatPercent(reverseResult.historicalCagr)
                    : "N/A"}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {epsCagr.fiveYear !== null
                    ? "5-year historical"
                    : epsCagr.threeYear !== null
                      ? "3-year historical"
                      : "7-year historical"}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  Expectation Gap (Implied − Hist)
                </p>
                {reverseResult.cagrGap !== null ? (
                  <>
                    <p
                      className={cn(
                        "text-2xl font-bold",
                        reverseResult.cagrGap <= 0
                          ? "text-green-600"
                          : reverseResult.cagrGap <= 0.03
                            ? "text-amber-600"
                            : "text-red-600"
                      )}
                    >
                      {formatSignedPercent(reverseResult.cagrGap)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {reverseResult.cagrGap <= 0
                        ? "Bar is below historical growth"
                        : "Market prices in faster growth"}
                    </p>
                  </>
                ) : (
                  <p className="text-2xl font-bold text-muted-foreground">N/A</p>
                )}
              </div>
            </div>

            {/* Plain-English Inversion Insight */}
            {reverseResult.impliedCagr !== null && (
              <div className="rounded-lg border p-3 text-xs text-muted-foreground leading-relaxed">
                At{" "}
                <span className="font-semibold text-foreground">
                  {formatCurrency(quote.price)}
                </span>
                , buying today and exiting at{" "}
                <span className="font-semibold text-foreground">
                  {formatPeRatio(reverseExitPe)}
                </span>{" "}
                in {settings.horizonYears} years requires EPS to grow at{" "}
                <span className="font-semibold text-foreground">
                  {formatPercent(reverseResult.impliedCagr)}/yr
                </span>{" "}
                just to clear your {formatPercent(settings.hurdleRate)} hurdle
                {settings.includeDividends && annualDividend > 0
                  ? " (including dividends)"
                  : ""}
                .
                {reverseResult.impliedExitPe !== null && expectedCagr !== null && (
                  <>
                    {" "}
                    Alternatively, if your Tab 1 EPS CAGR of{" "}
                    <span className="font-semibold text-foreground">
                      {formatPercent(expectedCagr)}
                    </span>{" "}
                    plays out, you need an exit P/E of at least{" "}
                    <span className="font-semibold text-foreground">
                      {formatPeRatio(reverseResult.impliedExitPe)}
                    </span>
                    .
                  </>
                )}
              </div>
            )}

            {/* 2D Break-Even Frontier Matrix */}
            {matrix.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="text-xs font-semibold text-foreground">
                    2D Break-Even Frontier (Annualized Return across EPS CAGR × Exit P/E)
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200 border border-emerald-400" />
                      Beats Hurdle + {(settings.marginOfSafety * 100).toFixed(0)}% MoS
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-green-100 border border-green-300" />
                      Beats {(settings.hurdleRate * 100).toFixed(0)}% Hurdle
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-red-50 border border-red-200" />
                      Below Hurdle
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr>
                        <th className="p-2 text-left text-muted-foreground font-medium border-b">
                          EPS CAGR \ Exit P/E
                        </th>
                        {peSteps.map((pe) => (
                          <th
                            key={pe}
                            className="p-2 text-center font-semibold border-b"
                          >
                            {pe}x
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.map((row, rowIdx) => (
                        <tr key={cagrSteps[rowIdx]}>
                          <td className="p-2 font-semibold border-b whitespace-nowrap">
                            {formatPercent(cagrSteps[rowIdx])}
                          </td>
                          {row.map((cell) => (
                            <td
                              key={`${cell.cagr}-${cell.pe}`}
                              title={`Future Price: ${formatCurrency(cell.futurePrice)} | NPV @ ${(settings.hurdleRate * 100).toFixed(0)}%: ${formatCurrency(cell.npvAtHurdle)}`}
                              className={cn(
                                "p-2 text-center border border-background rounded-sm transition-colors",
                                cell.beatsMos
                                  ? "bg-emerald-100 text-emerald-900 font-semibold"
                                  : cell.beatsHurdle
                                    ? "bg-green-50 text-green-800 font-medium"
                                    : "bg-red-50/70 text-red-700"
                              )}
                            >
                              <div>{formatPercent(cell.impliedReturn)}</div>
                              <div className="text-[10px] opacity-75">
                                {formatCurrency(cell.npvAtHurdle)}
                              </div>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Card 2: Bear / Base / Bull Probability-Weighted Scenarios ── */}
      {hasValidEps && scenarioAnalysis && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">
                  Bear / Base / Bull Probability-Weighted Valuation
                </CardTitle>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setScenarios(seededScenarios)}
              >
                <RotateCcw className="h-3 w-3 mr-1" />
                Reset to Hist Percentiles
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 text-left font-medium">Scenario</th>
                    <th className="py-2 text-center font-medium">Prob (%)</th>
                    <th className="py-2 text-center font-medium">EPS CAGR (%)</th>
                    <th className="py-2 text-center font-medium">Exit P/E</th>
                    <th className="py-2 text-right font-medium">
                      Fair Value ({(settings.hurdleRate * 100).toFixed(0)}%)
                    </th>
                    <th className="py-2 text-right font-medium">Implied IRR</th>
                    <th className="py-2 text-right font-medium">vs Price</th>
                  </tr>
                </thead>
                <tbody>
                  {scenarios.map((sc) => {
                    const out = scenarioAnalysis.outcomes.find((o) => o.id === sc.id);
                    if (!out) return null;
                    return (
                      <tr key={sc.id} className="border-b last:border-0">
                        <td className="py-2 font-semibold">
                          <span
                            className={cn(
                              "inline-block w-2 h-2 rounded-full mr-2",
                              sc.id === "bear"
                                ? "bg-red-500"
                                : sc.id === "base"
                                  ? "bg-primary"
                                  : "bg-green-500"
                            )}
                          />
                          {sc.label}
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            type="number"
                            className="h-7 w-16 mx-auto text-right text-xs"
                            value={Math.round(sc.probability * 100)}
                            min={0}
                            max={100}
                            step={5}
                            onChange={(e) =>
                              updateScenarioField(sc.id, "probability", e.target.value)
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            type="number"
                            className="h-7 w-20 mx-auto text-right text-xs"
                            value={Number((sc.cagr * 100).toFixed(1))}
                            min={-20}
                            max={50}
                            step={0.5}
                            onChange={(e) =>
                              updateScenarioField(sc.id, "cagr", e.target.value)
                            }
                          />
                        </td>
                        <td className="py-2 px-1">
                          <Input
                            type="number"
                            className="h-7 w-16 mx-auto text-right text-xs"
                            value={Number(sc.exitPe.toFixed(1))}
                            min={3}
                            max={80}
                            step={0.5}
                            onChange={(e) =>
                              updateScenarioField(sc.id, "exitPe", e.target.value)
                            }
                          />
                        </td>
                        <td className="py-2 text-right font-semibold">
                          {formatCurrency(out.fairValue)}
                        </td>
                        <td
                          className={cn(
                            "py-2 text-right font-medium",
                            out.impliedReturn >= settings.hurdleRate
                              ? "text-green-600"
                              : "text-red-600"
                          )}
                        >
                          {formatPercent(out.impliedReturn)}
                        </td>
                        <td
                          className={cn(
                            "py-2 text-right font-medium",
                            out.upsidePct >= 0 ? "text-green-600" : "text-red-600"
                          )}
                        >
                          {formatSignedPercent(out.upsidePct)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Expected Value & Asymmetry Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t text-center">
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Expected Fair Value
                </p>
                <p className="text-lg font-bold text-primary">
                  {formatCurrency(scenarioAnalysis.expectedFairValue)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Buy-Below ({(settings.marginOfSafety * 100).toFixed(0)}% MoS)
                </p>
                <p className="text-lg font-bold">
                  {formatCurrency(scenarioAnalysis.buyBelowPrice)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Weighted IRR
                </p>
                <p
                  className={cn(
                    "text-lg font-bold",
                    scenarioAnalysis.expectedReturn >= settings.hurdleRate
                      ? "text-green-600"
                      : "text-amber-600"
                  )}
                >
                  {formatPercent(scenarioAnalysis.expectedReturn)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Upside / Downside
                </p>
                <p
                  className={cn(
                    "text-lg font-bold",
                    scenarioAnalysis.asymmetryRatio !== null &&
                      scenarioAnalysis.asymmetryRatio >= 2
                      ? "text-green-600"
                      : "text-foreground"
                  )}
                >
                  {scenarioAnalysis.asymmetryRatio === null
                    ? "N/A"
                    : !Number.isFinite(scenarioAnalysis.asymmetryRatio)
                      ? "All Upside"
                      : `${scenarioAnalysis.asymmetryRatio.toFixed(1)} : 1`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Card 3: 5,000-Run Browser Monte Carlo & Sensitivity ── */}
      {hasValidEps && monteCarlo && baseScenario && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">
                  Probabilistic Monte Carlo ({monteCarlo.runs.toLocaleString()} Runs)
                </CardTitle>
                <Tooltip>
                  <TooltipTrigger>
                    <Info className="h-4 w-4 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <p>
                      Simulates 5,000 correlated growth and exit-multiple paths
                      centered around your Base Case to quantify odds of beating
                      your hurdle rate vs. losing capital.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
              <span className="text-xs text-muted-foreground">
                Centered on Base: {formatPercent(baseScenario.cagr)} CAGR,{" "}
                {formatPeRatio(baseScenario.exitPe)} P/E
              </span>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Uncertainty Range Sliders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    EPS CAGR Uncertainty (1σ)
                  </span>
                  <span className="font-semibold">±{cagrUncertainty.toFixed(1)}%</span>
                </div>
                <Slider
                  min={1}
                  max={12}
                  step={0.5}
                  value={[cagrUncertainty]}
                  onValueChange={(v) => v[0] !== undefined && setCagrUncertainty(v[0])}
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    Exit P/E Uncertainty (1σ)
                  </span>
                  <span className="font-semibold">±{peUncertainty.toFixed(1)}x</span>
                </div>
                <Slider
                  min={1}
                  max={12}
                  step={0.5}
                  value={[peUncertainty]}
                  onValueChange={(v) => v[0] !== undefined && setPeUncertainty(v[0])}
                />
              </div>
            </div>

            {/* Probabilities Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Beat {(settings.hurdleRate * 100).toFixed(0)}% Hurdle
                </p>
                <p
                  className={cn(
                    "text-xl font-bold",
                    monteCarlo.probBeatHurdle >= 0.65
                      ? "text-green-600"
                      : monteCarlo.probBeatHurdle >= 0.4
                        ? "text-amber-600"
                        : "text-red-600"
                  )}
                >
                  {formatPercent(monteCarlo.probBeatHurdle)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Beat w/ {(settings.marginOfSafety * 100).toFixed(0)}% MoS
                </p>
                <p className="text-xl font-bold text-primary">
                  {formatPercent(monteCarlo.probBeatMos)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  5Y Capital Loss Risk
                </p>
                <p
                  className={cn(
                    "text-xl font-bold",
                    monteCarlo.probLoss <= 0.1
                      ? "text-green-600"
                      : monteCarlo.probLoss <= 0.25
                        ? "text-amber-600"
                        : "text-red-600"
                  )}
                >
                  {formatPercent(monteCarlo.probLoss)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  Median Fair Value
                </p>
                <p className="text-xl font-bold">
                  {formatCurrency(monteCarlo.median)}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  P10–P90: {formatCurrency(monteCarlo.p10)}–{formatCurrency(monteCarlo.p90)}
                </p>
              </div>
            </div>

            {/* Clean Distribution Histogram */}
            {monteCarlo.histogram.length > 0 && (() => {
              const maxCount = Math.max(...monteCarlo.histogram.map((b) => b.count), 1);
              const minVal = monteCarlo.histogram[0].min;
              const maxVal = monteCarlo.histogram[monteCarlo.histogram.length - 1].max;
              const pricePosPct = Math.max(
                0,
                Math.min(100, ((quote.price - minVal) / (maxVal - minVal)) * 100)
              );

              return (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Fair Value Distribution (at {(settings.hurdleRate * 100).toFixed(0)}% Hurdle)</span>
                    <span>Current Price: {formatCurrency(quote.price)}</span>
                  </div>
                  <div className="relative h-28 flex items-end gap-1 pt-4 px-1 border rounded-lg bg-muted/20">
                    {/* Current Price Pin */}
                    <div
                      className="absolute top-0 bottom-0 border-l-2 border-dashed border-foreground/70 z-10 pointer-events-none"
                      style={{ left: `${pricePosPct}%` }}
                    >
                      <span className="absolute top-0.5 -translate-x-1/2 bg-foreground text-background text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap">
                        Price {formatCurrency(quote.price)}
                      </span>
                    </div>

                    {monteCarlo.histogram.map((bin, idx) => {
                      const heightPct = (bin.count / maxCount) * 100;
                      const mid = (bin.min + bin.max) / 2;
                      const isAbovePrice = mid >= quote.price;
                      return (
                        <div
                          key={idx}
                          title={`${formatCurrency(bin.min)} – ${formatCurrency(bin.max)}: ${(bin.pct * 100).toFixed(1)}% of outcomes`}
                          className={cn(
                            "flex-1 rounded-t-sm transition-all",
                            isAbovePrice ? "bg-green-500/75" : "bg-red-400/65"
                          )}
                          style={{ height: `${Math.max(4, heightPct)}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>{formatCurrency(minVal)}</span>
                    <span>Median: {formatCurrency(monteCarlo.median)}</span>
                    <span>{formatCurrency(maxVal)}</span>
                  </div>
                </div>
              );
            })()}

            {/* Tornado Variance Attribution */}
            <div className="space-y-2 pt-2 border-t">
              <p className="text-xs font-semibold text-foreground">
                Sensitivity Driver (Which Assumption Dominates Your Outcome?)
              </p>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="bg-primary transition-all"
                  style={{
                    width: `${(monteCarlo.sensitivity.cagrVarianceShare * 100).toFixed(0)}%`,
                  }}
                />
                <div
                  className="bg-amber-500 transition-all"
                  style={{
                    width: `${(monteCarlo.sensitivity.peVarianceShare * 100).toFixed(0)}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>
                  <span className="inline-block w-2 h-2 rounded-full bg-primary mr-1.5" />
                  EPS Growth drives{" "}
                  <strong className="text-foreground">
                    {(monteCarlo.sensitivity.cagrVarianceShare * 100).toFixed(0)}%
                  </strong>{" "}
                  of variance
                </span>
                <span>
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1.5" />
                  Exit P/E drives{" "}
                  <strong className="text-foreground">
                    {(monteCarlo.sensitivity.peVarianceShare * 100).toFixed(0)}%
                  </strong>{" "}
                  of variance
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
