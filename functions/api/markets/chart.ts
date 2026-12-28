// GET /api/markets/chart?symbol=^GSPC&range=1d|1w|1m|3m|1y|5y (default 1d) -> MarketSeries: intraday bars for 1d and 1w, closes for the rest, cut from
// the same five years of bars as /api/markets/detail. One upstream request at most. 400 for a symbol or range that is not listed, 502 without prices.
import { cached, TTL } from '../../_lib/cache';
import { errorJson, json } from '../../_lib/http';
import { MARKET_RANGES, closesFor, getBars, getMarketIntraday, marketOf } from '../../_lib/marketDetail';
import { rateLimited } from '../../_lib/ratelimit';
import type { Env } from '../../_lib/types';
import { BARS_TTL } from './detail';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const market = marketOf(params.get('symbol'));
  if (!market) return errorJson(400, 'invalid or unsupported symbol');
  const range = MARKET_RANGES.find((r) => r === (params.get('range') ?? '1d'));
  if (!range) return errorJson(400, `range must be one of ${MARKET_RANGES.join(', ')}`);
  const { symbol } = market;
  try {
    if (range === '1d' || range === '1w') {
      const ttl = range === '1d' ? TTL.intraday1d : TTL.intraday1w;
      return json(await cached(env, `markets:intraday:${symbol}:${range}`, ttl, () => getMarketIntraday(symbol, range)), ttl);
    }
    return json(closesFor(await cached(env, `markets:bars:${symbol}`, BARS_TTL, () => getBars(symbol)), range), BARS_TTL);
  } catch {
    return errorJson(502, 'chart unavailable');
  }
};
