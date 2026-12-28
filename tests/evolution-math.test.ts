// Evolution card maths: range -> request, downsampling, headline at the active point, agreement with the stats band, last-month trend.
import { describe, expect, it } from 'vitest';
import type { GrowthEstimate, HistorySeries, Quote } from '../src/lib/apiTypes';
import { portfolioSeries } from '../src/lib/portfolioSeries';
import type { PortfolioPoint } from '../src/lib/portfolioSeries';
import { summarise } from '../src/lib/portfolio';
import type { Position } from '../src/lib/portfolio';
import { stepPath } from '../src/components/charts/chartMath';
import type { ProjectionInput } from '../src/features/dashboard/evolutionMath';
import { autoGrowth, MAX_SPREAD } from '../src/features/dashboard/autoGrowth';
import { changeTone, chartPoints, DEFAULT_RANGE, headlineAt, historyPath, lastMonthValues, MAX_POINTS, parseGrowth, projectPlan, contributionDate, RANGE_OPTIONS, toLinePoints, trendTone } from '../src/features/dashboard/evolutionMath';

const pt = (t: string, value: number, invested = 100): PortfolioPoint => ({ t, value, invested });
const days = (from: string, n: number, step = 1): PortfolioPoint[] =>
  Array.from({ length: n }, (_, i) => pt(new Date(Date.parse(`${from}T00:00:00Z`) + i * step * 86400000).toISOString().slice(0, 10), 100 + i));

describe('range options and request', () => {
  it('lists 1M 3M 6M 1Y 5Y, default 1Y', () => {
    expect(RANGE_OPTIONS.map((o) => o.label)).toEqual(['1M', '3M', '6M', '1Y', '5Y']);
    expect(RANGE_OPTIONS.map((o) => o.value)).toEqual(['1m', '3m', '6m', '1y', '5y']);
    expect(DEFAULT_RANGE).toBe('1y');
  });
  it('builds the history path with an encoded symbol list and the range', () => {
    expect(historyPath(['AAPL', 'MC.PA', '^GSPC'], '5y')).toBe('/api/history?symbols=AAPL%2CMC.PA%2C%5EGSPC&range=5y');
    expect(historyPath(['MSFT'], '1m')).toBe('/api/history?symbols=MSFT&range=1m');
  });
});

describe('chartPoints', () => {
  it('thins long series to MAX_POINTS keeping both ends, leaves short ones alone', () => {
    const weekly = days('2021-11-29', 261, 7);
    const out = chartPoints(weekly);
    expect(out).toHaveLength(MAX_POINTS);
    expect(out[0]).toBe(weekly[0]);
    expect(out[out.length - 1]).toBe(weekly[260]);
    const month = days('2026-10-26', 22);
    expect(chartPoints(month)).toBe(month);
  });
});

describe('toLinePoints', () => {
  it('maps value and invested, with a stable label per date', () => {
    const [a] = toLinePoints([pt('2026-03-05', 120, 100)], 'en-GB');
    expect(a).toEqual({ key: '2026-03-05', label: '5 Mar 2026', axisLabel: '5 Mar', values: { value: 120, invested: 100 } });
  });
  it('ticks a short range as distinct day-month dates, without the year', () => {
    const ticks = toLinePoints(days('2026-10-12', 6, 14), 'en-GB').map((p) => p.axisLabel);
    expect(ticks).toEqual(['12 Oct', '26 Oct', '9 Nov', '23 Nov', '7 Dec', '21 Dec']);
  });
  it('adds the year to every tick when the range spans years', () => {
    const ticks = toLinePoints(days('2021-12-27', 261, 7), 'en-GB').map((p) => p.axisLabel!);
    expect(ticks[0]).toBe('27 Dec 2021');
    expect(ticks[1]).toBe('3 Jan 2022');
    expect(new Set(ticks).size).toBe(ticks.length);
  });
});

describe('headlineAt', () => {
  const pts = [pt('2026-01-01', 200), pt('2026-01-02', 220), pt('2026-01-03', 180)];
  it('is the latest point at rest, against the first point of the range', () => {
    const h = headlineAt(pts, null)!;
    expect(h).toMatchObject({ t: '2026-01-03', value: 180, change: -20, since: '2026-01-01' });
    expect(h.changePct).toBeCloseTo(-10);
  });
  it('follows the active point and clamps a stale index', () => {
    expect(headlineAt(pts, 1)).toMatchObject({ value: 220, change: 20 });
    expect(headlineAt(pts, 0)).toMatchObject({ change: 0, changePct: 0 });
    expect(headlineAt(pts, 99)?.value).toBe(180);
    expect(headlineAt(pts, -3)?.value).toBe(200);
  });
  it('leaves purchases out of the change: buying 100 more is not a gain', () => {
    const bought = [pt('2026-01-01', 200, 200), pt('2026-01-02', 320, 300)];
    const h = headlineAt(bought, null)!;
    expect(h.change).toBeCloseTo(20); // (320 - 300) - (200 - 200)
    expect(h.changePct).toBeCloseTo(20 / 3); // 20 against 300: the 200 at the start plus the 100 bought
  });
  it('has no percent when the range starts at zero, and no headline without points', () => {
    expect(headlineAt([pt('2026-01-01', 0), pt('2026-01-02', 5)], null)).toMatchObject({ change: 5, changePct: null });
    expect(headlineAt([], null)).toBeNull();
  });
});

describe('headline since purchase', () => {
  // the case seen live: invested 352.84, first close 354.15, latest 345.64 gave -2.40% against the stats band's -2.04%
  const live = [pt('2026-10-12', 354.15, 352.84), pt('2026-12-24', 345.64, 352.84)];
  it('matches value minus cost when every buy is inside the range', () => {
    const h = headlineAt(live, null, true)!;
    expect(h.change).toBeCloseTo(-7.2);
    expect(h.changePct).toBeCloseTo(-2.04, 2);
  });
  it('stays a period change when something was bought before the range', () => {
    const h = headlineAt(live, null)!;
    expect(h.change).toBeCloseTo(-8.51);
    expect(h.changePct).toBeCloseTo(-2.4, 2);
  });
  it('is flagged by the series only when no lot predates the range', () => {
    const lot: Position = { id: 'a', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 1, buy_price: 100, buy_date: '2026-10-10', created_at: '' };
    const histories = { AAPL: { symbol: 'AAPL', currency: 'USD', points: [{ t: '2026-10-12', c: 101 }, { t: '2026-12-24', c: 99 }] } };
    const run = (positions: Position[], range: '1m' | '1y') => portfolioSeries({ positions, histories, rates: {}, displayCurrency: 'USD', range }).fromPurchase;
    expect(run([lot], '1y')).toBe(true);
    expect(run([lot], '1m')).toBe(false);
    expect(run([lot, { ...lot, id: 'b', buy_date: '2024-01-02' }], '1y')).toBe(false);
  });
});

describe('the last point agrees with the stats band', () => {
  it('equals net worth when every position has history (two currencies, two calendars)', () => {
    const positions: Position[] = [
      { id: 'a', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 12, buy_price: 150, buy_date: '2025-03-04', created_at: '' },
      { id: 'm', ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 4, buy_price: 820, buy_date: '2025-06-10', created_at: '' },
    ];
    const quote = (symbol: string, price: number, currency: string): Quote => ({ symbol, price, change: 1, changePct: 0.1, currency, asOf: '', source: 'test' });
    const quotes = { AAPL: quote('AAPL', 231.4, 'USD'), 'MC.PA': quote('MC.PA', 612.8, 'EUR') };
    const hist = (symbol: string, currency: string, closes: [string, number][]): HistorySeries => ({ symbol, currency, points: closes.map(([t, c]) => ({ t, c })) });
    const histories = {
      AAPL: hist('AAPL', 'USD', [['2026-11-20', 228], ['2026-11-23', 230], ['2026-11-24', 231.4]]),
      'MC.PA': hist('MC.PA', 'EUR', [['2026-11-20', 600], ['2026-11-21', 610], ['2026-11-23', 612.8]]), // no close on the 24th: carried
    };
    const rates = { EUR: 1, USD: 1.08 };
    const summary = summarise(positions, quotes, rates, 'EUR');
    const series = portfolioSeries({ positions, histories, rates, displayCurrency: 'EUR', range: '1y' });
    expect(series.staleSymbols).toEqual([]);
    expect(headlineAt(series.points, null)!.value).toBeCloseTo(summary.netWorth, 6);
    expect(headlineAt(series.points, null)!.invested).toBeCloseTo(summary.totalCost, 6);
  });
});

describe('lastMonthValues', () => {
  it('keeps the calendar month before the latest point from a longer range', () => {
    const pts = days('2026-08-24', 93); // to 2026-11-24
    const v = lastMonthValues(pts)!;
    expect(v).toHaveLength(32); // 2026-10-24 .. 2026-11-24
    expect(v[v.length - 1]).toBe(pts[pts.length - 1].value);
  });
  it('is the whole series for a 1M range, and null below two points', () => {
    const month = days('2026-10-24', 32);
    expect(lastMonthValues(month)).toHaveLength(32);
    expect(lastMonthValues([pt('2026-11-24', 1)])).toBeNull();
    expect(lastMonthValues([])).toBeNull();
    expect(lastMonthValues(days('2021-11-01', 5, 365))).toBeNull(); // yearly gaps: one point in the month
  });
});

describe('trendTone', () => {
  it('is success up, danger down, accent level', () => {
    expect(trendTone([1, 2, 3])).toBe('success');
    expect(trendTone([3, 5, 2])).toBe('danger');
    expect(trendTone([4, 9, 4])).toBe('accent');
  });
});

describe('changeTone', () => {
  it('follows the sign of the percent next to the line, so they never disagree', () => {
    expect(changeTone(1.41)).toBe('success');
    expect(changeTone(-5.01)).toBe('danger');
    expect(changeTone(0)).toBe('accent');
  });
});

describe('the plan after the last close', () => {
  const history = days('2025-12-25', 366); // daily, one year, to 2026-12-25
  const last = history[history.length - 1];
  const input: ProjectionInput = { monthly: 120, gap: 0, bufferNow: false, style: 'monthly', day: 5, rate: 0, today: '2026-12-27', logged: false, range: '1y' };
  const run = (over: Partial<ProjectionInput> = {}) => {
    const out = projectPlan(history, { ...input, ...over });
    const future = out.points.slice(out.past.length);
    // the dates money in steps up, and by how much
    let before = last.invested;
    const steps = future.flatMap((p) => {
      const up = p.planned! - before;
      before = p.planned!;
      return up > 0.001 ? [[p.t, Math.round(up * 100) / 100] as const] : [];
    });
    return { ...out, future, steps, end: future[future.length - 1] };
  };

  it('steps up once a month on the chosen day, flat in between', () => {
    const { steps, end, added, points, past } = run();
    expect(steps).toHaveLength(12);
    expect(steps.slice(0, 3)).toEqual([['2027-01-05', 120], ['2027-02-05', 120], ['2027-03-05', 120]]);
    expect([end.t, end.planned, added]).toEqual(['2027-12-25', last.invested + 1440, 1440]);
    expect(end.projected).toBeUndefined(); // 0%: money in only
    expect(points[past.length - 1]).toEqual({ ...last, planned: last.invested }); // the junction
  });
  it('clamps the day to a short month, and leaves a logged month out', () => {
    expect(new Date(contributionDate(2027, 1, 31)).toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(new Date(contributionDate(2028, 1, 30)).toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(run({ day: 31 }).steps.slice(0, 3).map((x) => x[0])).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
    expect(run({ day: 31, logged: true }).steps[0][0]).toBe('2027-01-31');
  });
  it('can add the same money at once, or weekly', () => {
    expect(run({ style: 'once' }).steps).toEqual([['2026-12-27', 1440]]);
    const weekly = run({ style: 'weekly' });
    expect(weekly.steps[0]).toEqual(['2027-01-03', 27.69]);
    expect(weekly.steps).toHaveLength(51);
  });
  it('fills the safety buffer from the instalments, or in one add now', () => {
    const slow = run({ gap: 300, rate: 10 });
    expect([slow.toBuffer, slow.added]).toEqual([300, 1440]);
    const now = run({ gap: 300, bufferNow: true, rate: 10 });
    expect(now.steps[0]).toEqual(['2026-12-27', 300]);
    expect([now.toBuffer, now.added]).toEqual([300, 1740]);
  });
  it('compounds monthly, (1 + r)^(1/12), on top of the steps; cash earns nothing', () => {
    const flat = projectPlan(history, { ...input, rate: 10 }).points.at(-1)!;
    const yearly = last.value * 1.1 ** (365 / 365.25);
    expect(flat.projected!).toBeGreaterThan(yearly + 1440);
    expect(flat.projected!).toBeLessThan(yearly + 1440 * 1.1);
    const buffered = run({ gap: 10_000, rate: 10 });
    expect(buffered.end.projected!).toBeCloseTo(yearly + 1440, 6);
  });
  it('draws nothing extra without a monthly amount or with one point', () => {
    expect(projectPlan(history, { ...input, monthly: 0 }).points).toBe(history);
    expect(projectPlan(history.slice(0, 1), input).points).toHaveLength(1);
  });
  it('keeps each step on its own day when the history is weekly', () => {
    const weekly = days('2021-12-27', 261, 7);
    const out = projectPlan(weekly, { ...input, today: weekly[260].t });
    expect(out.points.filter((p) => p.t.endsWith('-05') && p.value === undefined)).toHaveLength(12);
  });

  const DAY_MS = 86400000;
  const gaps = (points: { t: string }[]) => points.slice(1).map((p, i) => (Date.parse(p.t) - Date.parse(points[i].t)) / DAY_MS);
  const young = days('2026-10-12', 11, 7); // eleven weekly closes, to 2026-12-21
  const youngNow = { ...input, today: '2026-12-27' };

  it('looks as far ahead as the selected range', () => {
    const ends = (['1m', '3m', '6m', '1y', '5y'] as const).map((range) => projectPlan(young, { ...youngNow, range }).points.at(-1)!.t);
    expect(ends).toEqual(['2027-01-21', '2027-03-21', '2027-06-21', '2027-12-21', '2031-12-21']);
    expect(projectPlan(young, { ...youngNow, range: '5y' }).added).toBe(120 * 60);
  });
  it('keeps the points bounded and spaced by time, so a short history is not stretched over a long plan', () => {
    for (const style of ['monthly', 'weekly'] as const) {
      const out = projectPlan(young, { ...youngNow, range: '5y', style, rate: 7 });
      expect(out.points.length).toBeLessThanOrEqual(MAX_POINTS + 12);
      expect(out.past[0]).toEqual(young[0]);
      expect(out.past.at(-1)).toEqual(young.at(-1));
      const spanShare = 70 / ((Date.parse('2031-12-21') - Date.parse('2026-10-12')) / DAY_MS);
      expect((out.past.length - 1) / (out.points.length - 1)).toBeLessThan(spanShare * 2);
    }
  });
  it('keeps one spacing on both sides of the last close', () => {
    const month = days('2026-11-21', 31); // daily
    const out = projectPlan(month, { ...input, monthly: 120, range: '1m', today: '2026-12-22' });
    const pastStep = gaps(out.past).reduce((a, b) => a + b, 0) / (out.past.length - 1);
    const future = gaps(out.points.slice(out.past.length - 1));
    const futureStep = future.reduce((a, b) => a + b, 0) / future.length;
    expect(futureStep / pastStep).toBeGreaterThan(0.6);
    expect(futureStep / pastStep).toBeLessThan(1.6);
  });
  it('compounds on every projected point, even between two contributions', () => {
    const out = projectPlan(young, { ...youngNow, range: '5y', rate: 7 });
    const future = out.points.slice(out.past.length - 1);
    future.slice(1).forEach((p, i) => expect(p.projected!).toBeGreaterThan(future[i].projected!));
  });
  it('covers at most 12 months when it is all put in today', () => {
    expect(projectPlan(young, { ...youngNow, range: '5y', style: 'once' }).added).toBe(1440);
    expect(projectPlan(young, { ...youngNow, range: '6m', style: 'once' }).added).toBe(720);
  });
});

describe('auto: buys from the queue, and a range', () => {
  const history = days('2025-12-25', 366);
  const last = history[history.length - 1];
  const input: ProjectionInput = { monthly: 100, gap: 0, bufferNow: false, style: 'monthly', day: 5, rate: 10, today: '2026-12-27', logged: false, range: '1y' };
  const run = (over: Partial<ProjectionInput> = {}) => projectPlan(history, { ...input, ...over });
  const yearsTo = (p: { t: string }, from: string) => (Date.parse(p.t) - Date.parse(from)) / 86400000 / 365.25;

  it('is the plain projection when nothing is queued', () => {
    const [plain, auto] = [run(), run({ auto: { spread: 0, queue: [] } })];
    expect(auto.points.map((p) => p.projected)).toEqual(plain.points.map((p) => p.projected));
    expect(plain.points.some((p) => 'low' in p)).toBe(false);
  });
  it('fills the queue in order at each rate, then the holdings, and never with the buffer part', () => {
    // 1200 in: 150 stays cash, 250 buys the first, 100 the second, the other 700 joins the holdings. Only the first two earn something.
    const only = (queue: [number, number][], rate = 0) => run({ rate, gap: 150, auto: { spread: 0, queue: queue.map(([amount, r]) => ({ amount, rate: r, spread: 0 })) } });
    const { added, toBuffer, points } = only([[250, 20], [100, 5]]);
    expect([added, toBuffer]).toEqual([1200, 150]);
    // each month's 100 by date: Feb 50 + Mar 100 + Apr 100 into the first, May 100 into the second
    const end = points.at(-1)!;
    const grown = (amount: number, date: string, rate: number) => amount * (1 + rate / 100) ** yearsTo(end, date);
    const queue = grown(50, '2027-02-05', 20) + grown(100, '2027-03-05', 20) + grown(100, '2027-04-05', 20) + grown(100, '2027-05-05', 5);
    expect(end.projected!).toBeCloseTo(last.value + 150 + queue + 700, 6);
  });
  it('gives low and high from each spread, around the base, starting at the last close', () => {
    const { points, past } = run({ auto: { spread: 4, queue: [{ amount: 200, rate: 15, spread: 10 }] } });
    expect(points[past.length - 1]).toMatchObject({ projected: last.value, low: last.value, high: last.value });
    points.slice(past.length).forEach((p) => {
      expect(p.low!).toBeLessThan(p.projected!);
      expect(p.high!).toBeGreaterThan(p.projected!);
    });
    const idle = run({ auto: { spread: 4, queue: [] }, monthly: 0.0001 }).points.at(-1)!; // next to no money added: the holdings alone
    expect(idle.low!).toBeCloseTo(last.value * 1.06 ** yearsTo(idle, last.t), 1);
    expect(idle.high!).toBeCloseTo(last.value * 1.14 ** yearsTo(idle, last.t), 1);
  });
  it('grows a little on every point between two contributions', () => {
    const { points, past } = run({ auto: { spread: 0, queue: [{ amount: 500, rate: 20, spread: 0 }] } });
    const future = points.slice(past.length - 1);
    const between = future.slice(1).flatMap((p, i) => (p.planned === future[i].planned ? [p.projected! / future[i].projected! - 1] : []));
    expect(between.length).toBeGreaterThan(20);
    expect(Math.min(...between)).toBeGreaterThan(0);
  });
});

describe('growth from the tickers', () => {
  const est = (symbol: string, rate: number, sigma: number | null): [string, GrowthEstimate] => [symbol, { symbol, price: 1, currency: 'USD', rate, sigma, basis: 'history', label: 'Past return, 10 years', years: 10 }];

  it('weights rate and spread by value, and lists the next buys apart', () => {
    const auto = autoGrowth([{ ticker: 'A', value: 300 }, { ticker: 'B', value: 100 }], [{ ticker: 'C', amount: 50 }], Object.fromEntries([est('A', 10, 12), est('B', 20, 60), est('C', 4, null)]))!;
    expect([auto.rate, auto.spread]).toEqual([12.5, 7]); // spreads: 6, and 30 kept at 10
    expect(auto.queue).toEqual([{ amount: 50, rate: 4, spread: MAX_SPREAD }]);
    expect(auto.rows.map((r) => [r.ticker, r.weight])).toEqual([['A', 75], ['B', 25], ['C', null]]);
  });
  it('counts a ticker without an estimate at 7% and says so; without any, or without a price, there is nothing', () => {
    const holdings = [{ ticker: 'A', value: 100 }, { ticker: 'B', value: 100 }];
    const auto = autoGrowth(holdings, [], Object.fromEntries([est('A', 11, 10)]))!;
    expect(auto.rate).toBe(9);
    expect(auto.rows[1].label).toContain('7% assumed');
    expect(autoGrowth(holdings, [], {})).toBeNull();
    expect(autoGrowth([], [], Object.fromEntries([est('A', 11, 10)]))).toBeNull();
  });
});

describe('typed growth rate', () => {
  it('reads a comma or a dot and stays between 0 and 30', () => {
    expect([parseGrowth('6,5'), parseGrowth('6.5'), parseGrowth('8 %'), parseGrowth('-3'), parseGrowth('90'), parseGrowth('abc'), parseGrowth('')]).toEqual([6.5, 6.5, 8, 0, 30, null, null]);
  });
});

describe('step line', () => {
  it('runs flat to the next point, then straight up', () => {
    expect(stepPath([[0, 10], [5, 10], [10, 4]])).toBe('M0,10H5V10H10V4');
    expect(stepPath([])).toBe('');
  });
});
