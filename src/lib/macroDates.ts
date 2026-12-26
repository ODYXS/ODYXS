// The 2027 macro dates that move markets, as published (checked 2026-12-26). Refresh once a year. After the last date the list is empty: no guess.
// Fed rate decisions (second day of each FOMC meeting, tentative until confirmed at the meeting before; the October 26-27 strategy meeting is
// left out): https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
// ECB rate decisions (second day): https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html
// US inflation, CPI (FY2027 schedule of federal indicators): https://www.whitehouse.gov/wp-content/uploads/2026/10/FY2027-PFEI.pdf

export type MacroKind = 'fed' | 'ecb' | 'cpi';
export type MacroDate = { date: string; kind: MacroKind; label: string }; // date is YYYY-MM-DD

const list = (kind: MacroKind, label: string, days: string): MacroDate[] => days.split(' ').map((d) => ({ date: `2027-${d}`, kind, label }));

export const MACRO_DATES: readonly MacroDate[] = [
  ...list('fed', 'Fed rate decision', '01-27 03-17 04-28 06-09 07-28 09-15 11-17'),
  ...list('ecb', 'ECB rate decision', '02-04 03-18 04-29 06-10 07-22 09-09 10-28 12-16'),
  ...list('cpi', 'US inflation (CPI)', '01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10'),
].sort((a, b) => a.date.localeCompare(b.date));

const PARIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

// the calendar day (YYYY-MM-DD) it is in Paris at that instant
export const parisDay = (at: Date): string => PARIS.format(at);

// the next `count` dates, today (Paris) included
export const nextMacroDates = (from: Date, count: number): MacroDate[] => {
  const today = parisDay(from);
  return MACRO_DATES.filter((m) => m.date >= today).slice(0, Math.max(0, count));
};
