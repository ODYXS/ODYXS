// The next earnings date of one US stock, shared by /api/stock and Ask AI (same cache entry, 6 h). Throws when Finnhub fails, null = none in 90 days.
import { cached, TTL } from './cache';
import { finnhubProvider } from './providers/finnhub';
import type { Env, StockDetail } from './types';

const EARNINGS_DAYS = 90;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const nextEarnings = async (env: Env, symbol: string): Promise<StockDetail['nextEarnings']> => {
  const from = day(Date.now());
  // wrapped in an object: cached() treats a bare null as a miss
  const { next } = await cached(env, `stock:earnings:${symbol}:${from}`, TTL.earnings, async () => {
    const events = await finnhubProvider(env).getEarnings!(from, day(Date.now() + EARNINGS_DAYS * 86_400_000), [symbol]);
    const first = events.filter((e) => e.date >= from).sort((a, b) => a.date.localeCompare(b.date))[0];
    return { next: first ? { date: first.date, ...(first.hour && { hour: first.hour }), epsEstimate: first.epsEstimate } : null };
  });
  return next;
};
