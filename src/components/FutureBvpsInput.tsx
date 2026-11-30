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
import { BVPS_CAGR_INPUT, PROJECTION_YEARS } from "@/constants/valuation";
import type { EpsCagr, RoeHistoryEntry } from "@/types/stock";

interface FutureBvpsInputProps {
  currentBvps: number;
  bvpsCagr: EpsCagr;
  roeHistory?: RoeHistoryEntry[];
  payoutRatio?: number | null;
  expectedBvpsCagr: number | null;
  futureBvps: number | null;
  horizonYears?: number;
  onCagrChange: (cagr: number) => void;
}

export function FutureBvpsInput({
  currentBvps,
  bvpsCagr,
  roeHistory = [],
  payoutRatio,
  expectedBvpsCagr,
  futureBvps,
  horizonYears = PROJECTION_YEARS,
  onCagrChange,
}: FutureBvpsInputProps) {
  const clampPercent = (value: number) =>
    Math.min(BVPS_CAGR_INPUT.max, Math.max(BVPS_CAGR_INPUT.min, value));

  const sliderValue =
    expectedBvpsCagr !== null ? clampPercent(expectedBvpsCagr * 100) : 0;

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
    bvpsCagr.threeYear !== null
      ? { label: "3-yr", value: bvpsCagr.threeYear }
      : bvpsCagr.fiveYear !== null
        ? { label: "5-yr", value: bvpsCagr.fiveYear }
        : bvpsCagr.sevenYear !== null
          ? { label: "7-yr", value: bvpsCagr.sevenYear }
          : null;

  // Buffettology Ch. 26 internal compounding rate: Avg ROE * (1 - Payout Ratio)
  const validRoes = roeHistory
    .map((e) => e.roe)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0 && v <= 0.6);
  const avgRoe =
    validRoes.length > 0
      ? validRoes.reduce((s, v) => s + v, 0) / validRoes.length
      : null;
  const effectivePayout =
    payoutRatio != null && Number.isFinite(payoutRatio)
      ? Math.max(0, Math.min(1, payoutRatio))
      : 0;
  const retentionRatio = 1 - effectivePayout;
  const buffettologyImpliedGrowth =
    avgRoe !== null ? avgRoe * retentionRatio : null;

  const presets: Array<{ label: string; value: number; highlight?: boolean }> = [
    ...(buffettologyImpliedGrowth !== null
      ? [
          {
            label: `ROE × Retention (${formatPercent(buffettologyImpliedGrowth)})`,
            value: buffettologyImpliedGrowth,
            highlight: true,
          },
        ]
      : []),
    ...(bvpsCagr.threeYear !== null
      ? [{ label: `3Y (${formatPercent(bvpsCagr.threeYear)})`, value: bvpsCagr.threeYear }]
      : []),
    ...(bvpsCagr.fiveYear !== null
      ? [{ label: `5Y (${formatPercent(bvpsCagr.fiveYear)})`, value: bvpsCagr.fiveYear }]
      : []),
    ...(bvpsCagr.sevenYear !== null
      ? [{ label: `7Y (${formatPercent(bvpsCagr.sevenYear)})`, value: bvpsCagr.sevenYear }]
      : []),
  ];

  // Guard negative/zero BVPS
  if (!canCompoundBaseline(currentBvps)) {
    return (
      <Card className="border-amber-200 bg-amber-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2 text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Step 1: Negative or Zero Book Value ({formatCurrency(currentBvps)})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-amber-800 leading-relaxed">
            Book Value compounding requires positive shareholders&apos; equity
            per share. Heavy share buybacks or accumulated losses can push BVPS
            below zero — use <strong>Earnings Valuation</strong> or{" "}
            <strong>Owner FCF &amp; EPV</strong> instead.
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
            Step 1: Set Your Expected BVPS Growth
          </CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                In Buffettology, book value compounds internally at ROE ×
                Retention Ratio (1 − Payout). You can use that implied rate or
                override it using historical BVPS CAGR over the next{" "}
                {horizonYears} years.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label className="text-sm text-muted-foreground">
            Expected BVPS CAGR for next {horizonYears} years
          </Label>
          <p className="text-xs text-muted-foreground">
            {hintEntry !== null && (
              <>
                Historical {hintEntry.label} CAGR:{" "}
                <span className="font-medium text-foreground">
                  {formatPercent(hintEntry.value)}
                </span>
              </>
            )}
            {buffettologyImpliedGrowth !== null && (
              <>
                {hintEntry !== null ? " | " : ""}
                Buffettology (ROE × {formatPercent(retentionRatio)} retained):{" "}
                <span className="font-medium text-primary">
                  {formatPercent(buffettologyImpliedGrowth)}
                </span>
              </>
            )}
          </p>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {presets.map((p) => (
                <Button
                  key={p.label}
                  type="button"
                  size="sm"
                  variant={p.highlight ? "secondary" : "outline"}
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
            {BVPS_CAGR_INPUT.min}%
          </span>
          <Slider
            min={BVPS_CAGR_INPUT.min}
            max={BVPS_CAGR_INPUT.max}
            step={BVPS_CAGR_INPUT.step}
            value={[sliderValue]}
            onValueChange={handleSliderChange}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground w-10 shrink-0">
            {BVPS_CAGR_INPUT.max}%
          </span>
          <div className="flex items-center gap-1 w-24 shrink-0">
            <Input
              type="number"
              value={inputDraft}
              onFocus={() => setIsFocused(true)}
              onBlur={handleInputBlur}
              onChange={handleInputChange}
              className="h-9 text-right"
              min={BVPS_CAGR_INPUT.min}
              max={BVPS_CAGR_INPUT.max}
              step={BVPS_CAGR_INPUT.step}
            />
            <span className="text-sm font-medium">%</span>
          </div>
        </div>

        {expectedBvpsCagr !== null && futureBvps !== null && (
          <div className="rounded-lg bg-muted/50 p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Current BVPS</span>
              <span className="font-medium">{formatCurrency(currentBvps)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Expected CAGR</span>
              <span className="font-medium">
                {formatPercent(expectedBvpsCagr)}
              </span>
            </div>
            <div className="border-t pt-2 flex justify-between">
              <span className="text-sm font-medium">
                BVPS (Year {horizonYears})
              </span>
              <span className="font-bold text-primary">
                {formatCurrency(futureBvps)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(currentBvps)} x (1 +{" "}
              {formatPercent(expectedBvpsCagr)})
              <sup>{horizonYears}</sup> = {formatCurrency(futureBvps)}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
