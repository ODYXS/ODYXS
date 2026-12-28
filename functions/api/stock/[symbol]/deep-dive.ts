// GET /api/stock/NVDA/deep-dive -> DeepDiveResponse: the third tab of the stock sheet. Only the price is required (it says whether this is a fund);
// every other source fails softly. At most 4 upstream calls, 8 with retries. The user's portfolio is never part of the request: the fit and the
// overlap are worked out in the browser.
import { cached, TTL } from '../../../_lib/cache';
import { buildDeepDive, fundSpan, RISK_FREE_PCT } from '../../../_lib/deepDive';
import { FUNDS } from '../../../_lib/funds';
import { errorJson, json } from '../../../_lib/http';
import { getFinnhubDeep } from '../../../_lib/providers/finnhub';
import { getYahooDeepSeries, getYahooDetail, getYahooTotalReturn, getYahooYear } from '../../../_lib/providers/yahoo';
import { rateLimited } from '../../../_lib/ratelimit';
import { avgVolume } from '../../../_lib/stockMath';
import { parseSymbols, regionOf } from '../../../_lib/symbols';
import type { Env } from '../../../_lib/types';
import type { DeepDiveResponse } from '../../../../src/lib/apiTypes';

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
    return errorJson(502, 'deep dive unavailable');
  }

  let failed = false;
  const soft = async <T>(key: string, get: () => Promise<T>): Promise<T | null> => {
    try {
      return await cached(env, key, TTL_WHOLE, get);
    } catch {
      failed = true;
      return null;
    }
  };
  const base = { symbol, asOf: price.asOf, listing: price.currency };
  let body: DeepDiveResponse;
  if (price.type === 'ETF') {
    // the spans, not the 1250 closes behind them, are what is kept
    const past = await soft(`deep-dive:past:${symbol}`, async () => {
      const history = await getYahooTotalReturn(symbol);
      return { adjusted: history.adjusted, y3: fundSpan(history, 3), y5: fundSpan(history, 5) };
    });
    body = { kind: 'fund', ...base, riskFreePct: RISK_FREE_PCT, ...(past ?? { adjusted: false, y3: null, y5: null }), holdings: Object.fromEntries(Object.entries(FUNDS).map(([s, f]) => [s, f.holdings])) };
  } else {
    const [year, series, finnhub] = await Promise.all([
      soft(`stock:year:${symbol}`, () => getYahooYear(symbol)), // shared with /api/stock
      soft(`deep-dive:series:${symbol}`, () => getYahooDeepSeries(symbol)),
      env.FINNHUB_API_KEY && regionOf(symbol) === 'US' ? soft(`deep-dive:finnhub:${symbol}`, () => getFinnhubDeep(env, symbol)) : null,
    ]);
    if (!series) return errorJson(502, 'deep dive unavailable'); // nothing here can be worked out without the accounts
    body = {
      kind: 'company', ...base,
      ...buildDeepDive({ price: price.price, currency: price.currency, sharesPerDay: (year && avgVolume(year.volumes, price.day)) ?? price.volume, series, metrics: finnhub?.multiples ?? null, growth5: finnhub?.growth5 ?? null }),
    };
  }
  return json(body, failed ? TTL_PARTIAL : TTL_WHOLE);
};
