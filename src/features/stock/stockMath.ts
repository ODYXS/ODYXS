// Pure figures of the Stock Deep-Dive and the watchlist rows: prices in the display currency, target price state, volume multiple, range bars,
// the chart's axis labels, scrub figures and value range, and what a failed /api/stock answer still allows. No DOM, no fetch.
import type { EarningsHour, IntradayRange, Quote, QuotesResponse, StockDetail } from '../../lib/apiTypes';
import type { StockRange } from '../../lib/prefs';
import { classifyQuote } from '../dashboard/marketCheck';
import { publicPrice } from '../dashboard/dashboardMath';

type Convert = (amount: number, from: string, to?: string) => number | null;

// ---- prices ----

export type ShownPrice = { text: string; native: string | null }; // native: the ticker's own currency, only when the main text was converted

// A market price in the display currency; without a rate it stays in its own currency, never guessed.
export const shownPrice = (price: number, from: string, display: string, convert: Convert): ShownPrice => {
  const own = publicPrice(price, from);
  const converted = from === display ? null : convert(price, from, display);
  return converted === null ? { text: own, native: null } : { text: publicPrice(converted, display), native: own };
};

const compact = (n: number, options: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2, ...options }).format(n);
export const compactCount = (n: number): string => compact(n, { maximumFractionDigits: 1 });
export const compactMoney = (n: number, currency: string, digits = 2): string => {
  try {
    return compact(n, { style: 'currency', currency, maximumFractionDigits: digits });
  } catch {
    return `${compact(n, { maximumFractionDigits: digits })} ${currency}`; // a malformed code from outside data must not blank the page
  }
};

// ---- target entry price ----

export const NEAR_PCT = 3; // a price at most this far above the target is "near"

export type TargetState = { kind: 'at' } | { kind: 'near' | 'far'; pct: number }; // pct: how far above the target the price is

// Both in the ticker's own currency. A target is a price to buy at, so anything at or under it has reached it.
export const targetState = (price: number | null | undefined, target: number | null | undefined): TargetState | null => {
  if (price == null || target == null || !Number.isFinite(price) || !(price > 0) || !(target > 0)) return null;
  const pct = Math.round((price / target - 1) * 1000) / 10; // to the decimal it is shown with
  if (pct <= 0) return { kind: 'at' };
  return { kind: pct <= NEAR_PCT ? 'near' : 'far', pct };
};

// the watchlist pill; null = nothing to say
export const targetPill = (state: TargetState | null): string | null =>
  state?.kind === 'at' ? 'At target' : state?.kind === 'near' ? `Near target · +${state.pct.toFixed(1)}%` : null;

// what was typed as a price: "172,50" and "172.50" both work; null when it is not a number
export const parsePrice = (raw: string): number | null => {
  const text = raw.trim();
  const n = text === '' ? NaN : Number(/^\d+,\d+$/.test(text) ? text.replace(',', '.') : text);
  return Number.isFinite(n) ? n : null;
};

// ---- metrics ----

export const volumeMultiple = (volume: number | null, average: number | null): string | null => {
  if (volume === null || average === null || !(average > 0) || !(volume >= 0)) return null;
  const times = volume / average;
  return `${times >= 10 ? Math.round(times) : times.toFixed(1)}×`;
};

// where a price sits between low and high, 0 to 100; null when the range cannot be used
export const rangePct = (price: number, low: number | null, high: number | null): number | null =>
  low === null || high === null || !(high > low) || !Number.isFinite(price) ? null : Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100));

export const HOUR_TEXT: Record<EarningsHour, string> = { bmo: 'before the open', amc: 'after the close', dmh: 'during the session' };

// ---- chart ----

export type ChartPoint = { t: string; c: number }; // t: an ISO instant (1D, 1W) or a calendar day (the rest)

export const isIntraday = (range: StockRange): range is IntradayRange => range === '1d' || range === '1w';

// Intraday bars end a little before the last trade: the last bar takes the price shown in the header, so the two never disagree.
export const withLatest = (series: { range: StockRange; points: ChartPoint[] } | null, quote: { price: number; asOf: string } | null): ChartPoint[] => {
  const points = series?.points ?? [];
  const last = points[points.length - 1];
  if (!series || !quote || !last || !isIntraday(series.range) || !(Date.parse(quote.asOf) >= Date.parse(last.t))) return points;
  return [...points.slice(0, -1), { t: last.t, c: quote.price }];
};

export const RANGE_WORDS: Record<StockRange, string> = { '1d': 'one day', '1w': 'one week', '1m': 'one month', '3m': 'three months', '1y': 'one year', '5y': 'five years' };

const format = (t: string, timeZone: string, options: Intl.DateTimeFormatOptions, locale?: string) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone, ...(options.hour && { hourCycle: 'h23' as const }) }).format(new Date(t.length === 10 ? `${t}T00:00:00Z` : t));

// the full date (and the time at the exchange) of one point
export const pointLabel = (t: string, range: StockRange, timeZone = 'UTC', locale?: string): string => {
  if (isIntraday(range)) return format(t, timeZone, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, locale);
  const day = format(t, 'UTC', { day: 'numeric', month: 'short', year: 'numeric' }, locale);
  return range === '5y' ? `Week of ${day}` : day;
};

// "America/New_York" -> "New York time"
export const zoneLabel = (timeZone: string): string => `${(timeZone.split('/').pop() ?? timeZone).replace(/_/g, ' ')} time`;

export type AxisLabel = { i: number; text: string };

// Labels at the points where something changes (the hour, the day, the month, the year), so no two read the same. With too few of those (a new
// listing, a short session) or for 1M and 3M: evenly spaced dates. Thinned to `gap` pixels.
export const axisLabels = (points: ChartPoint[], range: StockRange, plotW: number, timeZone = 'UTC', locale?: string): AxisLabel[] => {
  const n = points.length;
  if (n === 0) return [];
  const mark: Partial<Record<StockRange, [Intl.DateTimeFormatOptions, Intl.DateTimeFormatOptions]>> = {
    '1d': [{ hour: '2-digit' }, { hour: '2-digit', minute: '2-digit' }],
    '1w': [{ day: 'numeric', month: 'numeric' }, { weekday: 'short', day: 'numeric' }],
    '1y': [{ month: 'numeric', year: 'numeric' }, { month: 'short' }],
    '5y': [{ year: 'numeric' }, { year: 'numeric' }],
  };
  const zone = isIntraday(range) ? timeZone : 'UTC';
  const [change, show] = mark[range] ?? [null, null];
  const keys = change ? points.map((p) => format(p.t, zone, change, 'en-GB')) : [];
  let marks: AxisLabel[] = show ? points.flatMap((p, i) => ((i > 0 ? keys[i] !== keys[i - 1] : range === '1w') ? [{ i, text: format(p.t, zone, show, locale) }] : [])) : [];
  if (marks.length < 2) {
    const options: Intl.DateTimeFormatOptions = isIntraday(range) ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', ...((range === '1y' || range === '5y') && { year: 'numeric' }) };
    marks = points.map((p, i) => ({ i, text: format(p.t, zone, options, locale) }));
  }
  const gap = Math.max(...marks.map((m) => m.text.length)) * 7 + 18;
  const per = plotW / Math.max(n - 1, 1);
  // one step for the whole axis, so the labels stay evenly spaced
  const step = Math.max(1, Math.ceil(gap / Math.max((per * (marks[marks.length - 1].i - marks[0].i)) / Math.max(marks.length - 1, 1), 1e-6)));
  const out: AxisLabel[] = [];
  for (let k = 0; k < marks.length; k += step) {
    const before = out[out.length - 1];
    if (!before || ((marks[k].i - before.i) * per >= gap * 0.8 && marks[k].text !== before.text)) out.push(marks[k]);
  }
  return out;
};

export type Scrub = { t: string; price: number; pct: number | null };

// The figures at a point (the last one at rest). base: what the percent is measured from: the previous close on 1D, else the first close.
export const scrubAt = (points: ChartPoint[], active: number | null, base: number | null): Scrub | null => {
  if (points.length === 0) return null;
  const at = points[Math.min(Math.max(active ?? points.length - 1, 0), points.length - 1)];
  const from = base ?? points[0].c;
  return { t: at.t, price: at.c, pct: from > 0 ? (at.c / from - 1) * 100 : null };
};

// The values the chart must cover. The previous close always fits; a target only when it is no further away than the range's own height,
// else the price line would be squashed flat (the caller then says so in words).
export const chartSpan = (points: ChartPoint[], previous: number | null, target: number | null): { lo: number; hi: number; targetFits: boolean } => {
  const values = [...points.map((p) => p.c), ...(previous === null ? [] : [previous])];
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const targetFits = target !== null && target >= lo - (hi - lo) && target <= hi + (hi - lo);
  return { lo: targetFits ? Math.min(lo, target) : lo, hi: targetFits ? Math.max(hi, target) : hi, targetFits };
};

// axis numbers: decimals only when the steps need them
export const tickText = (value: number, step: number): string => {
  const digits = [0, 1, 2, 3, 4, 5].find((d) => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-6) ?? 6; // as many as the step itself has
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
};

// ---- data that is only partly there ----

export type DetailState = { status: 'loading' | 'ready' | 'unknown' | 'error'; detail: StockDetail | null };

// /api/stock failed: a quote alone still gives a price (every other figure is then missing), and no quote at all means the ticker is not known
export const withoutDetail = (symbol: string, answer: QuotesResponse | null): DetailState => {
  const { kind } = classifyQuote(symbol, answer);
  if (kind !== 'found') return { status: kind === 'failed' ? 'error' : 'unknown', detail: null };
  const { price, change, changePct, currency, asOf, type } = answer!.quotes.find((q) => q.symbol.toUpperCase() === symbol) as Quote;
  return {
    status: 'ready',
    detail: {
      symbol, price, change, changePct, currency, asOf, type: type ?? null, name: null, exchange: null, volume: null, avgVolume: null, dayLow: null, dayHigh: null,
      week52Low: null, week52High: null, marketCap: null, pe: null, dividendYield: null, nextEarnings: null,
    },
  };
};

// a small in-memory cache: the `max` entries written last stay
export const remember = <V,>(cache: Map<string, V>, key: string, value: V, max = 20): void => {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > max) cache.delete(cache.keys().next().value as string);
};

// what "Ask AI about <ticker>" asks, in the sheet and in the search bar
export const askQuestion = (ticker: string): string => `What is moving ${ticker}, and what should I keep an eye on?`;

// A reference line's label goes to the right end when the price runs through it less there than at the left end (a tie stays left).
// points: the line in chart pixels; baseline: the label's text baseline; wide: its width.
export const labelAtEnd = (points: readonly (readonly [number, number])[], baseline: number, wide: number, left: number, right: number) => {
  const crowd = (from: number) => points.filter(([x, y]) => x >= from && x <= from + wide && Math.abs(y - (baseline - 4)) < 12).length;
  return crowd(right - wide) < crowd(left);
};
