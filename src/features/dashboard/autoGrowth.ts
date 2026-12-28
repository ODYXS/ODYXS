// "Auto (from holdings)": the yearly rate the projection assumes, taken from the price history of what is held. Pure: it runs in the browser, so only
// ticker symbols ever leave it (the /api/history request). Cash is not part of it: the projection already counts cash at 0%.
import type { HistorySeries } from '../../lib/apiTypes';
import { convert } from '../../lib/currency';
import type { Rates } from '../../lib/currency';
import type { Position } from '../../lib/portfolio';
import { DEFAULT_GROWTH } from './evolutionMath';

export const AUTO_MIN = 4;
export const AUTO_MAX = 15;

const YEAR = 365.25 * 86_400_000;

// rate: % a year, one decimal; since: the oldest close used; counted: tickers in the figure; short: those of them taken at the baseline
export type AutoGrowth = { rate: number; since: string; counted: number; short: number };

export const autoGrowth = (positions: Position[], histories: Record<string, HistorySeries>, rates: Rates, displayCurrency: string): AutoGrowth | null => {
  let total = 0;
  let weighted = 0;
  let since = '';
  const counted = new Set<string>();
  const short = new Set<string>();
  for (const p of positions) {
    const symbol = p.ticker.toUpperCase();
    const h = histories[symbol];
    const first = h?.points[0];
    const last = h?.points[h.points.length - 1];
    const worth = h && last && h.currency === p.currency ? convert(p.quantity * last.c, p.currency, displayCurrency, rates) : null;
    if (!first || !last || !worth || !(first.c > 0)) continue; // no price: it has no weight either
    const years = (Date.parse(last.t) - Date.parse(first.t)) / YEAR;
    // under a year, annualising turns a good month into a wild yearly figure (a day short of 365 still counts: weekly closes)
    const enough = years >= 0.99;
    const yearly = enough ? Math.min(AUTO_MAX, Math.max(AUTO_MIN, ((last.c / first.c) ** (1 / years) - 1) * 100)) : DEFAULT_GROWTH;
    total += worth;
    weighted += worth * yearly;
    counted.add(symbol);
    if (!enough) short.add(symbol);
    if (!since || first.t < since) since = first.t;
  }
  return total > 0 ? { rate: Math.round((weighted / total) * 10) / 10, since, counted: counted.size, short: short.size } : null;
};
