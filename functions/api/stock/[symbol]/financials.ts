// GET /api/stock/NVDA/financials -> FinancialsResponse: the second tab of the stock sheet. Company accounts for a stock, issuer figures for a
// fund. Only the price is required (it says which of the two it is); every other source fails softly. At most 6 upstream calls, 12 with retries.
import { cached, TTL } from '../../../_lib/cache';
import { buildFinancials } from '../../../_lib/financials';
import { FUNDS } from '../../../_lib/funds';
import { errorJson, json } from '../../../_lib/http';
import { getFinnhubAnalysts, getFinnhubMetrics, getFinnhubSurprises } from '../../../_lib/providers/finnhub';
import { getYahooDetail, getYahooSeries, getYahooYear } from '../../../_lib/providers/yahoo';
import { rateLimited } from '../../../_lib/ratelimit';
import { avgVolume, dividendYield } from '../../../_lib/stockMath';
import { parseSymbols, regionOf } from '../../../_lib/symbols';
import type { Env } from '../../../_lib/types';
import type { FinancialsResponse } from '../../../../src/lib/apiTypes';

const TTL_WHOLE = 21_600;
const TTL_PARTIAL = 300; // a source failed: ask again soon

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  // not decoded: a percent sign is never part of a symbol
  const parsed = parseSymbols(new URL(request.url).pathname.split('/')[3] ?? null);
  if ('error' in parsed || parsed.symbols.length !== 1) return errorJson(400, 'invalid or unsupported symbol');
  const [symbol] = parsed.symbols;

  let price: Awaited<ReturnType<typeof getYahooDetail>>;
  try {
    price = await cached(env, `stock:price:${symbol}`, TTL.stockPrice, () => getYahooDetail(symbol));
  } catch {
    return errorJson(502, 'financials unavailable');
  }

  let failed = false;
  // wrapped in an object: cached() treats a bare null as a miss
  const soft = async <T>(key: string, get: () => Promise<T>): Promise<T | null> => {
    try {
      return (await cached(env, `financials:${key}:${symbol}`, TTL_WHOLE, async () => ({ value: await get() }))).value;
    } catch {
      failed = true;
      return null;
    }
  };
  const fund = price.type === 'ETF';
  const finnhub = !fund && !!env.FINNHUB_API_KEY && regionOf(symbol) === 'US';
  const [year, series, metrics, analysts, surprises] = await Promise.all([
    soft('year', () => cached(env, `stock:year:${symbol}`, TTL.stockYear, () => getYahooYear(symbol))), // shared with /api/stock
    fund ? null : soft('series', () => getYahooSeries(symbol)),
    finnhub ? soft('metrics', () => getFinnhubMetrics(env, symbol)) : null,
    finnhub ? soft('analysts', () => getFinnhubAnalysts(env, symbol)) : null,
    finnhub ? soft('surprises', () => getFinnhubSurprises(env, symbol)) : null,
  ]);
  const paid = year ? dividendYield(year.dividends, price.price) : null;

  if (!fund && !series && !metrics && !analysts && !surprises?.length) return errorJson(502, 'financials unavailable');
  const base = { symbol, asOf: price.asOf, dividendYield: paid };
  const body: FinancialsResponse = fund
    ? { kind: 'fund', ...base, facts: Object.hasOwn(FUNDS, symbol) ? FUNDS[symbol] : null }
    : {
        kind: 'company', ...base, analysts, surprises: surprises ?? [],
        ...buildFinancials({ price: price.price, currency: price.currency, sharesPerDay: (year && avgVolume(year.volumes, price.day)) ?? price.volume, series: series ?? {}, metrics }),
      };
  return json(body, failed ? TTL_PARTIAL : TTL_WHOLE);
};
