// GET /api/stock?symbol=NVDA -> StockDetail. Only the price is required (502 without it); every other source fails softly to null.
// Each source is cached on its own: price 60 s, the year of daily bars 6 h, fundamentals a day. At most 5 upstream calls.
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { finnhubProvider, getFinnhubValuation } from '../_lib/providers/finnhub';
import { getYahooDetail, getYahooFundamentals, getYahooYear } from '../_lib/providers/yahoo';
import { rateLimited } from '../_lib/ratelimit';
import { avgVolume, dividendYield, valuation } from '../_lib/stockMath';
import { parseSymbols, regionOf } from '../_lib/symbols';
import type { Env, StockDetail } from '../_lib/types';

const EARNINGS_DAYS = 90;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const soft = <T>(promise: Promise<T>): Promise<T | null> => promise.catch(() => null);

const nextEarnings = async (env: Env, symbol: string): Promise<StockDetail['nextEarnings']> => {
  const from = day(Date.now());
  // wrapped in an object: cached() treats a bare null as a miss
  const { next } = await cached(env, `stock:earnings:${symbol}:${from}`, TTL.earnings, async () => {
    const events = await finnhubProvider(env).getEarnings!(from, day(Date.now() + EARNINGS_DAYS * 86_400_000), [symbol]);
    const first = events.filter((e) => e.date >= from).sort((a, b) => a.date.localeCompare(b.date))[0];
    return { next: first ? { date: first.date, ...(first.hour && { hour: first.hour }), epsEstimate: first.epsEstimate } : null };
  });
  return next;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const parsed = parseSymbols(new URL(request.url).searchParams.get('symbol'));
  if ('error' in parsed || parsed.symbols.length !== 1) return errorJson(400, 'invalid or unsupported symbol');
  const [symbol] = parsed.symbols;

  let price: Awaited<ReturnType<typeof getYahooDetail>>;
  try {
    price = await cached(env, `stock:price:${symbol}`, TTL.stockPrice, () => getYahooDetail(symbol));
  } catch {
    return errorJson(502, 'stock unavailable');
  }

  const stock = price.type === 'Stock';
  const finnhub = stock && !!env.FINNHUB_API_KEY && regionOf(symbol) === 'US';
  const [year, fundamentals, earnings] = await Promise.all([
    soft(cached(env, `stock:year:${symbol}`, TTL.stockYear, () => getYahooYear(symbol))),
    stock ? soft(cached(env, `stock:fundamentals:${symbol}`, TTL.basicFinancials, () => getYahooFundamentals(symbol))) : null,
    finnhub ? soft(nextEarnings(env, symbol)) : null,
  ]);

  const average = year ? avgVolume(year.volumes, price.day) : null;
  const own = fundamentals ? valuation(price.price, price.currency, average ?? price.volume, fundamentals) : null;
  let marketCap = own?.marketCap ?? null;
  let pe = own?.pe ?? null;
  // Finnhub fills the gaps, but not for a likely ADR: the unit of its market cap is not certain there.
  if (finnhub && !own?.foreign && (marketCap === null || pe === null)) {
    const other = await soft(cached(env, `stock:valuation:${symbol}`, TTL.basicFinancials, () => getFinnhubValuation(env, symbol)));
    marketCap ??= other?.marketCap ?? null;
    // Yahoo knowing the company made a loss outranks a second-hand P/E
    if (!((fundamentals?.netIncome?.value ?? 0) < 0)) pe ??= other?.pe ?? null;
  }

  const { day: _day, ...quote } = price;
  const body: StockDetail = {
    ...quote,
    avgVolume: average,
    marketCap,
    pe,
    dividendYield: year ? dividendYield(year.dividends, price.price) : null,
    nextEarnings: earnings,
  };
  return json(body, TTL.stockPrice);
};
