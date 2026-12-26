// GET /api/intraday?symbol=NVDA&range=1d|1w (default 1d) -> IntradayResponse: 5-minute bars of the last session, or 30-minute bars of the
// last 5 sessions. Cached 1 min (1d) or 10 min (1w). 400 on bad input, 502 when there is nothing to draw.
import { cached, TTL } from '../_lib/cache';
import { errorJson, json } from '../_lib/http';
import { getYahooIntraday } from '../_lib/providers/yahoo';
import { rateLimited } from '../_lib/ratelimit';
import { parseSymbols } from '../_lib/symbols';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const params = new URL(request.url).searchParams;
  const range = (params.get('range') ?? '1d').toLowerCase();
  if (range !== '1d' && range !== '1w') return errorJson(400, 'range must be one of 1d, 1w');
  const parsed = parseSymbols(params.get('symbol'));
  if ('error' in parsed || parsed.symbols.length !== 1) return errorJson(400, 'invalid or unsupported symbol');
  const [symbol] = parsed.symbols;
  const ttl = range === '1d' ? TTL.intraday1d : TTL.intraday1w;
  try {
    return json(await cached(env, `intraday:${symbol}:${range}`, ttl, () => getYahooIntraday(symbol, range)), ttl);
  } catch {
    return errorJson(502, 'intraday unavailable');
  }
};
