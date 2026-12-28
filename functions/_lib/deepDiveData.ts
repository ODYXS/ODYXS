// The company sources behind the Deep Dive tab, shared with /api/portfolio/expected-growth: one place for the calls and their cache keys.
import { cached } from './cache';
import { getFinnhubDeep } from './providers/finnhub';
import type { FinnhubGrowth, FinnhubMetrics } from './providers/finnhub';
import { getYahooDeepSeries } from './providers/yahoo';
import type { YahooSeries } from './providers/yahoo';
import { regionOf } from './symbols';
import type { Env } from './types';

export const TTL_WHOLE = 21_600;
export const TTL_PARTIAL = 300; // a source failed: ask again soon

// An optional source, cached: null and one onFail call when it does not answer.
export type Soft = <T>(key: string, get: () => Promise<T>) => Promise<T | null>;
export const softSource = (env: Env, onFail: () => void): Soft => async (key, get) => {
  try {
    return await cached(env, key, TTL_WHOLE, get);
  } catch {
    onFail();
    return null;
  }
};

export type CompanySources = { series: YahooSeries; metrics: FinnhubMetrics | null; growth5: FinnhubGrowth | null };

// null without the accounts; Finnhub (US listings, with a key) only adds to them. At most 2 calls, 4 with retries.
export const companySources = async (env: Env, symbol: string, soft: Soft): Promise<CompanySources | null> => {
  const [series, finnhub] = await Promise.all([
    soft(`deep-dive:series:${symbol}`, () => getYahooDeepSeries(symbol)),
    env.FINNHUB_API_KEY && regionOf(symbol) === 'US' ? soft(`deep-dive:finnhub:${symbol}`, () => getFinnhubDeep(env, symbol)) : null,
  ]);
  return series && { series, metrics: finnhub?.multiples ?? null, growth5: finnhub?.growth5 ?? null };
};
