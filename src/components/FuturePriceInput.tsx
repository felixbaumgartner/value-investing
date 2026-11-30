import { useState, useEffect } from "react";
import { Info } from "lucide-react";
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
import { formatCurrency, formatPeRatio } from "@/utils/formatters";
import { computeMedian } from "@/utils/calculations";
import { PE_INPUT, PROJECTION_YEARS } from "@/constants/valuation";
import type { PeHistoryEntry } from "@/types/stock";

interface FuturePriceInputProps {
  futureEps: number;
  peHistory: PeHistoryEntry[];
  currentPe: number | null;
  expectedPe: number | null;
  futurePrice: number | null;
  horizonYears?: number;
  syncPeFromEarnings?: number | null;
  onPeChange: (pe: number) => void;
  title?: string;
}

export function FuturePriceInput({
  futureEps,
  peHistory,
  currentPe,
  expectedPe,
  futurePrice,
  horizonYears = PROJECTION_YEARS,
  syncPeFromEarnings,
  onPeChange,
  title = "Step 2: Set Your Expected P/E Ratio",
}: FuturePriceInputProps) {
  const clampPe = (value: number) =>
    Math.min(PE_INPUT.max, Math.max(PE_INPUT.min, value));

  const sliderValue =
    expectedPe !== null ? clampPe(expectedPe) : PE_INPUT.defaultValue;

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
    const clamped = clampPe(nextValue);
    setInputDraft(clamped.toFixed(1));
    onPeChange(clamped);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputDraft(raw);
    const val = parseFloat(raw);
    if (!Number.isNaN(val)) {
      onPeChange(clampPe(val));
    }
  };

  const handleInputBlur = () => {
    setIsFocused(false);
    setInputDraft(sliderValue.toFixed(1));
  };

  const applyPreset = (pe: number) => {
    const clamped = clampPe(Number(pe.toFixed(1)));
    setInputDraft(clamped.toFixed(1));
    onPeChange(clamped);
  };

  const peValues = peHistory.map((e) => e.peRatio);
  const avgPe =
    peValues.length > 0
      ? peValues.reduce((sum, v) => sum + v, 0) / peValues.length
      : null;
  const medianPe = computeMedian(peValues);
  const lowPe = peValues.length >= 2 ? Math.min(...peValues) : null;

  const presets: Array<{ label: string; value: number }> = [
    ...(syncPeFromEarnings != null
      ? [{ label: `Match Earnings (${formatPeRatio(syncPeFromEarnings)})`, value: syncPeFromEarnings }]
      : []),
    ...(medianPe != null
      ? [{ label: `Median (${formatPeRatio(medianPe)})`, value: medianPe }]
      : []),
    ...(lowPe != null
      ? [{ label: `Hist Low (${formatPeRatio(lowPe)})`, value: lowPe }]
      : []),
    ...(currentPe != null && currentPe > 0
      ? [{ label: `Current (${formatPeRatio(currentPe)})`, value: currentPe }]
      : []),
    { label: "15x Classic", value: 15 },
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">{title}</CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                Set the P/E ratio you expect the stock to trade at in{" "}
                {horizonYears} years. Buffettology compares historical average
                (or median) and historical low P/E for conservatism.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label className="text-sm text-muted-foreground">
            Expected P/E ratio in Year {horizonYears}
          </Label>
          <p className="text-xs text-muted-foreground">
            {currentPe != null && currentPe > 0 && (
              <>
                Current P/E:{" "}
                <span className="font-medium text-foreground">
                  {formatPeRatio(currentPe)}
                </span>
              </>
            )}
            {medianPe != null && (
              <>
                {currentPe != null && currentPe > 0 ? " | " : ""}
                Median P/E:{" "}
                <span className="font-medium text-foreground">
                  {formatPeRatio(medianPe)}
                </span>
              </>
            )}
            {avgPe != null && (
              <>
                {" | "}
                Avg P/E:{" "}
                <span className="font-medium text-foreground">
                  {formatPeRatio(avgPe)}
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
            {PE_INPUT.min}x
          </span>
          <Slider
            min={PE_INPUT.min}
            max={PE_INPUT.max}
            step={PE_INPUT.step}
            value={[sliderValue]}
            onValueChange={handleSliderChange}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground w-10 shrink-0">
            {PE_INPUT.max}x
          </span>
          <div className="flex items-center gap-1 w-24 shrink-0">
            <Input
              type="number"
              value={inputDraft}
              onFocus={() => setIsFocused(true)}
              onBlur={handleInputBlur}
              onChange={handleInputChange}
              className="h-9 text-right"
              min={PE_INPUT.min}
              max={PE_INPUT.max}
              step={PE_INPUT.step}
            />
            <span className="text-sm font-medium">x</span>
          </div>
        </div>

        {expectedPe !== null && futurePrice !== null && (
          <div className="rounded-lg bg-muted/50 p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                Future EPS (Year {horizonYears})
              </span>
              <span className="font-medium">{formatCurrency(futureEps)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Expected P/E</span>
              <span className="font-medium">{formatPeRatio(expectedPe)}</span>
            </div>
            <div className="border-t pt-2 flex justify-between">
              <span className="text-sm font-medium">
                Price/Share (Year {horizonYears})
              </span>
              <span className="font-bold text-primary">
                {formatCurrency(futurePrice)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(futureEps)} x {formatPeRatio(expectedPe)} ={" "}
              {formatCurrency(futurePrice)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
