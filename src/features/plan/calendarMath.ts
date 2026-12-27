// "The next dates that matter to you": next earnings of the user's tickers (same-day quarters merged), the monthly contribution and the macro dates, merged. Pure.
// The plan stores no contribution day: what is not logged yet is due by the last day of this month, once logged it is next month's turn.
// Every day is a Europe/Paris calendar day.
import type { EarningsEvent } from '../../lib/apiTypes';
import { nextMacroDates, parisDay } from '../../lib/macroDates';
import { mergeSameDay } from '../newsletter/earningsRows';
import type { EarningsRow } from '../newsletter/earningsRows';

export type CalendarKind = 'earnings' | 'contribution' | 'macro';
export type CalendarEntry = { date: string; days: number; kind: CalendarKind; label: string; ticker?: string; report?: EarningsRow }; // days: 0 = today; report: the figures of an earnings entry

export type CalendarInput = {
  now: Date;
  earnings: EarningsEvent[];
  tickers: string[]; // holdings and Buy Next: earnings of anything else are left out
  contribution: 'due' | 'logged' | null; // this month's amount; null = no monthly amount in the plan
  count?: number; // at most this many entries
};

const DAY = 86_400_000;
const iso = (y: number, month0: number, d: number) => new Date(Date.UTC(y, month0, d)).toISOString().slice(0, 10);

const lastDay = (today: string, monthsAhead: number): string => {
  const [y, m] = today.split('-').map(Number);
  return iso(y, m + monthsAhead, 0); // day 0 = the day before the first of the month after
};

export const calendarEntries = ({ now, earnings, tickers, contribution, count = 5 }: CalendarInput): CalendarEntry[] => {
  const today = parisDay(now);
  const entry = (date: string, kind: CalendarKind, label: string, ticker?: string): CalendarEntry =>
    ({ date, days: Math.round((Date.parse(date) - Date.parse(today)) / DAY), kind, label, ...(ticker !== undefined && { ticker }) });

  const mine = new Set(tickers.map((t) => t.toUpperCase()));
  const next = new Map<string, EarningsRow>(); // one report per ticker: the earliest day still ahead
  for (const r of mergeSameDay(earnings)) {
    const symbol = r.symbol.toUpperCase();
    if (!mine.has(symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date < today) continue;
    const seen = next.get(symbol);
    if (seen === undefined || r.date < seen.date) next.set(symbol, r);
  }

  const entries: CalendarEntry[] = [...next].map(([ticker, report]) => ({ ...entry(report.date, 'earnings', `${ticker} earnings`, ticker), report }));
  if (contribution) entries.push(entry(lastDay(today, contribution === 'logged' ? 1 : 0), 'contribution', 'Monthly contribution, due by the last day of the month'));
  entries.push(...nextMacroDates(now, count).map((m) => entry(m.date, 'macro', m.label)));
  // stable sort: on one day earnings come first, then the contribution, then macro
  return entries.sort((a, b) => a.date.localeCompare(b.date)).slice(0, Math.max(0, count));
};
