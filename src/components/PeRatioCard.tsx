import { Info } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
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
import { formatPeRatio } from "@/utils/formatters";
import { computeMedian } from "@/utils/calculations";
import type { PeHistoryEntry } from "@/types/stock";

interface PeRatioCardProps {
  currentPe: number | null;
  peHistory: PeHistoryEntry[];
}

export function PeRatioCard({ currentPe, peHistory }: PeRatioCardProps) {
  const peValues = peHistory.map((e) => e.peRatio);
  const avgPe =
    peValues.length > 0
      ? peValues.reduce((sum, v) => sum + v, 0) / peValues.length
      : null;
  const medianPe = computeMedian(peValues);
  const minPe = peValues.length > 0 ? Math.min(...peValues) : null;
  const maxPe = peValues.length > 0 ? Math.max(...peValues) : null;
  const hasOutliers = peValues.some((v) => v > 80);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">P/E Ratio History</CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                Price-to-Earnings ratio shows how much investors pay per dollar
                of earnings. Compare Median vs. Average P/E — a single
                recession-year spike can distort the average.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent>
        {currentPe != null && currentPe > 0 && (
          <div className="mb-4 flex items-baseline gap-2">
            <span className="text-sm text-muted-foreground">Current P/E:</span>
            <span className="text-lg font-bold">{formatPeRatio(currentPe)}</span>
          </div>
        )}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Year</TableHead>
              <TableHead className="text-right">P/E Ratio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {peHistory.map((entry) => (
              <TableRow key={entry.year}>
                <TableCell className="font-medium">{entry.year}</TableCell>
                <TableCell className="text-right">
                  <span
                    className={
                      entry.peRatio > 80 ? "text-amber-600 font-medium" : ""
                    }
                    title={
                      entry.peRatio > 80
                        ? "Outlier P/E (>80x) — may skew arithmetic average"
                        : undefined
                    }
                  >
                    {formatPeRatio(entry.peRatio)}
                    {entry.peRatio > 80 ? "*" : ""}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {avgPe != null && (
          <div className="mt-4 pt-3 border-t space-y-1.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-muted-foreground">
                  {peHistory.length}-Yr Median:
                </span>
                <span className="font-semibold text-primary">
                  {medianPe != null ? formatPeRatio(medianPe) : "N/A"}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-muted-foreground">Average:</span>
                <span className="font-semibold">{formatPeRatio(avgPe)}</span>
              </div>
            </div>
            {minPe != null && maxPe != null && peValues.length >= 2 && (
              <div className="text-xs text-muted-foreground flex items-center justify-between">
                <span>
                  Range: {formatPeRatio(minPe)} – {formatPeRatio(maxPe)}
                </span>
                {hasOutliers && (
                  <span className="text-amber-700">
                    *Outlier skews avg; prefer Median
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
