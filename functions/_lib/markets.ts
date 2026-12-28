// Data of the Markets tab (/api/markets/overview), from Yahoo's keyless spark endpoint, which answers at most 20 symbols a request.
// Subrequests per invocation (free plan cap: 50): 1 for indices and gauges + 1 for sectors (each with one retry: 4 at worst) + 26 for the
// movers over the 503 constituents in sp500.ts (no retry) = 30 at worst.
import type { MarketFigure, MarketMovers } from '../../src/lib/apiTypes';
import { ProviderError, fetchJson } from './backoff';
import { HEADERS } from './providers/yahoo';
import { num } from './providers/util';
import { SP500, SP500_LIST_DATE } from './sp500';

type Named = readonly (readonly [string, string])[];

export const INDICES: Named = [['^GSPC', 'S&P 500'], ['^NDX', 'Nasdaq 100'], ['^FCHI', 'CAC 40'], ['^STOXX50E', 'Euro Stoxx 50'], ['^FTSE', 'FTSE 100'], ['^N225', 'Nikkei 225']];
export const GAUGES: Named = [['^TNX', 'US 10Y yield'], ['^VIX', 'VIX'], ['EURUSD=X', 'EUR/USD'], ['GC=F', 'Gold'], ['BZ=F', 'Brent oil'], ['BTC-USD', 'Bitcoin']];
export const SECTORS: Named = [
  ['XLK', 'Technology'], ['XLF', 'Financials'], ['XLV', 'Health Care'], ['XLE', 'Energy'], ['XLY', 'Consumer Discretionary'], ['XLI', 'Industrials'],
  ['XLP', 'Consumer Staples'], ['XLU', 'Utilities'], ['XLRE', 'Real Estate'], ['XLB', 'Materials'], ['XLC', 'Communication Services'],
];

const BATCH = 20;
const PARALLEL = 6; // a Worker holds six connections open at once
const SPARK_BARS = 63; // about three months of sessions
const MOVERS = 5;
const MIN_PRICED = Math.ceil(SP500.length * 0.9); // fewer than this and the list would not be the S&P 500's movers
const LIVE_MS = 30 * 60_000; // quotes can be 20 minutes late; older than this inside session hours means a holiday or a halt

// previous: the close the day is measured from, when the source gives it; else the bar before
export type Series = { points: [string, number][]; time: number; session: [number, number] | null; name: string | null; previous?: number };
// a figure before "is its market open", which depends on the moment it is asked
export type Timed<T> = T & { time: number; session: [number, number] | null };

type SparkResult = { symbol?: unknown; response?: { meta?: Record<string, unknown>; timestamp?: unknown; indicators?: { quote?: { close?: unknown }[] } }[] };

// The close Yahoo itself measures the day from. The last daily bar can be another one: a future's bars change contract on a roll, and the bar of a
// short or just ended session can be empty or cut short (seen on 2026-12-28: Brent -2.3% from the bars, +0.6% in truth; Euro Stoxx 50 +0.2%, -0.1%).
// Not for crypto, where the change is over 24 hours, nor when the two are about an after-hours price: the bars are used then.
export const settledBefore = (meta: Record<string, unknown> | undefined, price: number): number | undefined => {
  const change = num(meta?.fulldayChange);
  return meta?.instrumentType !== 'CRYPTOCURRENCY' && change !== null && num(meta?.fulldayPrice) === price && price > change ? price - change : undefined;
};

// Each symbol's daily closes by exchange date, the latest price standing for its own day (the day's bar can be empty or behind).
export const parseSpark = (body: unknown): Map<string, Series> => {
  const results = (body as { spark?: { result?: SparkResult[] | null } })?.spark?.result;
  if (!Array.isArray(results)) throw new ProviderError('no data');
  const out = new Map<string, Series>();
  for (const r of results) {
    const chart = r?.response?.[0];
    const meta = chart?.meta;
    const stamps = chart?.timestamp;
    const closes = chart?.indicators?.quote?.[0]?.close;
    const price = num(meta?.regularMarketPrice);
    const time = num(meta?.regularMarketTime);
    if (typeof r?.symbol !== 'string' || !Array.isArray(stamps) || !Array.isArray(closes) || price === null || price <= 0 || time === null) continue;
    const offset = num(meta?.gmtoffset) ?? 0;
    // shortcut: today's offset for every bar, so a midnight-stamped bar (FX, futures) from the other half of the year can date a day early
    const day = (seconds: number) => new Date((seconds + offset) * 1000).toISOString().slice(0, 10);
    const byDay = new Map<string, number>();
    stamps.forEach((ts, i) => {
      const seconds = num(ts);
      const close = num(closes[i]);
      if (seconds !== null && close !== null && close > 0) byDay.set(day(seconds), close);
    });
    byDay.set(day(time), price);
    const regular = (meta?.currentTradingPeriod as { regular?: { start?: unknown; end?: unknown } } | undefined)?.regular;
    const [start, end] = [num(regular?.start), num(regular?.end)];
    const name = meta?.longName ?? meta?.shortName; // the short one is often cut
    out.set(r.symbol, {
      points: [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)),
      time: time * 1000,
      session: start === null || end === null ? null : [start * 1000, end * 1000],
      name: typeof name === 'string' && name.trim() ? name.trim() : null,
      previous: settledBefore(meta, price),
    });
  }
  return out;
};

export const monthsBefore = (day: string, n: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - n, 0)).getUTCDate(); // days in the month it lands in
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
};

const percent = (now: number, then: number | undefined): number | null => (then ? (now / then - 1) * 100 : null);

// day: since the close before. month: since the close a month back. ytd: since the last close of the year before the latest bar's year,
// so early January compares with 31 December and never with a close of the new year.
export const figureOf = (symbol: string, name: string, s: Series | undefined): Timed<MarketFigure> => {
  const empty = { symbol, name, value: null, change: null, day: null, month: null, ytd: null, spark: [], asOf: null, open: false, time: 0, session: null };
  if (!s) return empty;
  const [date, value] = s.points[s.points.length - 1];
  const prev = s.previous ?? s.points[s.points.length - 2]?.[1];
  const lastBy = (limit: string, inclusive: boolean) => [...s.points].reverse().find(([d]) => d < limit || (inclusive && d === limit))?.[1];
  return {
    ...empty,
    value,
    change: prev === undefined ? null : value - prev,
    day: percent(value, prev),
    month: percent(value, lastBy(monthsBefore(date, 1), true)),
    ytd: percent(value, lastBy(`${date.slice(0, 4)}-01-01`, false)),
    spark: s.points.slice(-SPARK_BARS).map(([, c]) => c),
    asOf: new Date(s.time).toISOString(),
    time: s.time,
    session: s.session,
  };
};

const sparkUrl = (symbols: readonly string[], range: string) =>
  `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=${range}&interval=1d`;

// One request for up to 20 symbols, a year of bars: enough for the month and the year-to-date change at any time of year.
export const getFigures = async (list: Named): Promise<Timed<MarketFigure>[]> => {
  const series = parseSpark(await fetchJson(sparkUrl(list.map(([s]) => s), '1y'), { headers: HEADERS }));
  if (!list.some(([s]) => series.has(s))) throw new ProviderError('no data');
  return list.map(([symbol, name]) => figureOf(symbol, name, series.get(symbol)));
};

// Top gainers and losers of the latest session over the constituents. Only stocks that traded in that session count.
export const moversOf = (series: Map<string, Series>): Timed<MarketMovers> => {
  const latest = [...series.values()].reduce((max, s) => (s.points[s.points.length - 1][0] > max ? s.points[s.points.length - 1][0] : max), '');
  const rows = [...series].flatMap(([symbol, s]) => {
    const [date, price] = s.points[s.points.length - 1];
    const day = percent(price, s.points[s.points.length - 2]?.[1]);
    return date === latest && day !== null ? [{ symbol, name: s.name, price, day, s }] : [];
  });
  if (rows.length < MIN_PRICED) throw new ProviderError('too few constituents priced');
  rows.sort((a, b) => b.day - a.day);
  const bare = ({ s: _s, ...row }: (typeof rows)[number]) => row;
  const newest = rows.reduce((max, r) => (r.s.time > max.time ? r.s : max), rows[0].s);
  return {
    gainers: rows.filter((r) => r.day > 0).slice(0, MOVERS).map(bare),
    losers: rows.filter((r) => r.day < 0).slice(-MOVERS).reverse().map(bare),
    priced: rows.length,
    total: SP500.length,
    listDate: SP500_LIST_DATE,
    asOf: new Date(newest.time).toISOString(),
    open: false,
    time: newest.time,
    session: newest.session,
  };
};

export const getMovers = async (): Promise<Timed<MarketMovers>> => {
  const series = new Map<string, Series>();
  const batches = Array.from({ length: Math.ceil(SP500.length / BATCH) }, (_, i) => SP500.slice(i * BATCH, (i + 1) * BATCH));
  for (let i = 0; i < batches.length; i += PARALLEL) {
    await Promise.all(batches.slice(i, i + PARALLEL).map(async (batch) => {
      try {
        const res = await fetch(sparkUrl(batch, '5d'), { headers: HEADERS, signal: AbortSignal.timeout(6000) });
        if (!res.ok) return void (await res.body?.cancel());
        for (const [symbol, s] of parseSpark(await res.json())) series.set(symbol, s);
      } catch {
        // a lost batch shows in the priced count, and past the threshold fails the block
      }
    }));
  }
  return moversOf(series);
};

export const withOpen = <T extends { open: boolean }>({ time, session, ...rest }: Timed<T>, now: number): T =>
  ({ ...rest, open: !!session && now >= session[0] && now <= session[1] && now - time < LIVE_MS }) as unknown as T;
