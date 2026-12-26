// Finnhub and Twelve Data say nothing about the kind of asset: it comes from Yahoo's chart metadata, kept a week per symbol.
import { TTL, cached } from './cache';
import { yahooProvider } from './providers/yahoo';
import type { Env, Quote } from './types';

// shortcut: at most this many first-time lookups per request (the free plan allows 50 subrequests); the rest follow on later polls
export const NEW_PER_REQUEST = 10;

export const withTypes = async (env: Env, quotes: Quote[]): Promise<Quote[]> => {
  let budget = NEW_PER_REQUEST;
  return Promise.all(
    quotes.map(async (q) => {
      if (q.type || q.source === 'yahoo') return q; // Yahoo's own answer already says what it knows
      try {
        const type = await cached(env, `type:${q.symbol}`, TTL.names, async () => {
          if (budget-- <= 0) throw new Error('later');
          const [hit] = await yahooProvider.getQuotes([q.symbol]);
          return hit.type ?? 'other'; // "neither" is an answer too, so it is kept
        });
        return type === 'other' ? q : { ...q, type };
      } catch {
        return q; // a quote without a type is still a quote
      }
    }),
  );
};
