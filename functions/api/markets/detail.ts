// GET /api/markets/detail?symbol=^GSPC -> MarketDetail: the figures of the sheet behind a tile of the Markets tab. 400 for any symbol that is not on
// that tab, 502 without prices. At most 2 upstream requests (the symbol, and the fund whose dividends stand in for an index), 4 with retries.
// Nothing about the user is part of the request: the overlap and the impact notes are worked out in the browser.
import { cached } from '../../_lib/cache';
import { errorJson, json } from '../../_lib/http';
import { buildDetail, getBars, marketOf, standInOf } from '../../_lib/marketDetail';
import { withOpen } from '../../_lib/markets';
import { rateLimited } from '../../_lib/ratelimit';
import type { Env } from '../../_lib/types';
import type { MarketDetail } from '../../../src/lib/apiTypes';

export const BARS_TTL = 300; // like the tiles

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const market = marketOf(new URL(request.url).searchParams.get('symbol'));
  if (!market) return errorJson(400, 'invalid or unsupported symbol');
  const bars = (symbol: string) => cached(env, `markets:bars:${symbol}`, BARS_TTL, () => getBars(symbol));
  const fund = standInOf(market.symbol);
  const [own, income] = await Promise.all([bars(market.symbol).catch(() => null), fund ? bars(fund).catch(() => null) : null]);
  if (!own) return errorJson(502, 'market unavailable');
  return json(withOpen<MarketDetail>(buildDetail(market, own, income), Date.now()), fund && !income ? 0 : BARS_TTL);
};
