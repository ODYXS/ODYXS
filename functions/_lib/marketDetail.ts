// One index, macro gauge or sector ETF in depth (/api/markets/detail and /api/markets/chart), worked out from one Yahoo chart request: five years of
// daily bars. Only the symbols of the Markets tab are answered: `marketOf` is the allow list, and nothing here goes through the stock ticker rules.
import type { IntradayRange, MarketDetail, MarketKind, MarketRange, MarketSeries } from '../../src/lib/apiTypes';
import { annualisedVolatility } from '../../src/features/dashboard/riskMath';
import { ProviderError, fetchJson } from './backoff';
import { FUNDS } from './funds';
import { GAUGES, INDICES, SECTORS, figureOf, monthsBefore, settledBefore } from './markets';
import type { Series, Timed } from './markets';
import { HEADERS, getYahooIntraday, localDay } from './providers/yahoo';
import { currencyIn, num } from './providers/util';
import { dividendYield } from './stockMath';

export type Market = { symbol: string; name: string; kind: MarketKind };

const MARKETS: Market[] = ([['index', INDICES], ['gauge', GAUGES], ['sector', SECTORS]] as const).flatMap(([kind, list]) => list.map(([symbol, name]) => ({ symbol, name, kind })));
export const marketOf = (raw: string | null): Market | null => MARKETS.find((m) => m.symbol === raw) ?? null;

// The fund in funds.ts that tracks the index: its holdings, sectors and dividends stand in for it, and the sheet names it. No entry = nothing to show.
const STAND_IN: Partial<Record<string, string>> = { '^GSPC': 'SPY', '^NDX': 'QQQ', '^FCHI': 'CAC.PA' };
export const standInOf = (symbol: string): string | null => STAND_IN[symbol] ?? null;

export type Bar = { t: string; o: number | null; h: number | null; l: number | null; c: number };
export type Bars = { bars: Bar[]; series: Series; currency: string; dividends: { t: number; amount: number }[] };

type Column = 'open' | 'high' | 'low' | 'close';
type Chart = {
  meta?: Record<string, unknown>; timestamp?: unknown; indicators?: { quote?: Partial<Record<Column, unknown>>[] };
  events?: { dividends?: Record<string, { amount?: unknown; date?: unknown }> };
};

// zero is Yahoo's "no figure" (the 10-year yield often has it for the day's range)
const positive = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};

// Bars by exchange date, empty ones dropped; the latest price stands for its own day, as on the tile.
export const parseBars = (body: unknown): Bars => {
  const result = (body as { chart?: { result?: Chart[] | null } })?.chart?.result?.[0];
  const { meta, timestamp: stamps } = result ?? {};
  const [price, time] = [positive(meta?.regularMarketPrice), num(meta?.regularMarketTime)];
  if (!meta || !Array.isArray(stamps) || price === null || time === null) throw new ProviderError('no data');
  const quote = result?.indicators?.quote?.[0];
  const at = (column: Column, i: number) => positive((quote?.[column] as unknown[] | undefined)?.[i]);
  const day = (seconds: number) => localDay(seconds, meta.exchangeTimezoneName, num(meta.gmtoffset));
  const byDay = new Map<string, Bar>();
  stamps.forEach((ts, i) => {
    const seconds = num(ts);
    const c = at('close', i);
    if (seconds !== null && c !== null) byDay.set(day(seconds), { t: day(seconds), o: at('open', i), h: at('high', i), l: at('low', i), c });
  });
  const today = day(time);
  byDay.set(today, { t: today, o: null, h: null, l: null, ...byDay.get(today), c: price });
  const bars = [...byDay.values()].sort((a, b) => a.t.localeCompare(b.t));
  const regular = (meta.currentTradingPeriod as { regular?: { start?: unknown; end?: unknown } } | undefined)?.regular;
  const [start, end] = [num(regular?.start), num(regular?.end)];
  return {
    bars,
    series: { points: bars.map((b) => [b.t, b.c]), time: time * 1000, session: start === null || end === null ? null : [start * 1000, end * 1000], name: null, previous: settledBefore(meta, price) },
    currency: currencyIn(meta.currency, 'USD'),
    dividends: Object.values(result?.events?.dividends ?? {}).flatMap((d) => {
      const [t, amount] = [num(d?.date), positive(d?.amount)];
      return t === null || amount === null ? [] : [{ t, amount }];
    }),
  };
};
export const getBars = async (symbol: string): Promise<Bars> =>
  parseBars(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5y&events=div`, { headers: HEADERS }));

const MIN_SESSIONS = 200; // fewer closes than this is not a year
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
// from the last close on or before `day`, so a chart's change is the change written next to it; null when the history is shorter
const since = (bars: Bar[], day: string): Bar[] | null => {
  const after = bars.findIndex((b) => b.t > day);
  return after < 1 ? null : bars.slice(after - 1);
};

// percentile: the share of the year's daily closes that were lower than the latest one. volatility: of the year's daily changes, a year; percent,
// but basis points for the yield, whose change in percent of itself says little.
export const statsOf = (symbol: string, { bars }: Bars) => {
  const last = bars[bars.length - 1];
  const year = since(bars, monthsBefore(last.t, 12));
  if (!year || year.length < MIN_SESSIONS) return { y1: null, low52: null, high52: null, percentile: null, volatility: null };
  const inside = year.slice(1); // the first close is the one the year is measured from
  const moves = inside.map((b, i) => (symbol === '^TNX' ? b.c - year[i].c : b.c / year[i].c - 1));
  return {
    y1: (last.c / year[0].c - 1) * 100,
    low52: Math.min(...inside.map((b) => Math.min(b.l ?? b.c, b.c))),
    high52: Math.max(...inside.map((b) => Math.max(b.h ?? b.c, b.c))),
    percentile: (inside.slice(0, -1).filter((b) => b.c < last.c).length / (inside.length - 1)) * 100,
    volatility: annualisedVolatility(moves, symbol === 'BTC-USD' ? 365 : 252), // bitcoin trades every day
  };
};

// `income`: the bars of the stand-in fund, or null when it did not answer
export const buildDetail = ({ symbol, name, kind }: Market, own: Bars, income: Bars | null, now = Date.now()): Timed<MarketDetail> => {
  const { spark: _spark, month: _month, open, value, change, ...figure } = figureOf(symbol, name, own.series);
  const last = own.bars[own.bars.length - 1];
  const yields = kind === 'sector' ? { symbol, from: own } : income && standInOf(symbol) ? { symbol: standInOf(symbol)!, from: income } : null;
  const paid = yields && dividendYield(yields.from.dividends, yields.from.bars[yields.from.bars.length - 1].c, now);
  const fund = kind === 'sector' ? symbol : standInOf(symbol); // a sector row is a fund itself
  const spy = FUNDS.SPY;
  const weight = kind === 'sector' ? spy.sectors?.rows.find(([s]) => s === (name === 'Technology' ? 'Information Technology' : name))?.[1] : undefined;
  return {
    kind, ...figure, open, value: value!, change,
    previous: change === null ? null : value! - change,
    opened: last.o, dayLow: last.l, dayHigh: last.h,
    ...statsOf(symbol, own),
    dividend: yields && paid !== null ? { pct: paid!, of: yields.symbol } : null,
    fund: fund ? { symbol: fund, name: FUNDS[fund].name, ofIndex: FUNDS[fund].ofIndex, holdings: FUNDS[fund].holdings, sectors: FUNDS[fund].sectors, pe: FUNDS[fund].pe } : null,
    inIndex: weight === undefined || !spy.sectors ? null : { pct: weight, asOf: spy.sectors.asOf },
    // the ten largest of every fund in the table, so the overlap is worked out in the browser
    weights: kind === 'index' ? Object.fromEntries(Object.entries(FUNDS).map(([s, f]) => [s, f.holdings])) : {},
  };
};

// ---- the chart ----

export const MARKET_RANGES: readonly MarketRange[] = ['1d', '1w', '1m', '3m', '1y', '5y'];
const MONTHS: Partial<Record<MarketRange, number>> = { '1m': 1, '3m': 3, '1y': 12 };
const monday = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
};

// daily closes, or for five years the last close of each week, dated by its Monday as on the stock chart
export const closesFor = ({ bars, currency }: Bars, range: Exclude<MarketRange, IntradayRange>): MarketSeries => {
  const months = MONTHS[range];
  const points = months
    ? (since(bars, monthsBefore(bars[bars.length - 1].t, months)) ?? bars).map((b) => ({ t: b.t, c: round4(b.c) }))
    : [...new Map(bars.map((b) => [monday(b.t), round4(b.c)]))].map(([t, c]) => ({ t, c }));
  return { range, currency, previousClose: null, timeZone: 'UTC', points };
};

export const getMarketIntraday = async (symbol: string, range: IntradayRange): Promise<MarketSeries> => {
  const { symbol: _symbol, ...series } = await getYahooIntraday(symbol, range);
  return series;
};
