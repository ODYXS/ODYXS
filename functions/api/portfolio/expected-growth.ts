// GET /api/portfolio/expected-growth?tickers=NVDA,VOO (at most 8) -> { estimates, errors, asOf }: an indicative yearly growth rate per ticker,
// worked out by _lib/expectedGrowth.ts. Only ticker symbols arrive here: what is held, and how much, stays in the browser, which does the weighting.
// Each estimate is cached 24 h on its own; one that misses an optional source is answered but not kept.
// Upstream calls, each counted twice for its single retry, stay under the free plan's 50: a company takes 3 (prices, accounts, Finnhub), a new
// listing 3 (prices, sector, benchmark) and, when there is room, a 4th for its daily closes.
import { ProviderError } from '../../_lib/backoff';
import { cached } from '../../_lib/cache';
import { buildDeepDive } from '../../_lib/deepDive';
import { companySources, softSource, TTL_PARTIAL } from '../../_lib/deepDiveData';
import { benchmarkEstimate, benchmarkFor, companyEstimate, dailySigma, fundEstimate, pastOf } from '../../_lib/expectedGrowth';
import { errorJson, json } from '../../_lib/http';
import { getYahooDecade, getYahooTotalReturn } from '../../_lib/providers/yahoo';
import { lookupInfo } from '../../_lib/providers/yahooSearch';
import { rateLimited } from '../../_lib/ratelimit';
import { dividendYield } from '../../_lib/stockMath';
import { parseSymbols } from '../../_lib/symbols';
import type { Env } from '../../_lib/types';
import type { ExpectedGrowthResponse, GrowthEstimate } from '../../../src/lib/apiTypes';

const MAX_TICKERS = 8;
const TTL_DAY = 86_400;
const MAX_CALLS = 48;
const CALLS_EACH = 6; // 3 sources and their retries

// carries an estimate past cached(), which must not keep it for a day
class Incomplete extends Error {
  constructor(readonly estimate: GrowthEstimate) { super(); }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const parsed = parseSymbols(new URL(request.url).searchParams.get('tickers'));
  if ('error' in parsed || parsed.symbols.length > MAX_TICKERS) return errorJson(400, `tickers must be 1 to ${MAX_TICKERS} supported symbols`);
  const { symbols } = parsed;

  let spare = Math.floor((MAX_CALLS - symbols.length * CALLS_EACH) / 2);
  const asked = new Map<string, ReturnType<typeof load>>(); // several new listings can share one benchmark
  const load = (symbol: string) => cached(env, `growth:past:${symbol}`, TTL_DAY, async () => {
    const { history, dividends, ...listing } = await getYahooDecade(symbol);
    return { ...listing, past: pastOf(history), dividendYield: dividendYield(dividends, listing.price) };
  });
  const listingOf = (symbol: string) => {
    if (!asked.has(symbol)) asked.set(symbol, load(symbol));
    return asked.get(symbol)!;
  };

  const estimate = async (symbol: string): Promise<GrowthEstimate> => {
    let failed = false;
    const soft = softSource(env, () => { failed = true; });
    const { past, price, currency, type, volume, dividendYield: paid } = await listingOf(symbol);
    const benchmark = async () => {
      const daily = spare-- > 0 ? soft(`growth:sigma:${symbol}`, async () => ({ sigma: dailySigma(await getYahooTotalReturn(symbol)) })) : null;
      if (!daily) failed = true;
      const fund = benchmarkFor(type === 'ETF' ? null : await soft(`name:v2:${symbol}`, () => lookupInfo(symbol))); // shared with /api/names
      const base = fundEstimate((await listingOf(fund)).past);
      if (!base) throw new ProviderError('no data');
      return benchmarkEstimate(fund, base, (await daily)?.sigma ?? null);
    };
    const company = async () => {
      const sources = await companySources(env, symbol, soft);
      const figures = sources && buildDeepDive({ price, currency, sharesPerDay: volume, ...sources });
      return companyEstimate(past, figures && { revenue: figures.growth.revenue.y3 ?? figures.growth.revenue.y5, implied: figures.implied.growth, dividendYield: paid });
    };
    const known = past.cagr === null ? null : type === 'ETF' ? fundEstimate(past) : await company();
    const out = { symbol, price, currency, ...(known ?? await benchmark()) };
    if (failed) throw new Incomplete(out);
    return out;
  };

  let partial = false;
  const settled = await Promise.allSettled(symbols.map((symbol) => cached(env, `growth:${symbol}`, TTL_DAY, () => estimate(symbol)).catch((err: unknown) => {
    if (!(err instanceof Incomplete)) throw err;
    partial = true;
    return err.estimate;
  })));
  const estimates: GrowthEstimate[] = [];
  const errors: ExpectedGrowthResponse['errors'] = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') estimates.push(r.value);
    else errors.push({ symbol: symbols[i], reason: `yahoo: ${r.reason instanceof ProviderError ? r.reason.message : 'upstream error'}` });
  });
  if (estimates.length === 0) return errorJson(502, 'expected growth unavailable');
  return json({ estimates, errors, asOf: new Date().toISOString() } satisfies ExpectedGrowthResponse, partial || errors.length > 0 ? TTL_PARTIAL : TTL_DAY);
};
