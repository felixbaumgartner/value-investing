import { useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowRight,
  Trash2,
  Star,
  RefreshCw,
  Download,
  Upload,
  ArrowUpDown,
} from "lucide-react";
import { formatCurrency, formatSignedPercent } from "@/utils/formatters";
import { getVerdict, verdictConfig } from "@/utils/calculations";
import { cn } from "@/lib/utils";
import type { WatchlistItem } from "@/types/stock";

interface WatchlistPanelProps {
  items: WatchlistItem[];
  isRefreshingPrices?: boolean;
  onRefreshPrices?: () => void;
  onExportJson?: () => string;
  onImportJson?: (raw: string) => { imported: number; error?: string };
  onLoad: (item: WatchlistItem) => void;
  onRemove: (ticker: string) => void;
}

function VerdictBadge({ price, npv }: { price: number; npv: number | null }) {
  if (npv === null) return <span className="text-muted-foreground">--</span>;
  const verdict = getVerdict(price, npv);
  const config = verdictConfig[verdict];
  return (
    <Badge variant="outline" className={cn("text-xs", config.className)}>
      {config.label.replace("Potentially ", "")}
    </Badge>
  );
}

export function WatchlistPanel({
  items,
  isRefreshingPrices = false,
  onRefreshPrices,
  onExportJson,
  onImportJson,
  onLoad,
  onRemove,
}: WatchlistPanelProps) {
  const [sortBy, setSortBy] = useState<"saved" | "upside">("upside");
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const bestNpv = (item: WatchlistItem) =>
    item.results.npvAt10Earnings ??
    item.results.npvAt10BookValue ??
    item.results.npvAtHurdleFcf ??
    null;

  const activePrice = (item: WatchlistItem) =>
    item.livePrice != null && item.livePrice > 0
      ? item.livePrice
      : item.priceAtSave;

  const upsidePct = (item: WatchlistItem): number | null => {
    const npv = bestNpv(item);
    const price = activePrice(item);
    if (npv === null || price <= 0) return null;
    return (npv - price) / price;
  };

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === "upside") {
      copy.sort((a, b) => {
        const ua = upsidePct(a) ?? -Infinity;
        const ub = upsidePct(b) ?? -Infinity;
        return ub - ua;
      });
    }
    return copy;
  }, [items, sortBy]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleExport = () => {
    if (!onExportJson) return;
    const blob = new Blob([onExportJson()], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `value-investing-watchlist-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportJson) return;
    const text = await file.text();
    const res = onImportJson(text);
    setImportFeedback(
      res.error
        ? res.error
        : `Imported ${res.imported} stock${res.imported === 1 ? "" : "s"}.`
    );
    setTimeout(() => setImportFeedback(null), 3500);
    e.target.value = "";
  };

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center py-6 text-muted-foreground space-y-2">
            <Star className="h-8 w-8 mx-auto opacity-30" />
            <p>No stocks saved yet.</p>
            <p className="text-sm">Analyze a stock and click Save to build your Opportunity Radar.</p>
            {onImportJson && (
              <div className="pt-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportFile}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  Import Watchlist JSON
                </Button>
                {importFeedback && (
                  <p className="text-xs mt-2 text-foreground">{importFeedback}</p>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-lg">Watchlist &amp; Opportunity Radar</CardTitle>
            <p className="text-xs text-muted-foreground">
              Ranked by Margin of Safety vs. live market price
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() =>
                setSortBy((prev) => (prev === "upside" ? "saved" : "upside"))
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5 mr-1" />
              {sortBy === "upside" ? "Best Upside" : "Saved Order"}
            </Button>

            {onRefreshPrices && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={isRefreshingPrices}
                onClick={onRefreshPrices}
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5 mr-1",
                    isRefreshingPrices && "animate-spin"
                  )}
                />
                {isRefreshingPrices ? "Refreshing..." : "Live Prices"}
              </Button>
            )}

            {onExportJson && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs"
                onClick={handleExport}
                title="Backup watchlist to JSON"
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
            )}

            {onImportJson && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportFile}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 text-xs"
                  onClick={() => fileInputRef.current?.click()}
                  title="Restore watchlist from JSON"
                >
                  <Upload className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>
        {importFeedback && (
          <p className="text-xs text-primary mt-1">{importFeedback}</p>
        )}
      </CardHeader>
      <CardContent>
        {/* Desktop table */}
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stock</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">NPV (Earnings)</TableHead>
                <TableHead className="text-right">NPV (Book Value)</TableHead>
                <TableHead className="text-right">Upside / MoS</TableHead>
                <TableHead className="text-center">Verdict</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedItems.map((item) => {
                const live = activePrice(item);
                const driftSinceSave =
                  item.livePrice != null &&
                  item.priceAtSave > 0 &&
                  Math.abs(item.livePrice - item.priceAtSave) > 0.01
                    ? (item.livePrice - item.priceAtSave) / item.priceAtSave
                    : null;
                const up = upsidePct(item);

                return (
                  <TableRow key={item.ticker}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold">{item.ticker}</span>
                        {item.thesis?.thesis && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            Thesis
                          </Badge>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {item.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="font-medium">{formatCurrency(live)}</div>
                      {driftSinceSave !== null && (
                        <div
                          className={cn(
                            "text-[11px]",
                            driftSinceSave < 0 ? "text-green-600" : "text-muted-foreground"
                          )}
                          title={`Saved at ${formatCurrency(item.priceAtSave)}`}
                        >
                          {formatSignedPercent(driftSinceSave)} since save
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.results.npvAt10Earnings !== null
                        ? formatCurrency(item.results.npvAt10Earnings)
                        : "--"}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.results.npvAt10BookValue !== null
                        ? formatCurrency(item.results.npvAt10BookValue)
                        : "--"}
                    </TableCell>
                    <TableCell className="text-right">
                      {up !== null ? (
                        <span
                          className={cn(
                            "font-semibold text-xs",
                            up >= 0.15
                              ? "text-green-600"
                              : up <= -0.15
                                ? "text-red-600"
                                : "text-amber-600"
                          )}
                        >
                          {formatSignedPercent(up)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">--</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <VerdictBadge price={live} npv={bestNpv(item)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={() => onLoad(item)}>
                          <ArrowRight className="h-3.5 w-3.5 mr-1" />
                          Load
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => onRemove(item.ticker)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Mobile cards */}
        <div className="md:hidden space-y-3">
          {sortedItems.map((item) => {
            const live = activePrice(item);
            const up = upsidePct(item);
            return (
              <div
                key={item.ticker}
                className="flex items-center justify-between p-3 rounded-lg border"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{item.ticker}</span>
                    <VerdictBadge price={live} npv={bestNpv(item)} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formatCurrency(live)}
                    {up !== null && (
                      <span
                        className={cn(
                          "ml-2 font-medium",
                          up >= 0 ? "text-green-600" : "text-red-600"
                        )}
                      >
                        ({formatSignedPercent(up)})
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => onLoad(item)}>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => onRemove(item.ticker)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
