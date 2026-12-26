// Market check on entry, the requests side (rules are in ../marketCheck.ts). One hook per form:
//   lookup(ticker) -> QuoteLookup   one /api/quotes call per ticker for the life of the form (a failure is never remembered)
//   checkPrice(ticker, buyDate, price) -> warning text | null   at most one /api/history call; any failure means null (never blocks)
//   priceOn(ticker, date)           -> the live price for today, else the close of that day, or null (Fill market price)
//   preview                         the lookup of the ticker being typed, once it is valid and has settled for 500 ms or lost focus
//   onBlur                          look up now instead of waiting
// Every request is cancelled when the form closes. A result for a ticker that is no longer the one shown is never shown.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryResponse, QuotesResponse } from '../../../lib/apiTypes';
import { validateWatchlistTicker } from '../../../lib/portfolio';
import { localToday } from '../dashboardMath';
import { historyPath } from '../evolutionMath';
import { classifyQuote, closeOnOrBefore, priceWarning, rangeForDate } from '../marketCheck';
import type { QuoteLookup } from '../marketCheck';
import { apiFetch } from './apiFetch';
import { useCurrency } from './CurrencyContext';

const TIMEOUT_MS = 8000;
const DEBOUNCE_MS = 500;
const FAILED: QuoteLookup = { kind: 'failed' };

export type Preview = QuoteLookup | 'checking' | null; // null = nothing to show yet
// close: the day of the closing price used; null = the live price
export type MarketPrice = { price: number; currency: string; close: string | null; weekly: boolean };

type Shown = { key: string; result: QuoteLookup | null }; // result null = still checking

export const useMarketCheck = (ticker: string) => {
  const { hidden } = useCurrency();
  const ctrl = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, Promise<QuoteLookup>>());
  useEffect(() => {
    const c = (ctrl.current = new AbortController());
    return () => c.abort();
  }, []);

  const lookup = useCallback((raw: string): Promise<QuoteLookup> => {
    const key = raw.trim().toUpperCase();
    let hit = cache.current.get(key);
    if (!hit) {
      hit = apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(key)}`, { signal: ctrl.current?.signal, timeoutMs: TIMEOUT_MS })
        .then((res) => classifyQuote(key, res), () => FAILED)
        .then((r) => {
          if (r.kind === 'failed') cache.current.delete(key);
          return r;
        });
      cache.current.set(key, hit);
    }
    return hit;
  }, []);

  const checkPrice = useCallback(async (raw: string, buyDate: string, price: number): Promise<string | null> => {
    const symbol = raw.trim().toUpperCase();
    const range = rangeForDate(buyDate, localToday());
    if (!range) return null;
    try {
      const res = await apiFetch<HistoryResponse>(historyPath([symbol], range), { signal: ctrl.current?.signal, timeoutMs: TIMEOUT_MS });
      const series = res.series.find((s) => s.symbol.toUpperCase() === symbol);
      return series ? priceWarning({ symbol, currency: series.currency, points: series.points, range, buyDate, price, hidden }) : null;
    } catch {
      return null;
    }
  }, [hidden]);

  const priceOn = useCallback(async (raw: string, date: string): Promise<MarketPrice | null> => {
    const symbol = raw.trim().toUpperCase();
    const today = localToday();
    if (date >= today) {
      const q = await lookup(symbol);
      return q.kind === 'found' ? { price: q.price, currency: q.currency, close: null, weekly: false } : null;
    }
    const range = rangeForDate(date, today);
    if (!range) return null;
    try {
      const res = await apiFetch<HistoryResponse>(historyPath([symbol], range), { signal: ctrl.current?.signal, timeoutMs: TIMEOUT_MS });
      const series = res.series.find((s) => s.symbol.toUpperCase() === symbol);
      const hit = series && closeOnOrBefore(series.points, date);
      return series && hit ? { price: hit.c, currency: series.currency, close: hit.t, weekly: range === '5y' } : null;
    } catch {
      return null;
    }
  }, [lookup]);

  const key = ticker.trim().toUpperCase();
  const valid = validateWatchlistTicker(key).ok;
  const [target, setTarget] = useState(''); // the ticker to look up: set after the debounce or on blur
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!valid) return setTarget('');
    const id = setTimeout(() => setTarget(key), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [key, valid]);

  useEffect(() => {
    if (!target) return setShown(null);
    let live = true;
    setShown({ key: target, result: null });
    void lookup(target).then((result) => live && setShown({ key: target, result }));
    return () => {
      live = false;
    };
  }, [target, lookup]);

  const onBlur = useCallback(() => valid && setTarget(key), [valid, key]);
  const preview: Preview = shown?.key === key ? (shown.result ?? 'checking') : null;
  return { lookup, checkPrice, priceOn, preview, onBlur };
};
