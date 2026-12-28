// The request behind the second tab of the stock sheet, made when the tab is first opened and kept in memory (public data, gone on reload).
import { useCallback, useEffect, useState } from 'react';
import type { FinancialsResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import { remember } from './stockMath';

const TIMEOUT_MS = 20_000;
const kept = new Map<string, FinancialsResponse>();

export type FinancialsState = { data: FinancialsResponse | null; failed: boolean; retry: () => void };

// Mount once per ticker.
export const useFinancials = (ticker: string): FinancialsState => {
  const [data, setData] = useState<FinancialsResponse | null>(() => kept.get(ticker) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (kept.has(ticker)) return;
    const ctrl = new AbortController();
    setFailed(false);
    apiFetch<FinancialsResponse>(`/api/stock/${encodeURIComponent(ticker)}/financials`, { signal: ctrl.signal, timeoutMs: TIMEOUT_MS }).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        remember(kept, ticker, next);
        setData(next);
      },
      () => !ctrl.signal.aborted && setFailed(true),
    );
    return () => ctrl.abort();
  }, [ticker, attempt]);

  return { data, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
