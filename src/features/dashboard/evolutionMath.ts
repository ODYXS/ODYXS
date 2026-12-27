// Pure helpers for the portfolio evolution card, the stats band sparkline and the watchlist sparklines: range options and the /api/history request,
// the points handed to the line chart, the headline at the active point, and the last-month trend. No DOM, no React.
import { niceTicks } from '../../components/charts/chartMath';
import type { LinePoint } from '../../components/charts/LineChart';
import type { SparklineTone } from '../../components/charts/Sparkline';
import type { HistoryRange } from '../../lib/apiTypes';
import { downsample, rangeStart } from '../../lib/portfolioSeries';
import type { PortfolioPoint } from '../../lib/portfolioSeries';
import type { OverlayPoint } from '../plan/planMath';

export const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
];
export const DEFAULT_RANGE: HistoryRange = '1y';
export const RANGE_NAME: Record<HistoryRange, string> = { '1m': 'one month', '3m': 'three months', '6m': 'six months', '1y': 'one year', '5y': 'five years' };

// the request for one chunk of symbols (callers chunk to 25 and de-duplicate first)
export const historyPath = (symbols: string[], range: HistoryRange): string => `/api/history?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}`;

// the most points the chart draws: a year of daily bars or five years of weekly ones are thinned (first and last kept) so scrubbing and morphing stay smooth
export const MAX_POINTS = 120;
export const chartPoints = (points: PortfolioPoint[], max = MAX_POINTS): PortfolioPoint[] => downsample(points, max);

const day = (t: string, opts: Intl.DateTimeFormatOptions, locale?: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
export const fullDate = (t: string, locale?: string) => day(t, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
// axis ticks are day + month (distinct for distinct dates); the year is added only when the points span more than one
// every figure of a point becomes a series value; a figure it does not have (history vs. plan) stays a gap
export const toLinePoints = (points: (PortfolioPoint | OverlayPoint)[], locale?: string): LinePoint[] => {
  const oneYear = points.length === 0 || points[0].t.slice(0, 4) === points[points.length - 1].t.slice(0, 4);
  return points.map((p) => {
    const { t, fees: _fees, ...values } = p as OverlayPoint & { fees?: number };
    return {
      key: t,
      label: fullDate(t, locale),
      axisLabel: oneYear ? day(t, { day: 'numeric', month: 'short' }, locale) : fullDate(t, locale),
      values: values as Record<string, number>,
    };
  });
};

// On a short projection the three assumed returns draw as one line: true when low and high are never further apart than this share of the
// value axis (about 12px of the chart), so a single line can stand for them.
const ONE_LINE = 0.06;
export const planLinesMerge = (data: readonly LinePoint[]): boolean => {
  const all = data.flatMap((d) => Object.values(d.values));
  if (all.length === 0) return false;
  const ticks = niceTicks(Math.min(...all), Math.max(...all));
  const axis = ticks[ticks.length - 1] - ticks[0];
  return data.every((d) => d.values.high === undefined || d.values.high - d.values.low <= axis * ONE_LINE);
};

// base: what the percent is measured against; startGain: the value - invested already there at the first point, left out of the change
export type Headline = { t: string; value: number; invested: number; change: number; changePct: number | null; since: string; base: number; startGain: number };

// the value at the active point (the latest at rest) and its change.
// fromPurchase (the range holds every buy): change = value - invested, the same sum as the unrealised gain of the stats band. Measuring from the
// first close instead would silently drop the gap between the buy price and that day's close.
// Otherwise: growth of (value - invested) since the first point of the range, EXCLUDING purchases made in between, against the money at work
// (the value at the start plus what was bought since).
export const headlineAt = (points: PortfolioPoint[], active: number | null, fromPurchase = false): Headline | null => {
  if (points.length === 0) return null;
  const at = points[Math.min(Math.max(active ?? points.length - 1, 0), points.length - 1)];
  const first = points[0];
  const startGain = fromPurchase ? 0 : first.value - first.invested;
  const change = at.value - at.invested - startGain;
  const base = fromPurchase ? at.invested : first.value + (at.invested - first.invested);
  return { t: at.t, value: at.value, invested: at.invested, change, changePct: base > 0 ? (change / base) * 100 : null, since: first.t, base, startGain };
};

// the portfolio value over the calendar month before the latest point; null when fewer than two points fall in it
export const lastMonthValues = (points: PortfolioPoint[]): number[] | null => {
  if (points.length === 0) return null;
  const from = rangeStart('1m', points[points.length - 1].t);
  const values = points.filter((p) => p.t >= from).map((p) => p.value);
  return values.length >= 2 ? values : null;
};

// the index funds a portfolio can be compared with
export type Compare = 'off' | 'sp500' | 'world';
export const COMPARE_OPTIONS: { value: Compare; label: string }[] = [{ value: 'off', label: 'Off' }, { value: 'sp500', label: 'S&P 500' }, { value: 'world', label: 'MSCI World' }];
export const BENCHMARKS = { sp500: { symbol: 'VOO', name: 'S&P 500' }, world: { symbol: 'CW8.PA', name: 'MSCI World' } } as const;

const WEEK = 7 * 86_400_000;

// The portfolio line includes deposits, so a rebased index would not be a fair line. Instead the same money goes into the index on the same days:
// it starts from the portfolio's value at the first point (from the money invested when every buy is inside the range), and each later step up of
// `invested` buys the index at that day's close. closes are ascending, fx turns them into the display currency. null = a day has no index price.
export const sameMoneyValues = (points: PortfolioPoint[], closes: { t: string; c: number }[], fx: number, fromPurchase: boolean): number[] | null => {
  if (points.length === 0 || closes.length === 0) return null;
  let at = -1;
  let units = 0;
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    while (at + 1 < closes.length && closes[at + 1].t <= p.t) at += 1;
    // the index may start a few days after the portfolio (a holiday): its first close then stands in
    if (at < 0 && Date.parse(closes[0].t) - Date.parse(p.t) > WEEK) return null;
    const price = closes[Math.max(at, 0)].c * fx;
    if (!(price > 0)) return null;
    units += (i === 0 ? (fromPurchase ? p.invested : p.value) : p.invested - points[i - 1].invested) / price;
    out.push(units * price);
  }
  return out;
};

// the colour of a line that sits next to a signed percent: the same sign as that percent, so the two never disagree (green up, red down, accent level)
export const changeTone = (changePct: number): SparklineTone => (changePct > 0 ? 'success' : changePct < 0 ? 'danger' : 'accent');

// success when the line ends above where it began, danger when below, accent when level
export const trendTone = (values: number[]): SparklineTone => {
  const delta = values[values.length - 1] - values[0];
  return delta > 0 ? 'success' : delta < 0 ? 'danger' : 'accent';
};
