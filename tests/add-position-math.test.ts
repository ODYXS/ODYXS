// Add position: the market follows the ticker, and the live "what would this change" line.
import { describe, expect, it } from 'vitest';
import { marketOf, whatIfText } from '../src/features/dashboard/addPositionMath';
import { simulateBuy } from '../src/features/plan/buyNextMath';

describe('marketOf', () => {
  it('follows the ticker, and the switch overrides it', () => {
    expect(marketOf('nvda', null)).toBe('US');
    expect(marketOf(' mc.pa ', null)).toBe('EU');
    expect(marketOf('MC.PA', 'US')).toBe('US');
  });
  it('a ticker that says nothing keeps the known market', () => {
    expect(marketOf('VOD.L', null, 'EU')).toBe('EU');
    expect(marketOf('VOD.L', null)).toBe('US');
  });
});

describe('whatIfText', () => {
  const side = (weight: number, score: number | null) => ({ weight, score, topTicker: null, topWeight: 0, us: 0, eu: 0 });
  it('one line: amount, weight, score', () => {
    expect(whatIfText('NVDA', '€200', { before: side(5.2, 87.4), after: side(38.6, 76), unpriced: [] })).toBe('Adds €200 to NVDA → NVDA 5% → 39% · Risk score 87 → 76');
  });
  it('leaves an unknown score out and says what is not counted', () => {
    expect(whatIfText('NVDA', '€•••.••', { before: side(0, null), after: side(100, 80), unpriced: ['XYZ'] })).toBe('Adds €•••.•• to NVDA → NVDA 0% → 100% · without XYZ (no price)');
  });
  it('agrees with simulateBuy', () => {
    const sim = simulateBuy({ holdings: [{ ticker: 'AAPL', value: 300, region: 'US', currency: 'USD', kind: 'Stock' }], displayCurrency: 'EUR', cash: null }, { ticker: 'NVDA', region: 'US', kind: 'Stock', amount: 100 });
    expect(whatIfText('NVDA', '€100', sim)).toMatch(/^Adds €100 to NVDA → NVDA 0% → 25% · Risk score \d+ → \d+$/);
  });
});
