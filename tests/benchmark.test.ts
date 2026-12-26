// The index comparison: the same money on the same days, with a deposit in the middle of the range. Run: npx vitest run tests/benchmark.test.ts
import { describe, expect, it } from 'vitest';
import { headlineAt, sameMoneyValues } from '../src/features/dashboard/evolutionMath';

// 1000 held at the start; 500 more bought on the third day, at a time the index had doubled
const points = [
  { t: '2025-01-06', value: 1000, invested: 800 },
  { t: '2025-01-07', value: 1100, invested: 800 },
  { t: '2025-01-08', value: 1700, invested: 1300 },
  { t: '2025-01-09', value: 1800, invested: 1300 },
];
const closes = [{ t: '2025-01-06', c: 100 }, { t: '2025-01-07', c: 100 }, { t: '2025-01-08', c: 200 }, { t: '2025-01-09', c: 220 }];

describe('same money in the index', () => {
  it('starts at the portfolio value and buys on the deposit day at that price', () => {
    // 10 units, then 2.5 more for the 500
    expect(sameMoneyValues(points, closes, 1, false)).toEqual([1000, 1000, 2500, 2750]);
  });
  it('does not count the deposit as performance', () => {
    const values = sameMoneyValues(points, closes, 1, false)!;
    const bench = headlineAt(points.map((p, i) => ({ ...p, value: values[i] })), null)!;
    expect(bench.change).toBeCloseTo(2750 - 1300 - 200); // value - invested - what was already gained at the start
    expect(bench.base).toBe(1000 + 500);
  });
  it('a flat index returns exactly the money put in, in any display currency', () => {
    const flat = closes.map((c) => ({ ...c, c: 50 }));
    expect(sameMoneyValues(points, flat, 0.5, true)).toEqual([800, 800, 1300, 1300]);
  });
  it('carries the last close over a gap and gives nothing rather than guessing a price', () => {
    // no close on the 7th and 8th: the deposit buys at the last one known (100)
    expect(sameMoneyValues(points, [closes[0], closes[3]], 1, false)?.map(Math.round)).toEqual([1000, 1000, 1500, 3300]);
    expect(sameMoneyValues(points, [{ t: '2025-03-01', c: 10 }], 1, false)).toBeNull();
    expect(sameMoneyValues(points, [], 1, false)).toBeNull();
  });
});
