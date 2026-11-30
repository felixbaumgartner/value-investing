import { Card, CardContent } from "@/components/ui/card";
import { computeJustifiedPb } from "@/utils/calculations";
import { PROJECTION_YEARS } from "@/constants/valuation";

interface BookValueInsightsProps {
  currentPrice: number;
  currentBvps: number;
  futureBvps: number;
  futurePriceFromBv: number;
  expectedRoe?: number | null;
  expectedBvpsCagr?: number | null;
  horizonYears?: number;
}

function formatPbRatio(value: number): string {
  if (!Number.isFinite(value)) return "N/A";
  return `${value.toFixed(2)}x`;
}

export function BookValueInsights({
  currentPrice,
  currentBvps,
  futureBvps,
  futurePriceFromBv,
  expectedRoe,
  expectedBvpsCagr,
  horizonYears = PROJECTION_YEARS,
}: BookValueInsightsProps) {
  const currentPb = currentBvps > 0 ? currentPrice / currentBvps : null;
  const impliedPb = futureBvps > 0 ? futurePriceFromBv / futureBvps : null;
  const justifiedPb =
    expectedRoe != null && expectedBvpsCagr != null
      ? computeJustifiedPb(expectedRoe, Math.min(expectedBvpsCagr, 0.08), 0.1)
      : null;

  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-sm font-medium mb-3">Price-to-Book Insight</p>
        <div
          className={
            justifiedPb != null
              ? "grid grid-cols-3 gap-4 text-center"
              : "grid grid-cols-2 gap-4 text-center"
          }
        >
          <div>
            <p className="text-sm text-muted-foreground">Current P/B</p>
            <p className="text-lg font-bold">
              {currentPb != null ? formatPbRatio(currentPb) : "N/A"}
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">
              Implied P/B (Year {horizonYears})
            </p>
            <p className="text-lg font-bold">
              {impliedPb != null ? formatPbRatio(impliedPb) : "N/A"}
            </p>
          </div>
          {justifiedPb != null && (
            <div>
              <p className="text-sm text-muted-foreground">
                Justified P/B (10%)
              </p>
              <p className="text-lg font-bold text-primary">
                {formatPbRatio(justifiedPb)}
              </p>
            </div>
          )}
        </div>
        {currentPb != null && impliedPb != null && (
          <p className="text-xs text-muted-foreground mt-3 text-center">
            {impliedPb > currentPb * 1.5
              ? `Your assumptions imply a much higher P/B in Year ${horizonYears} than today — verify that the expected P/E and ROE are realistic.`
              : impliedPb < currentPb * 0.5
                ? `Your assumptions imply a much lower P/B in Year ${horizonYears} than today — the stock may currently be priced for higher growth.`
                : `The implied P/B in Year ${horizonYears} is reasonably consistent with the current P/B ratio.`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
