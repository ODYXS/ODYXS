// Pure helpers for the Earnings list: one row per company per day, which rows are on screen (pages of 25 in the long "All upcoming" list, everything in "My tickers"),
// the optional "only with an estimate" filter, which tickers need a company name for them, and the day header and time pill texts. Nothing here touches the DOM or the network.
import type { EarningsEvent } from '../../lib/apiTypes';
import { formatDay, groupByDate, hourLabel, quarterLabel } from './newsletterMath';
import type { EarningsScope } from './useEarnings';

export const PAGE_SIZE = 25; // one /api/names call per page, and /api/names takes at most 25 symbols

// A company listed twice on one day (two quarters published together) is one row; `parts` then holds its quarters, oldest first.
export type EarningsRow = EarningsEvent & { parts?: EarningsEvent[] };

export const mergeSameDay = (events: readonly EarningsEvent[]): EarningsRow[] => {
  const rows = new Map<string, Map<string, EarningsEvent>>();
  for (const e of events) {
    const key = `${e.symbol}|${e.date}`;
    const quarters = rows.get(key) ?? new Map<string, EarningsEvent>();
    const id = `${e.year ?? ''}-${e.quarter ?? ''}`;
    const had = quarters.get(id);
    // the same quarter sent twice: the first row wins, the second only fills its blanks
    quarters.set(id, had ? { ...e, ...had, epsEstimate: had.epsEstimate ?? e.epsEstimate } : e);
    rows.set(key, quarters);
  }
  return [...rows.values()].map((quarters) => {
    const parts = [...quarters.values()].sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || (a.quarter ?? 0) - (b.quarter ?? 0));
    const first = parts[0]!;
    if (parts.length === 1) return first;
    return { symbol: first.symbol, date: first.date, epsEstimate: parts.find((p) => p.epsEstimate !== null)?.epsEstimate ?? null, parts };
  });
};

// "Q3 2026", "Q2 & Q3 2026", "Q4 2025 & Q1 2026"; null when no part names its quarter
export const quartersLabel = (parts: readonly EarningsEvent[]): string | null => {
  const known = parts.filter((p) => quarterLabel(p) !== null);
  if (known.length === 0) return null;
  return known.every((p) => p.year === known[0]!.year) ? `${known.map((p) => `Q${p.quarter}`).join(' & ')} ${known[0]!.year}` : known.map((p) => quarterLabel(p)).join(' & ');
};

// "Mon \u00b7 28 Dec"; today and tomorrow take the weekday's place ("Today \u00b7 28 Dec")
export const dayHeader = (date: string, today: string): string => {
  const text = formatDay(date, today);
  if (text === 'Date unknown') return text;
  return text.includes('\u00b7') ? text.replace(/\u00b7 \S+ /, '\u00b7 ') : text.replace(' ', ' \u00b7 ');
};

// The time pill of a row (BMO / AMC / DMH / TBD) and the words behind it; a merged row drops the quarters with no time when another has one.
export const timePill = (parts: readonly EarningsEvent[]): { text: string; label: string } => {
  const known = [...new Set(parts.flatMap((p) => (p.hour ? [p.hour] : [])))];
  if (known.length === 0) return { text: 'TBD', label: 'Time to be decided' };
  return { text: known.map((h) => h.toUpperCase()).join(' / '), label: known.map(hourLabel).join(' / ') };
};

// Rows in the order the page lists them (by day, then ticker). `pages` is how many pages were revealed; "mine" is short and shows all.
export const visibleEvents = <T extends EarningsEvent>(events: T[], scope: EarningsScope, pages: number): { shown: T[]; hidden: number } => {
  const ordered = groupByDate(events).flatMap((g) => g.events);
  const shown = scope === 'mine' ? ordered : ordered.slice(0, Math.max(1, pages) * PAGE_SIZE);
  return { shown, hidden: ordered.length - shown.length };
};

// each ticker once, in row order: these are the names to ask for
export const rowSymbols = (shown: EarningsEvent[]): string[] => [...new Set(shown.map((e) => e.symbol))];

// The English name of a two-letter country code ("US" -> "United States"). A code the platform does not know, or one it rejects
// (RangeError), is shown as it is, so a row never loses its country over an odd value. Flags are left out: they do not render on Windows Chrome.
let regionNames: Intl.DisplayNames | undefined;
export const countryName = (code: string): string => {
  try {
    regionNames ??= new Intl.DisplayNames('en', { type: 'region' });
    const name = regionNames.of(code);
    return !name || name === 'Unknown Region' ? code : name;
  } catch {
    return code;
  }
};

// "All upcoming" can leave out the companies without an EPS estimate (most small caps); `skipped` is how many, so the page can say so.
export const filterEstimate = <T extends EarningsEvent>(events: T[], onlyEstimate: boolean): { listed: T[]; skipped: number } => {
  if (!onlyEstimate) return { listed: events, skipped: 0 };
  const listed = events.filter((e) => e.epsEstimate !== null);
  return { listed, skipped: events.length - listed.length };
};
