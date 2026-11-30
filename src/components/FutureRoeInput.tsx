import { useState, useEffect } from "react";
import { Info, AlertTriangle } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { formatCurrency, formatPercent } from "@/utils/formatters";
import { checkBookValueConsistency } from "@/utils/advancedValuation";
import { PROJECTION_YEARS, ROE_INPUT } from "@/constants/valuation";
import type { RoeHistoryEntry } from "@/types/stock";

interface FutureRoeInputProps {
  futureBvps: number;
  roeHistory: RoeHistoryEntry[];
  expectedRoe: number | null;
  expectedBvpsCagr?: number | null;
  payoutRatio?: number | null;
  futureEpsFromBv: number | null;
  horizonYears?: number;
  onRoeChange: (roe: number) => void;
}

export function FutureRoeInput({
  futureBvps,
  roeHistory,
  expectedRoe,
  expectedBvpsCagr = null,
  payoutRatio,
  futureEpsFromBv,
  horizonYears = PROJECTION_YEARS,
  onRoeChange,
}: FutureRoeInputProps) {
  const clampRoe = (value: number) =>
    Math.min(ROE_INPUT.max, Math.max(ROE_INPUT.min, value));

  // expectedRoe is stored as decimal (e.g. 0.15 = 15%), slider works in percentage
  const sliderValue =
    expectedRoe !== null ? clampRoe(expectedRoe * 100) : 15;

  const [inputDraft, setInputDraft] = useState<string>(sliderValue.toFixed(1));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setInputDraft(sliderValue.toFixed(1));
    }
  }, [sliderValue, isFocused]);

  const handleSliderChange = (values: number[]) => {
    const nextValue = values[0];
    if (nextValue === undefined) return;
    const clamped = clampRoe(nextValue);
    setInputDraft(clamped.toFixed(1));
    onRoeChange(clamped / 100);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputDraft(raw);
    const val = parseFloat(raw);
    if (!Number.isNaN(val)) {
      onRoeChange(clampRoe(val) / 100);
    }
  };

  const handleInputBlur = () => {
    setIsFocused(false);
    setInputDraft(sliderValue.toFixed(1));
  };

  const applyPreset = (roeDecimal: number) => {
    const clamped = clampRoe(roeDecimal * 100);
    setInputDraft(clamped.toFixed(1));
    onRoeChange(clamped / 100);
  };

  const validRoe = roeHistory.filter((e) => e.roe !== null) as Array<{
    year: string;
    roe: number;
  }>;
  const avgRoe =
    validRoe.length > 0
      ? validRoe.reduce((sum, e) => sum + e.roe, 0) / validRoe.length
      : null;

  const consistency = checkBookValueConsistency({
    expectedBvpsCagr,
    expectedRoe,
    payoutRatio,
  });

  const presets: Array<{ label: string; value: number }> = [
    ...(avgRoe !== null && avgRoe > 0
      ? [{ label: `Avg ROE (${formatPercent(Math.min(0.6, avgRoe))})`, value: avgRoe }]
      : []),
    ...(validRoe.length > 0 && validRoe[0].roe > 0
      ? [
          {
            label: `Recent (${formatPercent(Math.min(0.6, validRoe[0].roe))})`,
            value: validRoe[0].roe,
          },
        ]
      : []),
    { label: "15% Buffett Benchmark", value: 0.15 },
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">
            Step 2: Set Your Expected ROE in Year {horizonYears}
          </CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                Set the Return on Equity you expect the company to achieve in
                Year {horizonYears}. This determines the projected EPS from book
                value.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label className="text-sm text-muted-foreground">
            Expected ROE in Year {horizonYears}
          </Label>
          <p className="text-xs text-muted-foreground">
            {avgRoe !== null && (
              <>
                Avg ROE:{" "}
                <span className="font-medium text-foreground">
                  {formatPercent(avgRoe)}
                </span>
              </>
            )}
            {validRoe.length > 0 && (
              <>
                {avgRoe !== null ? " | " : ""}
                Most recent:{" "}
                <span className="font-medium text-foreground">
                  {formatPercent(validRoe[0].roe)}
                </span>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {presets.map((p) => (
              <Button
                key={p.label}
                type="button"
                size="sm"
                variant="outline"
                className="h-6 text-[11px] px-2"
                onClick={() => applyPreset(p.value)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-10 text-right shrink-0">
            {ROE_INPUT.min}%
          </span>
          <Slider
            min={ROE_INPUT.min}
            max={ROE_INPUT.max}
            step={ROE_INPUT.step}
            value={[sliderValue]}
            onValueChange={handleSliderChange}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground w-10 shrink-0">
            {ROE_INPUT.max}%
          </span>
          <div className="flex items-center gap-1 w-24 shrink-0">
            <Input
              type="number"
              value={inputDraft}
              onFocus={() => setIsFocused(true)}
              onBlur={handleInputBlur}
              onChange={handleInputChange}
              className="h-9 text-right"
              min={ROE_INPUT.min}
              max={ROE_INPUT.max}
              step={ROE_INPUT.step}
            />
            <span className="text-sm font-medium">%</span>
          </div>
        </div>

        {/* Inline Buffettology Sustainable Growth Guardrail */}
        {consistency.isExceedingSustainable && consistency.message && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex gap-2 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p>{consistency.message}</p>
          </div>
        )}

        {expectedRoe !== null && futureEpsFromBv !== null && (
          <div className="rounded-lg bg-muted/50 p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                BVPS (Year {horizonYears})
              </span>
              <span className="font-medium">{formatCurrency(futureBvps)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Expected ROE</span>
              <span className="font-medium">{formatPercent(expectedRoe)}</span>
            </div>
            <div className="border-t pt-2 flex justify-between">
              <span className="text-sm font-medium">
                EPS (Year {horizonYears})
              </span>
              <span className="font-bold text-primary">
                {formatCurrency(futureEpsFromBv)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(futureBvps)} x {formatPercent(expectedRoe)} ={" "}
              {formatCurrency(futureEpsFromBv)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
