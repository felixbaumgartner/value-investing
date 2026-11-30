import { useState, useEffect, useRef } from "react";
import { useStockData } from "@/hooks/useStockData";
import { useWatchlist } from "@/hooks/useWatchlist";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { TickerSearch } from "@/components/TickerSearch";
import { StockOverview } from "@/components/StockOverview";
import { WatchlistPanel } from "@/components/WatchlistPanel";
import { EpsGrowthCard } from "@/components/EpsGrowthCard";
import { PeRatioCard } from "@/components/PeRatioCard";
import { FutureEpsInput } from "@/components/FutureEpsInput";
import { FuturePriceInput } from "@/components/FuturePriceInput";
import { NpvTable } from "@/components/NpvTable";
import { ValuationSummary } from "@/components/ValuationSummary";
import { BvpsGrowthCard } from "@/components/BvpsGrowthCard";
import { RoeHistoryCard } from "@/components/RoeHistoryCard";
import { FutureBvpsInput } from "@/components/FutureBvpsInput";
import { FutureRoeInput } from "@/components/FutureRoeInput";
import { DebtEquityCard } from "@/components/DebtEquityCard";
import { CrossMethodComparison } from "@/components/CrossMethodComparison";
import { BookValueInsights } from "@/components/BookValueInsights";
import { BuffettologyToolbar } from "@/components/BuffettologyToolbar";
import { ReverseScenariosTab } from "@/components/tabs/ReverseScenariosTab";
import { OwnerEarningsEpvTab } from "@/components/tabs/OwnerEarningsEpvTab";
import { QualityPeersTab } from "@/components/tabs/QualityPeersTab";
import { ThesisExportTab } from "@/components/tabs/ThesisExportTab";
import { decodeValuationFromSearchParams } from "@/utils/advancedValuation";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Star } from "lucide-react";
import type { WatchlistItem, WatchlistThesis } from "@/types/stock";

export default function Index() {
  const {
    status,
    error,
    quote,
    epsHistory,
    peHistory,
    epsCagr,
    currentEps,
    currentPe,
    buffettologyHorizon,
    setBuffettologyHorizon,
    buffettologyIncludeDividends,
    setBuffettologyIncludeDividends,
    epsPredictability,
    earningsCumulativeDividends,
    bvCumulativeDividends,
    buffettologyDividendPerShare,
    expectedCagr,
    expectedPe,
    futureEps,
    futurePrice,
    npvResults,
    // Book Value tab
    bvpsHistory,
    bvpsCagr,
    roeHistory,
    debtEquityHistory,
    currentBvps,
    currentRoe,
    expectedBvpsCagr,
    expectedRoe,
    expectedPeBv,
    futureBvps,
    futureEpsFromBv,
    futurePriceFromBv,
    npvResultsBv,
    // New additive tabs
    settings,
    updateSettings,
    quality,
    diagnostics,
    effectiveAdvancedBaseEps,
    expectedFcfCagr,
    expectedPfcf,
    sbcHaircut,
    adjustedBaseFcf,
    futureFcf,
    futurePriceFromFcf,
    npvResultsFcf,
    fetchStock,
    setExpectedCagr,
    setExpectedPe,
    setExpectedBvpsCagr,
    setExpectedRoe,
    setExpectedPeBv,
    setExpectedFcfCagr,
    setExpectedPfcf,
    setSbcHaircut,
    reset,
  } = useStockData();

  const watchlist = useWatchlist();
  const [showWatchlist, setShowWatchlist] = useState(false);
  const hydratedFromUrlRef = useRef(false);

  // Hydrate shared valuation link (?t=AAPL&cagr=...) once on initial load
  useEffect(() => {
    if (hydratedFromUrlRef.current) return;
    hydratedFromUrlRef.current = true;
    const shared = decodeValuationFromSearchParams(window.location.search);
    if (shared) {
      fetchStock(shared.ticker, shared.assumptions);
    }
  }, [fetchStock]);

  const isLoaded = status === "loaded";
  const isLoading = status === "loading";

  const bothMethodsComplete =
    npvResults.length > 0 && npvResultsBv.length > 0;

  const currentAssumptions = {
    expectedCagr,
    expectedPe,
    expectedBvpsCagr,
    expectedRoe,
    expectedPeBv,
    expectedFcfCagr,
    expectedPfcf,
    sbcHaircut,
    horizonYears: settings.horizonYears,
    hurdleRate: settings.hurdleRate,
    marginOfSafety: settings.marginOfSafety,
    includeDividends: settings.includeDividends,
  };

  const buildWatchlistItem = (thesisOverride?: WatchlistThesis): WatchlistItem | null => {
    if (!quote) return null;
    const npvAt10Earnings = npvResults.find((r) => r.discountRate === 0.1)?.npv ?? null;
    const npvAt10BookValue = npvResultsBv.find((r) => r.discountRate === 0.1)?.npv ?? null;
    const npvAtHurdleFcf =
      npvResultsFcf.find((r) => Math.abs(r.discountRate - settings.hurdleRate) < 0.001)?.npv ??
      null;
    const now = new Date().toISOString();

    return {
      ticker: quote.symbol,
      name: quote.name,
      priceAtSave: quote.price,
      epsAtSave: quote.eps,
      roeAtSave: currentRoe,
      assumptions: currentAssumptions,
      results: {
        futurePrice,
        npvAt10Earnings,
        futurePriceFromBv,
        npvAt10BookValue,
        npvAtHurdleFcf,
      },
      savedAt: now,
      ...(thesisOverride ? { thesis: thesisOverride } : {}),
    };
  };

  const handleSaveToWatchlist = () => {
    const item = buildWatchlistItem();
    if (item) watchlist.addOrUpdate(item);
  };

  const handleSaveSnapshotWithThesis = (thesis: WatchlistThesis) => {
    const item = buildWatchlistItem(thesis);
    if (item) watchlist.addOrUpdate(item);
  };

  const handleLoadFromWatchlist = (item: WatchlistItem) => {
    fetchStock(item.ticker, item.assumptions);
    setShowWatchlist(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-8 space-y-6">
        {/* Ticker Search + Watchlist toggle */}
        <div className="flex gap-2 items-start">
          <div className="flex-1">
            <TickerSearch
              status={status}
              error={error}
              onSearch={fetchStock}
              onReset={reset}
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setShowWatchlist(!showWatchlist)}
            className="relative shrink-0 mt-0"
          >
            <Star className="h-4 w-4" fill={showWatchlist ? "currentColor" : "none"} />
            {watchlist.items.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-primary text-primary-foreground text-[10px] rounded-full h-4 w-4 flex items-center justify-center">
                {watchlist.items.length}
              </span>
            )}
          </Button>
        </div>

        {/* Watchlist Panel */}
        {showWatchlist && (
          <WatchlistPanel
            items={watchlist.items}
            isRefreshingPrices={watchlist.isRefreshingPrices}
            onRefreshPrices={watchlist.refreshLivePrices}
            onExportJson={watchlist.exportJson}
            onImportJson={watchlist.importJson}
            onLoad={handleLoadFromWatchlist}
            onRemove={watchlist.remove}
          />
        )}

        {/* Loading skeletons */}
        {isLoading && (
          <div className="space-y-6 animate-fade-in">
            <Skeleton className="h-40 w-full" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Skeleton className="h-56" />
              <Skeleton className="h-56" />
            </div>
          </div>
        )}

        {/* Stock Overview — shared across all tabs */}
        {isLoaded && quote && (
          <div className="animate-fade-in">
            <StockOverview
              quote={quote}
              currentBvps={currentBvps}
              currentRoe={currentRoe}
              isInWatchlist={watchlist.isInWatchlist(quote.symbol)}
              onSaveToWatchlist={handleSaveToWatchlist}
            />
          </div>
        )}

        {/* Valuation Tabs (Existing 2 tabs untouched + 4 new additive tabs) */}
        {isLoaded && quote && (
          <Tabs defaultValue="earnings" className="animate-fade-in">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 h-auto gap-1 p-1">
              <TabsTrigger value="earnings" className="text-xs sm:text-sm py-2">
                Earnings Valuation
              </TabsTrigger>
              <TabsTrigger value="bookvalue" className="text-xs sm:text-sm py-2">
                Book Value
              </TabsTrigger>
              <TabsTrigger value="reverse" className="text-xs sm:text-sm py-2">
                Reverse &amp; Scenarios
              </TabsTrigger>
              <TabsTrigger value="ownerearnings" className="text-xs sm:text-sm py-2">
                Owner FCF &amp; EPV
              </TabsTrigger>
              <TabsTrigger value="quality" className="text-xs sm:text-sm py-2">
                Quality &amp; Peers
              </TabsTrigger>
              <TabsTrigger value="thesis" className="text-xs sm:text-sm py-2">
                Thesis &amp; Export
              </TabsTrigger>
            </TabsList>

            {/* ── Tab 1: Earnings (EPS & P/E) Valuation (Buffettology) ── */}
            <TabsContent value="earnings" className="space-y-6">
              <BuffettologyToolbar
                mode="earnings"
                horizonYears={buffettologyHorizon}
                onHorizonChange={setBuffettologyHorizon}
                includeDividends={buffettologyIncludeDividends}
                onIncludeDividendsChange={setBuffettologyIncludeDividends}
                quote={quote}
                epsPredictability={epsPredictability}
              />

              {/* EPS Growth + P/E History side by side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <EpsGrowthCard
                  epsCagr={epsCagr}
                  epsHistory={epsHistory}
                  currentEps={currentEps}
                />
                <PeRatioCard currentPe={currentPe} peHistory={peHistory} />
              </div>

              {/* User Input Section */}
              {currentEps !== null && (
                <>
                  <Separator />
                  <FutureEpsInput
                    currentEps={currentEps}
                    epsCagr={epsCagr}
                    expectedCagr={expectedCagr}
                    futureEps={futureEps}
                    horizonYears={buffettologyHorizon}
                    onCagrChange={setExpectedCagr}
                  />
                </>
              )}

              {/* Future Price Input — visible after CAGR is set */}
              {futureEps !== null && (
                <FuturePriceInput
                  futureEps={futureEps}
                  peHistory={peHistory}
                  currentPe={currentPe}
                  expectedPe={expectedPe}
                  futurePrice={futurePrice}
                  horizonYears={buffettologyHorizon}
                  onPeChange={setExpectedPe}
                />
              )}

              {/* NPV Table — visible after future price is calculated */}
              {futurePrice !== null && quote && npvResults.length > 0 && (
                <>
                  <Separator />
                  <NpvTable
                    futurePrice={futurePrice}
                    currentPrice={quote.price}
                    npvResults={npvResults}
                    horizonYears={buffettologyHorizon}
                    cumulativeDividends={earningsCumulativeDividends}
                  />
                  <ValuationSummary
                    currentPrice={quote.price}
                    futurePrice={futurePrice}
                    npvResults={npvResults}
                    horizonYears={buffettologyHorizon}
                    annualDividendPerShare={buffettologyDividendPerShare}
                    dividendGrowthRate={
                      expectedCagr !== null ? Math.min(expectedCagr, 0.1) : 0
                    }
                  />
                  {bothMethodsComplete && (
                    <CrossMethodComparison
                      currentPrice={quote.price}
                      earningsNpvResults={npvResults}
                      bookValueNpvResults={npvResultsBv}
                      futureEpsEarnings={futureEps}
                      futureEpsBookValue={futureEpsFromBv}
                      futureBvps={futureBvps}
                      expectedRoe={expectedRoe}
                      expectedPeEarnings={expectedPe}
                      expectedPeBv={expectedPeBv}
                    />
                  )}
                </>
              )}
            </TabsContent>

            {/* ── Tab 2: Book Value Valuation (Buffettology) ── */}
            <TabsContent value="bookvalue" className="space-y-6">
              <BuffettologyToolbar
                mode="bookvalue"
                horizonYears={buffettologyHorizon}
                onHorizonChange={setBuffettologyHorizon}
                includeDividends={buffettologyIncludeDividends}
                onIncludeDividendsChange={setBuffettologyIncludeDividends}
                quote={quote}
                currentBvps={currentBvps}
                currentRoe={currentRoe}
              />

              {/* BVPS Growth Card — always visible */}
              <BvpsGrowthCard bvpsCagr={bvpsCagr} bvpsHistory={bvpsHistory} />

              {/* Step 1: Expected BVPS CAGR */}
              {currentBvps !== null && (
                <>
                  <Separator />
                  <FutureBvpsInput
                    currentBvps={currentBvps}
                    bvpsCagr={bvpsCagr}
                    roeHistory={roeHistory}
                    payoutRatio={quote.payoutRatio}
                    expectedBvpsCagr={expectedBvpsCagr}
                    futureBvps={futureBvps}
                    horizonYears={buffettologyHorizon}
                    onCagrChange={setExpectedBvpsCagr}
                  />
                </>
              )}

              {/* ROE + D/E History + Step 2 — visible after BVPS CAGR is set */}
              {futureBvps !== null && (
                <>
                  <Separator />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <RoeHistoryCard roeHistory={roeHistory} />
                    <DebtEquityCard
                      debtEquityHistory={debtEquityHistory}
                      isFinancialSector={quality?.isFinancialSector}
                      industry={quote.industry}
                    />
                  </div>
                  <FutureRoeInput
                    futureBvps={futureBvps}
                    roeHistory={roeHistory}
                    expectedRoe={expectedRoe}
                    expectedBvpsCagr={expectedBvpsCagr}
                    payoutRatio={quote.payoutRatio}
                    futureEpsFromBv={futureEpsFromBv}
                    horizonYears={buffettologyHorizon}
                    onRoeChange={setExpectedRoe}
                  />
                </>
              )}

              {/* P/E History + Step 3 — visible after ROE is set */}
              {futureEpsFromBv !== null && (
                <>
                  <Separator />
                  <PeRatioCard currentPe={currentPe} peHistory={peHistory} />
                  <FuturePriceInput
                    futureEps={futureEpsFromBv}
                    peHistory={peHistory}
                    currentPe={currentPe}
                    expectedPe={expectedPeBv}
                    futurePrice={futurePriceFromBv}
                    horizonYears={buffettologyHorizon}
                    syncPeFromEarnings={expectedPe}
                    onPeChange={setExpectedPeBv}
                    title="Step 3: Set Your Expected P/E Ratio"
                  />
                </>
              )}

              {/* NPV Table + Insights — visible after future price is calculated */}
              {futurePriceFromBv !== null && quote && npvResultsBv.length > 0 && futureBvps !== null && currentBvps !== null && (
                <>
                  <Separator />
                  <NpvTable
                    futurePrice={futurePriceFromBv}
                    currentPrice={quote.price}
                    npvResults={npvResultsBv}
                    horizonYears={buffettologyHorizon}
                    cumulativeDividends={bvCumulativeDividends}
                  />
                  <ValuationSummary
                    currentPrice={quote.price}
                    futurePrice={futurePriceFromBv}
                    npvResults={npvResultsBv}
                    horizonYears={buffettologyHorizon}
                    annualDividendPerShare={buffettologyDividendPerShare}
                    dividendGrowthRate={
                      expectedBvpsCagr !== null ? Math.min(expectedBvpsCagr, 0.1) : 0
                    }
                  />
                  <BookValueInsights
                    currentPrice={quote.price}
                    currentBvps={currentBvps}
                    futureBvps={futureBvps}
                    futurePriceFromBv={futurePriceFromBv}
                    expectedRoe={expectedRoe}
                    expectedBvpsCagr={expectedBvpsCagr}
                    horizonYears={buffettologyHorizon}
                  />
                  {bothMethodsComplete && (
                    <CrossMethodComparison
                      currentPrice={quote.price}
                      earningsNpvResults={npvResults}
                      bookValueNpvResults={npvResultsBv}
                      futureEpsEarnings={futureEps}
                      futureEpsBookValue={futureEpsFromBv}
                      futureBvps={futureBvps}
                      expectedRoe={expectedRoe}
                      expectedPeEarnings={expectedPe}
                      expectedPeBv={expectedPeBv}
                    />
                  )}
                </>
              )}
            </TabsContent>

            {/* ── Tab 3 (NEW): Reverse Valuation, Break-Even Matrix, Scenarios & Monte Carlo ── */}
            <TabsContent value="reverse" className="space-y-6">
              <ReverseScenariosTab
                quote={quote}
                effectiveBaseEps={effectiveAdvancedBaseEps}
                epsCagr={epsCagr}
                peHistory={peHistory}
                currentPe={currentPe}
                expectedCagr={expectedCagr}
                expectedPe={expectedPe}
                quality={quality}
                settings={settings}
                onUpdateSettings={updateSettings}
              />
            </TabsContent>

            {/* ── Tab 4 (NEW): Owner Earnings (SBC-Adjusted FCF) & Greenwald EPV ── */}
            <TabsContent value="ownerearnings" className="space-y-6">
              <OwnerEarningsEpvTab
                quote={quote}
                quality={quality}
                effectiveBaseEps={effectiveAdvancedBaseEps}
                settings={settings}
                onUpdateSettings={updateSettings}
                expectedFcfCagr={expectedFcfCagr}
                expectedPfcf={expectedPfcf}
                sbcHaircut={sbcHaircut}
                adjustedBaseFcf={adjustedBaseFcf}
                futureFcf={futureFcf}
                futurePriceFromFcf={futurePriceFromFcf}
                npvResultsFcf={npvResultsFcf}
                onFcfCagrChange={setExpectedFcfCagr}
                onPfcfChange={setExpectedPfcf}
                onSbcHaircutChange={setSbcHaircut}
              />
            </TabsContent>

            {/* ── Tab 5 (NEW): Forensic Quality X-Ray, Assumption Auditor & Peers ── */}
            <TabsContent value="quality" className="space-y-6">
              <QualityPeersTab
                quote={quote}
                currentBvps={currentBvps}
                currentRoe={currentRoe}
                quality={quality}
                diagnostics={diagnostics}
                expectedBvpsCagr={expectedBvpsCagr}
                expectedRoe={expectedRoe}
                expectedPe={expectedPe}
                expectedPeBv={expectedPeBv}
                futureEps={futureEps}
                futureEpsFromBv={futureEpsFromBv}
                futureBvps={futureBvps}
                onSelectPeer={(peerTicker) => fetchStock(peerTicker)}
              />
            </TabsContent>

            {/* ── Tab 6 (NEW): Thesis Journal, Forecast Calibration & Share/Export ── */}
            <TabsContent value="thesis" className="space-y-6">
              <ThesisExportTab
                quote={quote}
                currentRoe={currentRoe}
                epsCagr={epsCagr}
                watchlistItem={watchlist.getItem(quote.symbol)}
                assumptions={currentAssumptions}
                settings={settings}
                futurePrice={futurePrice}
                npvResults={npvResults}
                npvResultsBv={npvResultsBv}
                onSaveThesis={(thesis) => watchlist.updateThesis(quote.symbol, thesis)}
                onSaveSnapshot={handleSaveSnapshotWithThesis}
              />
            </TabsContent>
          </Tabs>
        )}
      </main>

      <Footer />
    </div>
  );
}
