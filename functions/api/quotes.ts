// GET /api/quotes?symbols=AAPL,MC.PA -> { quotes, errors }. Partial success is normal; 400 on bad input.
import { cached, TTL } from '../_lib/cache';
import { providersFor, runChain } from '../_lib/chain';
import { errorJson, json } from '../_lib/http';
import { withTypes } from '../_lib/quoteTypes';
import { rateLimited } from '../_lib/ratelimit';
import { parseSymbols } from '../_lib/symbols';
import type { Env } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const parsed = parseSymbols(new URL(request.url).searchParams.get('symbols'));
  if ('error' in parsed) return errorJson(400, parsed.error);
  const body = await cached(env, `quotes:${[...parsed.symbols].sort().join(',')}`, TTL.quotes, async () => {
    const found = await runChain(parsed.symbols, providersFor(env));
    return { ...found, quotes: await withTypes(env, found.quotes) };
  });
  return json(body, body.quotes.length > 0 ? TTL.quotes : 0);
};
