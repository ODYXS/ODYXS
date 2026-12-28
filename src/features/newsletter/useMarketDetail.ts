// The two requests behind the market sheet: the figures (/api/markets/detail) and the chart of one range (useStockSeries over /api/markets/chart).
// Only the symbol is sent. The figures are kept in memory for a few minutes, like the server does.
import { useCallback, useEffect, useState } from 'react';
import type { MarketDetail, MarketSeries } from '../../lib/apiTypes';
import type { StockRange } from '../../lib/prefs';
import { apiFetch } from '../dashboard/data/apiFetch';
import { remember } from '../stock/stockMath';

const TIMEOUT_MS = 20_000;
const FRESH_MS = 300_000;
const kept = new Map<string, { at: number; detail: MarketDetail }>();

export const fetchMarketSeries = (symbol: string, range: StockRange, signal: AbortSignal): Promise<MarketSeries> =>
  apiFetch<MarketSeries>(`/api/markets/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`, { signal, timeoutMs: TIMEOUT_MS });

// Mount once per symbol.
export const useMarketDetail = (symbol: string): { detail: MarketDetail | null; failed: boolean; retry: () => void } => {
  const [detail, setDetail] = useState<MarketDetail | null>(() => kept.get(symbol)?.detail ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const hit = kept.get(symbol);
    if (hit && Date.now() - hit.at < FRESH_MS) return;
    const ctrl = new AbortController();
    setFailed(false);
    apiFetch<MarketDetail>(`/api/markets/detail?symbol=${encodeURIComponent(symbol)}`, { signal: ctrl.signal, timeoutMs: TIMEOUT_MS }).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        remember(kept, symbol, { at: Date.now(), detail: next });
        setDetail(next);
      },
      () => !ctrl.signal.aborted && !hit && setFailed(true), // a failed refresh leaves the kept figures
    );
    return () => ctrl.abort();
  }, [symbol, attempt]);

  return { detail, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
