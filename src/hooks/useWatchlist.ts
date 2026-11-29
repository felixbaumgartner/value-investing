import { useState, useCallback, useEffect } from "react";
import { fetchQuote } from "@/api/stockApi";
import type {
  WatchlistItem,
  WatchlistSnapshot,
  WatchlistThesis,
} from "@/types/stock";

const STORAGE_KEY = "value-investing-watchlist";

function loadFromStorage(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveToStorage(items: WatchlistItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface UseWatchlistReturn {
  items: WatchlistItem[];
  isRefreshingPrices: boolean;
  addOrUpdate: (item: WatchlistItem) => void;
  updateThesis: (ticker: string, thesis: WatchlistThesis) => void;
  refreshLivePrices: () => Promise<void>;
  exportJson: () => string;
  importJson: (jsonText: string) => { imported: number; error?: string };
  remove: (ticker: string) => void;
  isInWatchlist: (ticker: string) => boolean;
  getItem: (ticker: string) => WatchlistItem | undefined;
}

export function useWatchlist(): UseWatchlistReturn {
  const [items, setItems] = useState<WatchlistItem[]>(loadFromStorage);
  const [isRefreshingPrices, setIsRefreshingPrices] = useState(false);

  useEffect(() => {
    saveToStorage(items);
  }, [items]);

  const addOrUpdate = useCallback((item: WatchlistItem) => {
    setItems((prev) => {
      const idx = prev.findIndex(
        (i) => i.ticker.toUpperCase() === item.ticker.toUpperCase()
      );
      const snapshot: WatchlistSnapshot = {
        savedAt: item.savedAt,
        priceAtSave: item.priceAtSave,
        epsAtSave: item.epsAtSave,
        roeAtSave: item.roeAtSave,
        assumptions: item.assumptions,
        results: item.results,
      };

      if (idx >= 0) {
        const existing = prev[idx];
        const priorHistory: WatchlistSnapshot[] = existing.history ?? [
          {
            savedAt: existing.savedAt,
            priceAtSave: existing.priceAtSave,
            epsAtSave: existing.epsAtSave,
            roeAtSave: existing.roeAtSave,
            assumptions: existing.assumptions,
            results: existing.results,
          },
        ];

        const nextHistory = [snapshot, ...priorHistory].slice(0, 15);
        const next = [...prev];
        next[idx] = {
          ...existing,
          ...item,
          savedAt: existing.savedAt,
          updatedAt: item.savedAt,
          thesis: item.thesis ?? existing.thesis,
          history: nextHistory,
          livePrice: item.priceAtSave,
          livePriceUpdatedAt: item.savedAt,
        };
        return next;
      }

      return [
        ...prev,
        {
          ...item,
          updatedAt: item.savedAt,
          history: [snapshot],
          livePrice: item.priceAtSave,
          livePriceUpdatedAt: item.savedAt,
        },
      ];
    });
  }, []);

  const updateThesis = useCallback((ticker: string, thesis: WatchlistThesis) => {
    setItems((prev) =>
      prev.map((item) =>
        item.ticker.toUpperCase() === ticker.toUpperCase()
          ? { ...item, thesis, updatedAt: new Date().toISOString() }
          : item
      )
    );
  }, []);

  const refreshLivePrices = useCallback(async () => {
    if (items.length === 0) return;
    setIsRefreshingPrices(true);
    try {
      // Rate-limit-friendly batching (3 concurrent quotes at a time)
      const updates = new Map<string, { price: number; updatedAt: string }>();
      const batchSize = 3;
      for (let i = 0; i < items.length; i += batchSize) {
        const chunk = items.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (item) => {
            try {
              const quote = await fetchQuote(item.ticker, true);
              if (Number.isFinite(quote.c) && quote.c > 0) {
                updates.set(item.ticker.toUpperCase(), {
                  price: quote.c,
                  updatedAt: new Date().toISOString(),
                });
              }
            } catch {
              // Keep previous live price on individual quote failure
            }
          })
        );
      }

      if (updates.size > 0) {
        setItems((prev) =>
          prev.map((item) => {
            const hit = updates.get(item.ticker.toUpperCase());
            return hit
              ? {
                  ...item,
                  livePrice: hit.price,
                  livePriceUpdatedAt: hit.updatedAt,
                }
              : item;
          })
        );
      }
    } finally {
      setIsRefreshingPrices(false);
    }
  }, [items]);

  const exportJson = useCallback(() => {
    return JSON.stringify(
      {
        version: 2,
        exportedAt: new Date().toISOString(),
        items,
      },
      null,
      2
    );
  }, [items]);

  const importJson = useCallback(
    (jsonText: string): { imported: number; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        const candidateList: unknown[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.items)
            ? parsed.items
            : [];

        const validItems = candidateList.filter(
          (entry): entry is WatchlistItem =>
            Boolean(
              entry &&
                typeof entry === "object" &&
                typeof (entry as WatchlistItem).ticker === "string" &&
                typeof (entry as WatchlistItem).priceAtSave === "number"
            )
        );

        if (validItems.length === 0) {
          return { imported: 0, error: "No valid watchlist items found in JSON." };
        }

        setItems((prev) => {
          const map = new Map(prev.map((i) => [i.ticker.toUpperCase(), i]));
          for (const incoming of validItems) {
            map.set(incoming.ticker.toUpperCase(), incoming);
          }
          return Array.from(map.values());
        });

        return { imported: validItems.length };
      } catch {
        return { imported: 0, error: "Invalid JSON format." };
      }
    },
    []
  );

  const remove = useCallback((ticker: string) => {
    setItems((prev) =>
      prev.filter((i) => i.ticker.toUpperCase() !== ticker.toUpperCase())
    );
  }, []);

  const isInWatchlist = useCallback(
    (ticker: string) =>
      items.some((i) => i.ticker.toUpperCase() === ticker.toUpperCase()),
    [items]
  );

  const getItem = useCallback(
    (ticker: string) =>
      items.find((i) => i.ticker.toUpperCase() === ticker.toUpperCase()),
    [items]
  );

  return {
    items,
    isRefreshingPrices,
    addOrUpdate,
    updateThesis,
    refreshLivePrices,
    exportJson,
    importJson,
    remove,
    isInWatchlist,
    getItem,
  };
}
