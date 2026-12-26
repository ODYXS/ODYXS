// The two requests behind the Stock Deep-Dive: the figures (/api/stock, again every minute while the page is visible) and the chart of one range
// (/api/intraday for 1D and 1W, /api/history for the rest, kept while the sheet is open so going back to a range is instant).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryResponse, IntradayResponse, QuotesResponse, StockDetail } from '../../lib/apiTypes';
import { validateWatchlistTicker } from '../../lib/portfolio';
import type { StockRange } from '../../lib/prefs';
import { apiFetch } from '../dashboard/data/apiFetch';
import { historyPath } from '../dashboard/evolutionMath';
import { isIntraday, withoutDetail } from './stockMath';
import type { ChartPoint, DetailState } from './stockMath';

const TIMEOUT_MS = 20_000; // a first look at a ticker can take the server several upstream calls
const REFRESH_MS = 60_000;

const LOADING: DetailState = { status: 'loading', detail: null };
const UNKNOWN: DetailState = { status: 'unknown', detail: null };

export const useStockDetail = (ticker: string) => {
  const [state, setState] = useState<DetailState>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!validateWatchlistTicker(ticker).ok) return setState(UNKNOWN); // a market the site does not cover: the server would refuse it
    const ctrl = new AbortController();
    const { signal } = ctrl;
    const ask = () => apiFetch<StockDetail>(`/api/stock?symbol=${encodeURIComponent(ticker)}`, { signal, timeoutMs: TIMEOUT_MS });
    const show = (next: DetailState) => !signal.aborted && setState(next);
    setState(LOADING);
    ask().then(
      (detail) => show({ status: 'ready', detail }),
      // the same error stands for an unknown ticker and for an outage: the quotes endpoint tells them apart, and may still have a price
      () => !signal.aborted && apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(ticker)}`, { signal }).then((q) => show(withoutDetail(ticker, q)), () => show(withoutDetail(ticker, null))),
    );
    const id = setInterval(() => {
      if (!document.hidden) ask().then((detail) => show({ status: 'ready', detail }), () => undefined); // a missed refresh keeps what is shown
    }, REFRESH_MS);
    return () => {
      clearInterval(id);
      ctrl.abort();
    };
  }, [ticker, attempt]);

  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};

export type StockSeries = { range: StockRange; currency: string; previousClose: number | null; timeZone: string; points: ChartPoint[] };

const fetchSeries = async (ticker: string, range: StockRange, signal: AbortSignal): Promise<StockSeries> => {
  if (isIntraday(range)) {
    const r = await apiFetch<IntradayResponse>(`/api/intraday?symbol=${encodeURIComponent(ticker)}&range=${range}`, { signal, timeoutMs: TIMEOUT_MS });
    return { range, currency: r.currency, previousClose: r.previousClose, timeZone: r.timeZone, points: r.points };
  }
  const { series } = await apiFetch<HistoryResponse>(historyPath([ticker], range), { signal, timeoutMs: TIMEOUT_MS });
  if (!series[0]) throw new Error('No history.');
  return { range, currency: series[0].currency, previousClose: null, timeZone: 'UTC', points: series[0].points };
};

// series: the range asked for, or the last one shown while it loads (compare series.range). Mount once per ticker.
export const useStockSeries = (ticker: string, range: StockRange, enabled: boolean) => {
  const kept = useRef(new Map<StockRange, StockSeries>());
  const [series, setSeries] = useState<StockSeries | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    const hit = kept.current.get(range);
    if (hit) return setSeries(hit);
    const ctrl = new AbortController();
    fetchSeries(ticker, range, ctrl.signal).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        kept.current.set(range, next);
        setSeries(next);
      },
      () => !ctrl.signal.aborted && setFailed(true),
    );
    return () => ctrl.abort();
  }, [ticker, range, enabled, attempt]);

  return { series, failed, loading: enabled && !failed && series?.range !== range, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
