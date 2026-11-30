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
import { formatCurrency, formatPercent } from "@/utils/formatters";
import type { EpsCagr, EpsHistoryEntry } from "@/types/stock";

interface EpsGrowthCardProps {
  epsCagr: EpsCagr;
  epsHistory: EpsHistoryEntry[];
  currentEps?: number | null;
}

export function EpsGrowthCard({
  epsCagr,
  epsHistory,
  currentEps,
}: EpsGrowthCardProps) {
  const rows = [
    {
      label: "3-Year",
      cagr: epsCagr.threeYear,
      startEps: epsHistory[3]?.epsDiluted,
      endEps: epsHistory[0]?.epsDiluted,
    },
    {
      label: "5-Year",
      cagr: epsCagr.fiveYear,
      startEps: epsHistory[5]?.epsDiluted,
      endEps: epsHistory[0]?.epsDiluted,
    },
    {
      label: "7-Year",
      cagr: epsCagr.sevenYear,
      startEps: epsHistory[7]?.epsDiluted,
      endEps: epsHistory[0]?.epsDiluted,
    },
  ];

  // Chronological (oldest -> newest) points for inline trend sparkline
  const sparkPoints = [...epsHistory]
    .reverse()
    .map((e) => ({ year: e.year, val: e.epsDiluted }))
    .filter((p): p is { year: string; val: number } => p.val !== null && Number.isFinite(p.val));

  const latestAnnualEps = epsHistory[0]?.epsDiluted ?? null;
  const showTtmDiffNote =
    currentEps != null &&
    latestAnnualEps != null &&
    latestAnnualEps > 0 &&
    Math.abs(currentEps - latestAnnualEps) / latestAnnualEps > 0.15;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">EPS Growth (CAGR)</CardTitle>
          <Tooltip>
            <TooltipTrigger>
              <Info className="h-4 w-4 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              <p>
                Compound Annual Growth Rate of Diluted Earnings Per Share over
                3, 5, and 7 year periods. Buffettology looks for steady,
                upward-sloping EPS with no negative years.
              </p>
            </TooltipContent>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Period</TableHead>
              <TableHead className="text-right">Start EPS</TableHead>
              <TableHead className="text-right">End EPS</TableHead>
              <TableHead className="text-right">CAGR</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label}>
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell className="text-right">
                  {row.startEps != null ? formatCurrency(row.startEps) : "N/A"}
                </TableCell>
                <TableCell className="text-right">
                  {row.endEps != null ? formatCurrency(row.endEps) : "N/A"}
                </TableCell>
                <TableCell className="text-right">
                  {row.cagr != null ? (
                    <span
                      className={
                        row.cagr >= 0
                          ? "text-green-600 font-semibold"
                          : "text-red-600 font-semibold"
                      }
                    >
                      {formatPercent(row.cagr)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">N/A</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {epsHistory.length > 0 && (
          <div className="mt-4 pt-3 border-t space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                Annual EPS
              </p>
              {sparkPoints.length >= 3 && (() => {
                const W = 120;
                const H = 26;
                const pad = 3;
                const min = Math.min(...sparkPoints.map((p) => p.val));
                const max = Math.max(...sparkPoints.map((p) => p.val));
                const span = Math.max(0.01, max - min);
                const coords = sparkPoints.map((p, idx) => {
                  const x =
                    pad + (idx / (sparkPoints.length - 1)) * (W - pad * 2);
                  const y = H - pad - ((p.val - min) / span) * (H - pad * 2);
                  return { x, y, val: p.val };
                });
                const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
                const trendingUp =
                  sparkPoints[sparkPoints.length - 1].val >= sparkPoints[0].val;

                return (
                  <svg
                    width={W}
                    height={H}
                    viewBox={`0 0 ${W} ${H}`}
                    className="overflow-visible"
                    aria-label="Annual EPS trend sparkline"
                  >
                    <polyline
                      fill="none"
                      stroke={trendingUp ? "#16a34a" : "#dc2626"}
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polyline}
                    />
                    {coords.map((c, idx) => (
                      <circle
                        key={idx}
                        cx={c.x}
                        cy={c.y}
                        r="2"
                        fill={c.val < 0 ? "#dc2626" : trendingUp ? "#16a34a" : "#dc2626"}
                      />
                    ))}
                  </svg>
                );
              })()}
            </div>

            <div className="grid grid-cols-4 gap-2 text-xs">
              {epsHistory.map((entry) => (
                <div key={entry.year} className="text-center">
                  <div className="text-muted-foreground">{entry.year}</div>
                  <div
                    className={
                      entry.epsDiluted != null && entry.epsDiluted < 0
                        ? "font-medium text-red-600"
                        : "font-medium"
                    }
                  >
                    {entry.epsDiluted != null
                      ? formatCurrency(entry.epsDiluted)
                      : "N/A"}
                  </div>
                </div>
              ))}
            </div>

            {showTtmDiffNote && currentEps != null && latestAnnualEps != null && (
              <p className="text-[11px] text-muted-foreground pt-1">
                Note: Step 1 starts from TTM EPS ({formatCurrency(currentEps)}),
                which differs from FY {epsHistory[0].year} ({formatCurrency(latestAnnualEps)}).
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
