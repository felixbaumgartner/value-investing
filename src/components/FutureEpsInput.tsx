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
import { canCompoundBaseline } from "@/utils/calculations";
import { EPS_CAGR_INPUT, PROJECTION_YEARS } from "@/constants/valuation";
import type { EpsCagr } from "@/types/stock";

interface FutureEpsInputProps {
  currentEps: number;
  epsCagr: EpsCagr;
  expectedCagr: number | null;
  futureEps: number | null;
  horizonYears?: number;
  onCagrChange: (cagr: number) => void;
}

export function FutureEpsInput({
  currentEps,
  epsCagr,
  expectedCagr,
  futureEps,
  horizonYears = PROJECTION_YEARS,
  onCagrChange,
}: FutureEpsInputProps) {
  const clampPercent = (value: number) =>
    Math.min(EPS_CAGR_INPUT.max, Math.max(EPS_CAGR_INPUT.min, value));

  const sliderValue =
    expectedCagr !== null ? clampPercent(expectedCagr * 100) : 0;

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
    const clamped = clampPercent(nextValue);
    setInputDraft(clamped.toFixed(1));
    onCagrChange(clamped / 100);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setInputDraft(raw);
    const val = parseFloat(raw);
    if (!Number.isNaN(val)) {
      onCagrChange(clampPercent(val) / 100);
    }
  };

  const handleInputBlur = () => {
    setIsFocused(false);
    setInputDraft(sliderValue.toFixed(1));
  };

  const applyPreset = (cagrDecimal: number) => {
    const clamped = clampPercent(cagrDecimal * 100);
    setInputDraft(clamped.toFixed(1));
    onCagrChange(clamped / 100);
  };

  const hintEntry =
    epsCagr.threeYear !== null
      ? { label: "3-yr", value: epsCagr.threeYear }
      : epsCagr.fiveYear !== null
        ? { label: "5-yr", value: epsCagr.fiveYear }
        : epsCagr.sevenYear !== null
          ? { label: "7-yr", value: epsCagr.sevenYear }
          : null;

  const presets = [
    ...(epsCagr.threeYear !== null
      ? [{ label: `3Y (${formatPercent(epsCagr.threeYear)})`, value: epsCagr.threeYear }]
      : []),
    ...(epsCagr.fiveYear !== null
      ? [{ label: `5Y (${formatPercent(epsCagr.fiveYear)})`, value: epsCagr.fiveYear }]
      : []),
    ...(epsCagr.sevenYear !== null
      ? [{ label: `7Y (${formatPercent(epsCagr.sevenYear)})`, value: epsCagr.sevenYear }]
      : []),
  ];

  // Guard negative/zero baseline EPS so we never compound losses deeper
  if (!canCompoundBaseline(currentEps)) {
    return (
      <Card className="border-amber-200 bg-amber-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2 text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Step 1: Negative or Zero Current EPS ({formatCurrency(currentEps)})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-amber-800 leading-relaxed">
            Buffettology&apos;s EPS compounding formula requires positive
            starting earnings (compounding a negative EPS mathematically deepens
            the loss). Use <strong>Reverse &amp; Scenarios</strong> with the{" "}
            <strong>5Y Avg EPS</strong> toggle, or evaluate via{" "}
            <strong>Book Value</strong> / <strong>Owner FCF &amp; EPV</strong>.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">
            Step 1: Set Your Expected EPS Growth
          </CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                Based on the historical CAGR above, set what you believe the EPS
                growth rate will be over the next {horizonYears} years.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label className="text-sm text-muted-foreground">
            Expected EPS CAGR for next {horizonYears} years
          </Label>
          {hintEntry !== null && (
            <p className="text-xs text-muted-foreground">
              Hint: Historical {hintEntry.label} CAGR was{" "}
              <span className="font-medium text-foreground">
                {formatPercent(hintEntry.value)}
              </span>
            </p>
          )}
          {presets.length > 0 && (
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
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground w-10 text-right shrink-0">
            {EPS_CAGR_INPUT.min}%
          </span>
          <Slider
            min={EPS_CAGR_INPUT.min}
            max={EPS_CAGR_INPUT.max}
            step={EPS_CAGR_INPUT.step}
            value={[sliderValue]}
            onValueChange={handleSliderChange}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground w-10 shrink-0">
            {EPS_CAGR_INPUT.max}%
          </span>
          <div className="flex items-center gap-1 w-24 shrink-0">
            <Input
              type="number"
              value={inputDraft}
              onFocus={() => setIsFocused(true)}
              onBlur={handleInputBlur}
              onChange={handleInputChange}
              className="h-9 text-right"
              min={EPS_CAGR_INPUT.min}
              max={EPS_CAGR_INPUT.max}
              step={EPS_CAGR_INPUT.step}
            />
            <span className="text-sm font-medium">%</span>
          </div>
        </div>

        {expectedCagr !== null && futureEps !== null && (
          <div className="rounded-lg bg-muted/50 p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Current EPS</span>
              <span className="font-medium">{formatCurrency(currentEps)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Expected CAGR</span>
              <span className="font-medium">{formatPercent(expectedCagr)}</span>
            </div>
            <div className="border-t pt-2 flex justify-between">
              <span className="text-sm font-medium">
                Future EPS (Year {horizonYears})
              </span>
              <span className="font-bold text-primary">
                {formatCurrency(futureEps)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(currentEps)} x (1 + {formatPercent(expectedCagr)})
              <sup>{horizonYears}</sup> = {formatCurrency(futureEps)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
