// "Auto (from your tickers)": the yearly rate the projection assumes, the per-ticker estimates of /api/portfolio/expected-growth weighted by what
// each holding is worth now. Pure: it runs in the browser, so only ticker symbols ever leave it. Cash is not part of it: the projection counts it at 0%.
import type { GrowthEstimate } from '../../lib/apiTypes';
import { DEFAULT_GROWTH } from './evolutionMath';
import type { QueuedBuy } from './evolutionMath';

export const MAX_SPREAD = 10; // percentage points either side of an estimate

// weight: % of the priced holdings; null = a next buy, not held money
export type GrowthRow = { ticker: string; weight: number | null; rate: number; label: string };
export type AutoGrowth = { rate: number; spread: number; queue: QueuedBuy[]; rows: GrowthRow[] };

const round1 = (n: number) => Math.round(n * 10) / 10;

// holdings and queue amounts in one currency. null: no holding has an estimate. A ticker without one counts at the default rate, and its row says so.
export const autoGrowth = (holdings: { ticker: string; value: number }[], queued: { ticker: string; amount: number }[], estimates: Record<string, GrowthEstimate>): AutoGrowth | null => {
  const of = (ticker: string) => {
    const e = estimates[ticker.toUpperCase()];
    return e
      ? { rate: e.rate, spread: e.sigma === null ? MAX_SPREAD : Math.min(e.sigma / 2, MAX_SPREAD), label: e.label }
      : { rate: DEFAULT_GROWTH, spread: MAX_SPREAD, label: `No estimate: ${DEFAULT_GROWTH}% assumed` };
  };
  const total = holdings.reduce((sum, h) => sum + h.value, 0);
  if (!(total > 0) || !holdings.some((h) => estimates[h.ticker.toUpperCase()])) return null;
  const blend = (key: 'rate' | 'spread') => round1(holdings.reduce((sum, h) => sum + h.value * of(h.ticker)[key], 0) / total);
  const row = (ticker: string, weight: number | null): GrowthRow => ({ ticker, weight, rate: of(ticker).rate, label: of(ticker).label });
  return {
    rate: blend('rate'),
    spread: blend('spread'),
    queue: queued.map(({ ticker, amount }) => ({ amount, rate: of(ticker).rate, spread: of(ticker).spread })),
    rows: [...holdings.map((h) => row(h.ticker, (h.value / total) * 100)), ...queued.map((q) => row(q.ticker, null))],
  };
};
