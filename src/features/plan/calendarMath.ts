// "The next dates that matter to you": next earnings of the user's tickers (same-day quarters merged), the monthly contribution and the macro dates, merged. Pure.
// The contribution falls on the day chosen in the chart (31 = the last day). Not logged and the day still ahead: this month, else next month.
// Every day is a Europe/Paris calendar day.
import type { EarningsEvent } from '../../lib/apiTypes';
import { nextMacroDates, parisDay } from '../../lib/macroDates';
import { contributionDate } from '../dashboard/evolutionMath';
import { mergeSameDay, timePill } from '../newsletter/earningsRows';
import type { EarningsRow } from '../newsletter/earningsRows';
import { formatDay, formatEps } from '../newsletter/newsletterMath';

export type CalendarKind = 'earnings' | 'contribution' | 'macro';
export type CalendarEntry = { date: string; days: number; kind: CalendarKind; label: string; ticker?: string; report?: EarningsRow; due?: boolean }; // due: this month's contribution is still to be logged; days: 0 = today; report: the figures of an earnings entry

export type CalendarInput = {
  now: Date;
  earnings: EarningsEvent[];
  tickers: string[]; // holdings and Buy Next: earnings of anything else are left out
  contribution: 'due' | 'logged' | null; // this month's amount; null = no monthly amount in the plan
  payDay?: number; // day of month money goes in
  count?: number; // at most this many entries
};

const DAY = 86_400_000;
// the next date money goes in: this month's while it is still to be logged and not past, else next month's
const contributionEntry = (today: string, logged: boolean, payDay: number): { date: string; due: boolean } => {
  const [y, m] = today.split('-').map(Number);
  const on = (month0: number) => new Date(contributionDate(y, month0, payDay)).toISOString().slice(0, 10);
  const due = !logged && on(m - 1) >= today;
  return { date: on(due ? m - 1 : m), due };
};

export const calendarEntries = ({ now, earnings, tickers, contribution, payDay = 31, count = 5 }: CalendarInput): CalendarEntry[] => {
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
  if (contribution) {
    const { date, due } = contributionEntry(today, contribution === 'logged', payDay);
    entries.push({ ...entry(date, 'contribution', 'Monthly contribution'), due });
  }
  entries.push(...nextMacroDates(now, count).map((m) => entry(m.date, 'macro', m.label)));
  // stable sort: on one day earnings come first, then the contribution, then macro
  return entries.sort((a, b) => a.date.localeCompare(b.date)).slice(0, Math.max(0, count));
};

export const countdown = (days: number): string => (days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days}d`);

export const dayBadge = (date: string): string => formatDay(date).replace(/^\S+ /, ''); // "31 Dec": the weekday goes

// the muted words of an earnings row, "AMC \u00b7 EPS $0.47", and the same said in full. Once a figure is out it replaces the estimate and says so.
export const earningsMeta = (report: EarningsRow, currency?: string): { text: string; label: string } => {
  const parts = report.parts ?? [report];
  const out = parts.some((p) => p.epsActual !== undefined);
  const eps = parts.flatMap((p) => {
    const v = out ? p.epsActual : p.epsEstimate;
    return v === undefined || v === null ? [] : [formatEps(v, currency)];
  });
  const figure = eps.length > 0 ? `EPS ${eps.join(' / ')}${out ? ' actual' : ''}` : '';
  const time = timePill(parts);
  return { text: [time.text, figure].filter(Boolean).join(' \u00b7 '), label: [time.label, figure].filter(Boolean).join(', ') };
};
