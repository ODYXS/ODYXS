// "Your next dates": same-day quarters make one entry, and only the next few dates of the user's own tickers are kept.
// Run: npx vitest run tests/calendar-math.test.ts
import { describe, expect, it } from 'vitest';
import type { EarningsEvent } from '../src/lib/apiTypes';
import { calendarEntries, countdown, dayBadge, earningsMeta } from '../src/features/plan/calendarMath';
import { quartersLabel } from '../src/features/newsletter/earningsRows';

const q = (symbol: string, date: string, quarter: number, epsEstimate: number | null): EarningsEvent => ({ symbol, date, quarter, year: 2026, epsEstimate });
const now = new Date('2026-12-27T12:00:00Z');

describe('calendar entries', () => {
  it('makes one entry of two quarters reported on the same day, keeping both figures', () => {
    const list = calendarEntries({ now, earnings: [q('MODV', '2026-12-30', 3, -0.2), q('MODV', '2026-12-30', 2, null), q('MODV', '2027-03-30', 4, 1)], tickers: ['modv'], contribution: null, count: 1 });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ date: '2026-12-30', ticker: 'MODV', days: 3 });
    expect(quartersLabel(list[0]!.report!.parts!)).toBe('Q2 & Q3 2026');
    expect(list[0]!.report!.epsEstimate).toBe(-0.2);
  });
  it('gives at most five dates and leaves out tickers that are not the user\u2019s', () => {
    const earnings = ['A', 'B', 'C', 'D', 'E', 'F', 'X'].map((s) => q(s, '2026-12-29', 3, 1));
    const list = calendarEntries({ now, earnings, tickers: ['A', 'B', 'C', 'D', 'E', 'F'], contribution: 'due' });
    expect(list.map((e) => e.ticker)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(list.every((e) => e.report !== undefined)).toBe(true);
  });
});

describe('calendar row words', () => {
  it('says the countdown and the date short', () => {
    expect([0, 1, 4].map(countdown)).toEqual(['today', 'tomorrow', 'in 4d']);
    expect(dayBadge('2026-12-31')).toBe('31 Dec');
  });
  it('gives the time and EPS, never a made-up figure, and marks one that is out', () => {
    expect(earningsMeta({ ...q('TSLA', '2026-12-31', 4, 0.47), hour: 'amc' }, 'USD').text).toBe('AMC \u00b7 EPS $0.47');
    expect(earningsMeta(q('TSLA', '2026-12-31', 4, null)).text).toBe('TBD');
    expect(earningsMeta({ ...q('TSLA', '2026-12-27', 4, 0.47), epsActual: 0.5 }, 'USD').text).toBe('TBD \u00b7 EPS $0.50 actual');
  });
});

describe('contribution day', () => {
  const on = (now: string, payDay: number, contribution: 'due' | 'logged' = 'due') =>
    calendarEntries({ now: new Date(now), earnings: [], tickers: [], contribution, payDay }).find((e) => e.kind === 'contribution');

  it('falls on the chosen day, moves on once that day is past or logged, and takes the last day of a short month', () => {
    expect(on('2027-01-05T12:00:00Z', 10)).toMatchObject({ date: '2027-01-10', due: true });
    expect(on('2027-01-15T12:00:00Z', 10)).toMatchObject({ date: '2027-02-10', due: false });
    expect(on('2027-01-05T12:00:00Z', 10, 'logged')).toMatchObject({ date: '2027-02-10', due: false });
    expect(on('2027-02-05T12:00:00Z', 31)).toMatchObject({ date: '2027-02-28', due: true });
  });
});
