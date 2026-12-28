// The buy date a screenshot does not print: the last day the ticker traded at the buy price, from Yahoo's daily bars. Always an estimate
// (an average cost over several buys has no single day), so the answer says how the day was found. Only the ticker is sent, and any failure
// (no bars, no exchange rate, an unknown currency) leaves the date empty.
import type { InferredDate, ScreenshotPosition } from '../../src/lib/apiTypes';
import { cached, TTL } from './cache';
import { FX_CURRENCIES } from './currencies';
import { frankfurterProvider } from './providers/frankfurter';
import { num } from './providers/util';
import { HEADERS } from './providers/yahoo';
import { priceRow } from './screenshot';
import type { ReadRow } from './screenshot';
import type { Env } from './types';

export type Bar = { t: number; open: number; high: number; low: number; close: number }; // t: unix seconds
export type Chart = { currency: string; price: number | null; zone: string; bars: Bar[] }; // price: the live one; bars ascending
type Rates = Record<string, number>; // units for one euro

const TOLERANCE = 0.005; // rounding and spreads
const CLOSEST_MAX = 0.05; // further than this, the closest day says nothing
const STEP_MS = 4000;

// The last day whose range holds the price, else the last overnight gap over it.
export const reachedOn = (price: number, bars: Bar[]): { bar: Bar; match: InferredDate['match'] } | null => {
  const traded = bars.filter((b) => b.low * (1 - TOLERANCE) <= price && price <= b.high * (1 + TOLERANCE)).at(-1);
  if (traded) return { bar: traded, match: 'traded' };
  const crossed = bars.filter((b, i) => i > 0 && (bars[i - 1].close - price) * (b.open - price) <= 0).at(-1);
  return crossed ? { bar: crossed, match: 'crossed' } : null;
};

// The day with the nearest close, the most recent of equals; null when even that one is far off.
export const closestTo = (price: number, bars: Bar[]): { bar: Bar; match: InferredDate['match'] } | null => {
  const off = (b: Bar) => Math.abs(b.close - price);
  const bar = bars.reduce<Bar | null>((best, b) => (best && off(best) < off(b) ? best : b), null);
  return bar && off(bar) <= price * CLOSEST_MAX ? { bar, match: 'closest' } : null;
};

// null without both rates: never a made-up one. Codes are compared as written, so GBp (pence) is not GBP.
export const convert = (amount: number, from: string, to: string, rates: Rates | null): number | null => {
  if (from === to) return amount;
  const [a, b] = [rates?.[from], rates?.[to]];
  return a && b ? (amount / a) * b : null;
};

// Yahoo chart body -> the listing's own currency, live price and complete daily bars. Throws when unusable.
export const parseChart = (body: unknown): Chart => {
  type Result = { meta?: Record<string, unknown>; timestamp?: unknown[]; indicators?: { quote?: Record<string, unknown[] | undefined>[] } };
  const result = (body as { chart?: { result?: Result[] | null } })?.chart?.result?.[0];
  const { currency, exchangeTimezoneName: zone, regularMarketPrice } = result?.meta ?? {};
  if (typeof currency !== 'string' || typeof zone !== 'string') throw new Error('no data');
  const quote = result?.indicators?.quote?.[0];
  const bars = (result?.timestamp ?? []).flatMap((ts, i): Bar[] => {
    const [t, open, high, low, close] = [ts, quote?.open?.[i], quote?.high?.[i], quote?.low?.[i], quote?.close?.[i]].map(num);
    return t && open && high && low && close && low > 0 ? [{ t, open, high, low, close }] : [];
  });
  return { currency, price: num(regularMarketPrice), zone, bars };
};

const late = () => new Promise<null>((resolve) => setTimeout(resolve, STEP_MS, null));

// One request per symbol, no retry (they are counted). A symbol that failed or is late is simply not in the map.
export const loadCharts = async (symbols: string[], range: '1y' | '5y'): Promise<Map<string, Chart>> => {
  const found = new Map<string, Chart>();
  if (symbols.length === 0) return found;
  const signal = AbortSignal.timeout(STEP_MS);
  const all = symbols.map(async (symbol) => {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`, { headers: HEADERS, signal });
    if (res.ok) found.set(symbol, parseChart(await res.json()));
    else await res.body?.cancel();
  });
  await Promise.race([Promise.allSettled(all), late()]);
  return new Map(found);
};

const loadRates = (env: Env): Promise<Rates | null> => {
  const rates = cached<Rates>(env, 'shot-fx:EUR', TTL.fx, async () => ({ ...(await frankfurterProvider.getRates('EUR', FX_CURRENCIES.filter((c) => c !== 'EUR'))).rates, EUR: 1 }));
  return Promise.race([rates.catch(() => null), late()]);
};

type Ask = { ticker: string; price: number; currency: string };
// a buy price in a known currency, no printed date, and a ticker on the market the screenshot shows
const askOf = ({ listing }: ReadRow, p: ScreenshotPosition): Ask | null => {
  const currency = p.derived?.currency ?? p.currency;
  return listing && p.ticker && p.buyDate === null && p.buyPrice !== null && currency ? { ticker: p.ticker, price: p.buyPrice, currency } : null;
};
export const datesNeeded = (rows: ReadRow[]): string[] => [...new Set(rows.flatMap((r) => askOf(r, priceRow(r))?.ticker ?? []))];

// positions[i] was made from rows[i]. year: the 1y charts already loaded. spare: how many more requests may be made for 5y ones.
export const inferDates = async (env: Env, rows: ReadRow[], positions: ScreenshotPosition[], year: Map<string, Chart>, spare: number): Promise<ScreenshotPosition[]> => {
  const asks = positions.map((p, i) => askOf(rows[i], p));
  const foreign = asks.some((a) => a && year.has(a.ticker) && year.get(a.ticker)!.currency !== a.currency);
  const rates = foreign ? await loadRates(env) : null;
  const priced = asks.map((a) => {
    const chart = a && year.get(a.ticker);
    const price = chart ? convert(a.price, a.currency, chart.currency, rates) : null;
    return a && chart && price !== null ? { ...a, chart, price, hit: reachedOn(price, chart.bars) } : null;
  });
  const older = await loadCharts([...new Set(priced.flatMap((a) => (a && !a.hit ? [a.ticker] : [])))].slice(0, spare), '5y');
  return positions.map((p, i) => {
    const a = priced[i];
    const bars = a && older.get(a.ticker)?.bars;
    const hit = a?.hit ?? (a && bars ? reachedOn(a.price, bars) ?? closestTo(a.price, bars) : null);
    if (!a || !hit) return p;
    try {
      const buyDate = new Intl.DateTimeFormat('en-CA', { timeZone: a.chart.zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(hit.bar.t * 1000));
      return { ...p, buyDate, inferred: { match: hit.match, price: a.price, currency: a.chart.currency, ...(a.currency !== a.chart.currency && { convertedFrom: a.currency }) } };
    } catch {
      return p; // an unknown time zone: the day is not known
    }
  });
};
