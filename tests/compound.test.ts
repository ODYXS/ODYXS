// The monthly growth factor of the plan's projections and the tolerant number parser. Run: npx vitest run tests/compound.test.ts
import { describe, expect, it } from 'vitest';
import { monthlyGrowthFactor, parseNumber } from '../src/lib/compound';

describe('monthlyGrowthFactor', () => {
  it('compounds monthly, quarterly and annually', () => {
    expect(monthlyGrowthFactor(12, 'monthly')).toBeCloseTo(1.01, 12);
    expect(monthlyGrowthFactor(8, 'quarterly') ** 3).toBeCloseTo(1.02, 12);
    expect(monthlyGrowthFactor(12, 'annually') ** 12).toBeCloseTo(1.12, 12);
  });
});

describe('parseNumber', () => {
  it.each([
    ['1 234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['1.234,5', 1234.5],
    ['1,234,567', 1234567],
    ['1.234.567', 1234567],
    ['1,5', 1.5],
    ['1234.5', 1234.5],
    ['  42  ', 42],
    ['1 234', 1234],
    ['-5', -5],
    ['−5.5', -5.5],
    ['.5', 0.5],
  ])('reads %j as %d', (text, expected) => expect(parseNumber(text)).toBe(expected));
  it('passes finite numbers through', () => expect(parseNumber(7.25)).toBe(7.25));
  it.each(['', '  ', 'abc', '1e3', '1,2.3.4', '--1', '1-', '12abc', 'Infinity'])('rejects %j', (text) => expect(parseNumber(text)).toBeNaN());
  it('rejects NaN and infinite numbers', () => {
    expect(parseNumber(Number.NaN)).toBeNaN();
    expect(parseNumber(Infinity)).toBeNaN();
  });
});
