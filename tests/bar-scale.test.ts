// The scale behind the bars of the stock sheet. Run: npx vitest run tests/bar-scale.test.ts
import { describe, expect, it } from 'vitest';
import { barScale, pointChange } from '../src/features/stock/barScale';

describe('bar scale', () => {
  it('starts at zero on the left when nothing is negative, with a full track worth at least `full`', () => {
    const { zero, bars } = barScale([56.7, 25], 100);
    expect(zero).toBe(0);
    expect(bars[0]).toEqual({ width: expect.closeTo(56.7), negative: false });
  });
  it('widens past `full` instead of saturating', () => {
    const { bars } = barScale([117.9, 100, 32], 100);
    expect(bars[0]?.width).toBeCloseTo(100);
    expect(bars[1]?.width).toBeLessThan(90);
  });
  it('draws losses to the left of the zero line, on the same scale as gains', () => {
    const { zero, bars, at } = barScale([60, -20, -10], 100);
    expect(zero).toBeCloseTo(25);
    expect(bars[1]).toEqual({ width: expect.closeTo(25), negative: true });
    expect(bars[2]?.width).toBeCloseTo(12.5);
    expect(at(60)).toBeCloseTo(100);
  });
  it('keeps room for a small loss next to large gains, and for a small gain next to large losses', () => {
    const loss = barScale([90, -0.1], 100);
    expect(loss.zero).toBeCloseTo(4);
    expect(loss.bars[1]).toMatchObject({ negative: true });
    expect(barScale([-90, 0.1]).zero).toBeCloseTo(96);
  });
  it('puts the zero line in the middle when every figure is a loss', () => {
    const { zero, bars } = barScale([-2, -1], 100);
    expect(zero).toBe(50);
    expect(bars.map((b) => b?.width)).toEqual([50, 25]);
  });
  it('gives a missing figure no bar, and survives nothing at all', () => {
    expect(barScale([null, NaN, 5]).bars.slice(0, 2)).toEqual([null, null]);
    expect(barScale([null]).zero).toBe(0);
    expect(barScale([0]).bars[0]).toEqual({ width: 0, negative: false });
  });
});

describe('change in points', () => {
  it('runs from the first year with a figure to the last one', () => {
    expect(pointChange([null, 41.2, 42.9, 49.4])).toEqual({ points: expect.closeTo(8.2), from: 1 });
    expect(pointChange([1, -75.6, null])?.points).toBeCloseTo(-76.6);
    expect(pointChange([null, 3])).toBeNull();
  });
});
