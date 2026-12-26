// "Your month in 30 seconds": which month to look back on, and its parts. Pure. A part without its data is null and is left out, never guessed.
import type { HistorySeries } from '../../lib/apiTypes';
import { parisDay } from '../../lib/macroDates';
import type { Position } from '../../lib/portfolio';
import type { MonthLog } from '../portfolio/monthLog';

const LAST_DAYS = 3;
const FIRST_DAYS = 5;

const first = (y: number, month0: number) => new Date(Date.UTC(y, month0, 1)).toISOString().slice(0, 10);

// the month to recap (YYYY-MM-01) in its last 3 days and the first 5 of the next one, Paris time; null the rest of the time
export const wrapMonth = (now: Date): string | null => {
  const [y, m, d] = parisDay(now).split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d > days - LAST_DAYS ? first(y, m - 1) : d <= FIRST_DAYS ? first(y, m - 2) : null;
};

export const monthAfter = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return first(y, m);
};

export const monthName = (month: string): string => new Date(`${month}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });

export type Mover = { ticker: string; pct: number };

// Price change over the month, from the last close before it to its last close so far. Only tickers held since before the month began count: for the
// others the change would not be the user's. worst is null with a single ticker.
export const movers = (positions: Pick<Position, 'ticker' | 'buy_date'>[], histories: Record<string, HistorySeries>, month: string): { best: Mover; worst: Mover | null } | null => {
  const end = monthAfter(month);
  const held = [...new Set(positions.filter((p) => p.buy_date < month).map((p) => p.ticker.toUpperCase()))];
  const list = held.flatMap((ticker): Mover[] => {
    const points = histories[ticker]?.points ?? [];
    const from = points.filter((p) => p.t < month).at(-1);
    const to = points.filter((p) => p.t >= month && p.t < end).at(-1);
    return from && to && from.c > 0 ? [{ ticker, pct: (to.c / from.c - 1) * 100 }] : [];
  }).sort((a, b) => b.pct - a.pct);
  if (list.length === 0) return null;
  return { best: list[0], worst: list.length > 1 ? list[list.length - 1] : null };
};

export type Trend = { from: number; to: number; word: 'improving' | 'rising' | 'unchanged' };

// the score noted that month against the last one noted before it
export const riskTrend = (rows: readonly MonthLog[], month: string): Trend | null => {
  const to = rows.find((r) => r.month === month)?.risk_score ?? null;
  const from = rows.filter((r) => r.month < month && r.risk_score !== null).at(-1)?.risk_score ?? null;
  return from === null || to === null ? null : { from, to, word: to < from ? 'improving' : to > from ? 'rising' : 'unchanged' };
};
