// Stock Deep-Dive and watchlist rows, pure rules: display currency, target pill, volume multiple, range bars, chart labels, scrub, partial data.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import { convert as fx, formatMoney } from '../src/lib/currency';
import { STOCK_RANGES } from '../src/lib/prefs';
import { askQuestion, axisLabels, chartSpan, labelAtEnd, parsePrice, pointLabel, rangePct, remember, scrubAt, shownPrice, targetPill, targetState, tickText, volumeMultiple, withLatest, withoutDetail, zoneLabel } from '../src/features/stock/stockMath';
import type { ChartPoint } from '../src/features/stock/stockMath';

const convert = (amount: number, from: string, to = 'EUR') => fx(amount, from, to, { EUR: 1, USD: 1.25, JPY: 160 });

describe('shownPrice', () => {
  it('converts to the display currency and keeps the native price beside it', () => {
    expect(shownPrice(100, 'USD', 'EUR', convert)).toEqual({ text: formatMoney(80, 'EUR'), native: formatMoney(100, 'USD') });
    expect(shownPrice(100, 'USD', 'JPY', convert)).toEqual({ text: formatMoney(12800, 'JPY'), native: formatMoney(100, 'USD') });
  });
  it('same currency: nothing to add; no rate: the native price, never a guess', () => {
    expect(shownPrice(100, 'EUR', 'EUR', convert)).toEqual({ text: formatMoney(100, 'EUR'), native: null });
    expect(shownPrice(100, 'SEK', 'EUR', convert)).toEqual({ text: formatMoney(100, 'SEK'), native: null });
  });
});

describe('target', () => {
  it('at: the price is on the target or under it; near: within 3% above; else nothing', () => {
    expect(targetPill(targetState(100, 100))).toBe('At target');
    expect(targetPill(targetState(60, 100))).toBe('At target');
    expect(targetPill(targetState(100.04, 100))).toBe('At target'); // would read +0.0%
    expect(targetPill(targetState(102.1, 100))).toBe('Near target · +2.1%');
    expect(targetPill(targetState(103, 100))).toBe('Near target · +3.0%');
    expect(targetState(103.1, 100)).toEqual({ kind: 'far', pct: 3.1 });
    expect(targetPill(targetState(103.1, 100))).toBeNull();
  });
  it('says nothing without a price or a target', () => {
    for (const [p, t] of [[undefined, 100], [100, null], [100, undefined], [NaN, 100], [0, 100], [100, 0]] as const) expect(targetState(p, t)).toBeNull();
  });
  it('reads a typed price with a comma or a dot', () => {
    expect(parsePrice(' 172,50 ')).toBe(172.5);
    expect(parsePrice('172.5')).toBe(172.5);
    for (const bad of ['', 'abc', '1,234.5', '1,2,3']) expect(parsePrice(bad)).toBeNull();
  });
});

describe('metrics', () => {
  it('volume against its average', () => {
    expect(volumeMultiple(42, 35)).toBe('1.2×');
    expect(volumeMultiple(1200, 100)).toBe('12×');
    expect(volumeMultiple(0, 100)).toBe('0.0×');
    for (const [v, a] of [[null, 1], [1, null], [1, 0]] as const) expect(volumeMultiple(v, a)).toBeNull();
  });
  it('place in a range, clamped, null when the range is unusable', () => {
    expect(rangePct(15, 10, 20)).toBe(50);
    expect(rangePct(25, 10, 20)).toBe(100);
    expect(rangePct(5, 10, 20)).toBe(0);
    for (const [lo, hi] of [[null, 20], [10, null], [10, 10]] as const) expect(rangePct(15, lo, hi)).toBeNull();
  });
});

const days = (from: string, count: number, step = 1): ChartPoint[] => Array.from({ length: count }, (_, i) => ({ t: new Date(Date.parse(`${from}T00:00:00Z`) + i * step * 86_400_000).toISOString().slice(0, 10), c: 100 + i }));
const minutes = (from: string, count: number, step: number): ChartPoint[] => Array.from({ length: count }, (_, i) => ({ t: new Date(Date.parse(from) + i * step * 60_000).toISOString(), c: 100 + i }));
const week = ['18', '21', '22', '23', '24'].flatMap((d) => minutes(`2026-12-${d}T14:30:00Z`, 13, 30));
const SERIES: Record<(typeof STOCK_RANGES)[number], ChartPoint[]> = {
  '1d': minutes('2026-12-23T14:30:00Z', 78, 5), '1w': week, '1m': days('2026-11-25', 30), '3m': days('2026-09-26', 90), '1y': days('2025-12-26', 366), '5y': days('2021-12-20', 262, 7),
};

describe('axisLabels', () => {
  it('never repeats a label, fits the width and keeps the order, for every range from a phone to a desktop', () => {
    for (const range of STOCK_RANGES)
      for (const width of [270, 320, 470]) {
        const points = SERIES[range];
        const labels = axisLabels(points, range, width, 'America/New_York', 'en-GB');
        const texts = labels.map((l) => l.text);
        expect(texts.length, `${range} ${width}`).toBeGreaterThanOrEqual(2);
        expect(new Set(texts).size, `${range} ${width} ${texts}`).toBe(texts.length);
        labels.slice(1).forEach((l, k) => expect(((l.i - labels[k].i) * width) / (points.length - 1), `${range} ${width} ${texts}`).toBeGreaterThan(texts[k].length * 6));
      }
  });
  it('1D shows whole hours of the exchange, 1W the days, 1Y months, 5Y years', () => {
    expect(axisLabels(SERIES['1d'], '1d', 900, 'America/New_York', 'en-GB').map((l) => l.text)).toEqual(['10:00', '11:00', '12:00', '13:00', '14:00', '15:00']);
    expect(axisLabels(week, '1w', 900, 'America/New_York', 'en-GB').map((l) => l.text)).toEqual(['Fri 18', 'Mon 21', 'Tue 22', 'Wed 23', 'Thu 24']);
    expect(axisLabels(SERIES['1y'], '1y', 900, 'UTC', 'en-GB').map((l) => l.text)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec']);
    expect(axisLabels(SERIES['5y'], '5y', 900, 'UTC', 'en-GB').map((l) => l.text)).toEqual(['2022', '2023', '2024', '2025', '2026']);
  });
  it('a new listing with a few days of a long range falls back to dates', () => {
    const texts = axisLabels(days('2026-12-01', 10), '5y', 470, 'UTC', 'en-GB').map((l) => l.text);
    expect(texts[0]).toBe('1 Dec 2026');
    expect(new Set(texts).size).toBe(texts.length);
    expect(axisLabels([], '1y', 400)).toEqual([]);
    expect(axisLabels(days('2026-12-01', 1), '1y', 400, 'UTC', 'en-GB')).toEqual([{ i: 0, text: '1 Dec 2026' }]);
  });
});

describe('point labels', () => {
  it('intraday in the time of the exchange, days as dates, 5Y as weeks', () => {
    expect(pointLabel('2026-12-24T14:30:00.000Z', '1d', 'America/New_York', 'en-GB')).toMatch(/Thu,? 24 Dec,? 09:30/);
    expect(pointLabel('2026-12-24T08:00:00.000Z', '1w', 'Europe/Paris', 'en-GB')).toMatch(/09:00/);
    expect(pointLabel('2026-12-24', '1y', 'UTC', 'en-GB')).toBe('24 Dec 2026');
    expect(pointLabel('2026-12-21', '5y', 'UTC', 'en-GB')).toBe('Week of 21 Dec 2026');
    expect(zoneLabel('America/New_York')).toBe('New York time');
  });
});

describe('scrubAt', () => {
  const points = [{ t: 'a', c: 100 }, { t: 'b', c: 110 }, { t: 'c', c: 90 }];
  it('measures from the first close, or from the previous close when there is one', () => {
    expect(scrubAt(points, 1, null)).toMatchObject({ t: 'b', price: 110, pct: expect.closeTo(10) });
    expect(scrubAt(points, null, null)).toMatchObject({ t: 'c', pct: expect.closeTo(-10) });
    expect(scrubAt(points, 1, 88)?.pct).toBeCloseTo(25);
  });
  it('clamps the index and copes with nothing to show', () => {
    expect(scrubAt(points, 99, null)?.t).toBe('c');
    expect(scrubAt([], 0, null)).toBeNull();
    expect(scrubAt([{ t: 'a', c: 0 }], 0, null)?.pct).toBeNull();
  });
});

describe('withLatest', () => {
  const points = [{ t: '2026-12-24T17:50:00Z', c: 1 }, { t: '2026-12-24T17:55:00Z', c: 2 }];
  const quote = { price: 3, asOf: '2026-12-24T18:00:00Z' };
  it('the last intraday bar takes a later price, and nothing else changes', () => {
    expect(withLatest({ range: '1d', points }, quote)).toEqual([points[0], { t: points[1].t, c: 3 }]);
    expect(withLatest({ range: '1d', points }, { ...quote, asOf: '2026-12-23T18:00:00Z' })).toBe(points);
    expect(withLatest({ range: '1y', points }, quote)).toBe(points);
    expect(withLatest(null, quote)).toEqual([]);
  });
});

describe('chartSpan', () => {
  const points = [{ t: 'a', c: 100 }, { t: 'b', c: 110 }];
  it('always holds the previous close, and a target only when it would not squash the line', () => {
    expect(chartSpan(points, 95, null)).toEqual({ lo: 95, hi: 110, targetFits: false });
    expect(chartSpan(points, null, 92)).toEqual({ lo: 92, hi: 110, targetFits: true });
    expect(chartSpan(points, null, 50)).toEqual({ lo: 100, hi: 110, targetFits: false });
  });
  it('axis decimals follow the step', () => {
    expect([tickText(5, 1), tickText(5, 0.5), tickText(5, 0.05)].map((t) => t.replace(',', '.'))).toEqual(['5', '5.0', '5.00']);
    // a currency pair moves in ten-thousandths, and a quarter step needs both its decimals
    expect([tickText(1.0702, 0.0002), tickText(1.25, 0.25)].map((t) => t.replace(',', '.'))).toEqual(['1.0702', '1.25']);
  });
});

describe('withoutDetail', () => {
  const quote: Quote = { symbol: 'AAPL', price: 10, change: 1, changePct: 11, currency: 'USD', asOf: '2026-12-24T18:00:00Z', source: 'test', type: 'Stock' };
  it('a quote alone gives the price and nothing invented', () => {
    const { status, detail } = withoutDetail('AAPL', { quotes: [quote], errors: [] });
    expect(status).toBe('ready');
    expect(detail).toMatchObject({ price: 10, currency: 'USD', type: 'Stock', marketCap: null, pe: null, volume: null, nextEarnings: null });
  });
  it('no quote: not known; no answer: a failure to retry', () => {
    expect(withoutDetail('ZZZZQ', { quotes: [], errors: [{ symbol: 'ZZZZQ', reason: 'no data' }] })).toEqual({ status: 'unknown', detail: null });
    expect(withoutDetail('AAPL', null)).toEqual({ status: 'error', detail: null });
  });
});

it('askQuestion names the ticker and fits the server limit', () => {
  expect(askQuestion('MC.PA')).toMatch(/MC\.PA.*\?$/);
  expect(askQuestion('MC.PA').length).toBeLessThanOrEqual(500);
});

describe('remember', () => {
  it('keeps the entries written last, up to the cap', () => {
    const cache = new Map<string, number>();
    remember(cache, 'a', 1, 2);
    remember(cache, 'b', 2, 2);
    remember(cache, 'a', 3, 2); // written again: now the newest
    remember(cache, 'c', 4, 2);
    expect([...cache]).toEqual([['a', 3], ['c', 4]]);
  });
});

describe('labelAtEnd', () => {
  // a 300px line with a 100px label whose baseline is 100
  const line = (y: (x: number) => number) => Array.from({ length: 31 }, (_, i) => [i * 10, y(i * 10)] as const);
  const at = (y: (x: number) => number) => labelAtEnd(line(y), 100, 100, 0, 300);
  it('takes the end the price stays away from, the left one on a tie', () => {
    expect(at((x) => (x < 150 ? 100 : 20))).toBe(true);
    expect(at((x) => (x < 150 ? 20 : 100))).toBe(false);
    expect(at(() => 20)).toBe(false);
  });
});
