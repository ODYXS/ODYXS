// The two requests behind the Stock Deep-Dive: the figures (/api/stock, again every minute while the page is visible) and the chart of one range
// (/api/intraday for 1D and 1W, /api/history for the rest). What was loaded last is kept in memory (public market data, gone on reload), so reopening
// a ticker or going back to a range shows it at once; a chart older than a minute is asked for again behind it.
import { useCallback, useEffect, useState } from 'react';
import type { HistoryResponse, IntradayResponse, QuotesResponse, StockDetail } from '../../lib/apiTypes';
import { validateWatchlistTicker } from '../../lib/portfolio';
import type { StockRange } from '../../lib/prefs';
import { apiFetch } from '../dashboard/data/apiFetch';
import { historyPath } from '../dashboard/evolutionMath';
import { isIntraday, remember, withoutDetail } from './stockMath';
import type { ChartPoint, DetailState } from './stockMath';

const TIMEOUT_MS = 20_000; // a first look at a ticker can take the server several upstream calls
const REFRESH_MS = 60_000;

const LOADING: DetailState = { status: 'loading', detail: null };
const UNKNOWN: DetailState = { status: 'unknown', detail: null };

const details = new Map<string, StockDetail>();
const cached = (ticker: string): DetailState => {
  const detail = details.get(ticker);
  return detail ? { status: 'ready', detail } : LOADING;
};

export const useStockDetail = (ticker: string) => {
  const [state, setState] = useState<DetailState>(() => cached(ticker));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!validateWatchlistTicker(ticker).ok) return setState(UNKNOWN); // a market the site does not cover: the server would refuse it
    const ctrl = new AbortController();
    const { signal } = ctrl;
    const ask = () => apiFetch<StockDetail>(`/api/stock?symbol=${encodeURIComponent(ticker)}`, { signal, timeoutMs: TIMEOUT_MS }).then((detail) => {
      remember(details, ticker, detail);
      return detail;
    });
    const show = (next: DetailState) => !signal.aborted && setState(next);
    const kept = cached(ticker);
    setState(kept);
    ask().then(
      (detail) => show({ status: 'ready', detail }),
      // the same error stands for an unknown ticker and for an outage: the quotes endpoint tells them apart, and may still have a price.
      // With kept figures on screen a failed refresh leaves them there.
      () => !signal.aborted && !kept.detail && apiFetch<QuotesResponse>(`/api/quotes?symbols=${encodeURIComponent(ticker)}`, { signal }).then((q) => show(withoutDetail(ticker, q)), () => show(withoutDetail(ticker, null))),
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

const charts = new Map<string, { at: number; series: StockSeries }>();

// series: the range asked for, or the last one shown while it loads (compare series.range). Mount once per ticker.
// load: a module-level function; the market sheet reads its own endpoint.
export const useStockSeries = (ticker: string, range: StockRange, enabled: boolean, load = fetchSeries) => {
  const key = `${ticker} ${range}`;
  const [series, setSeries] = useState<StockSeries | null>(() => charts.get(key)?.series ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    const hit = charts.get(key);
    if (hit) {
      setSeries(hit.series);
      if (Date.now() - hit.at < REFRESH_MS) return;
    }
    const ctrl = new AbortController();
    load(ticker, range, ctrl.signal).then(
      (next) => {
        if (ctrl.signal.aborted) return;
        remember(charts, key, { at: Date.now(), series: next });
        setSeries(next);
      },
      () => !ctrl.signal.aborted && !hit && setFailed(true), // a failed refresh leaves the kept chart
    );
    return () => ctrl.abort();
  }, [ticker, range, enabled, attempt]);

  return { series, failed, loading: enabled && !failed && series?.range !== range, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
