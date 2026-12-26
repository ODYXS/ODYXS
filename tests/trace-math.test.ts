// The holdings / lots label and the formula texts behind the dashboard's "i" popovers.
import { describe, expect, it } from 'vitest';
import type { PortfolioRow } from '../src/lib/portfolio';
import { gapFormula, holdingsLabel, ratioFormula, sumFormula } from '../src/features/dashboard/traceMath';

const row = (ticker: string): PortfolioRow => ({
  position: { id: ticker, ticker, region: 'US', currency: 'USD', quantity: 1, buy_price: 1, buy_date: '2026-10-12', created_at: '' },
  valuation: { stale: true, reason: 'no-quote' },
});
const money = (n: number) => `${n < 0 ? '-' : ''}€${Math.abs(n).toFixed(2)}`;

describe('holdingsLabel', () => {
  it('counts distinct tickers as holdings and rows as lots', () => {
    expect(holdingsLabel(['SPCX', 'SPCX', 'SPCX', 'TSLA', 'NVDA'].map(row))).toBe('3 holdings · 5 lots');
    expect(holdingsLabel([row('TSLA')])).toBe('1 holding · 1 lot');
    expect(holdingsLabel([])).toBe('0 holdings · 0 lots');
  });
});

describe('formulas', () => {
  it('writes the unrealised gain with the live figures, -2.04% as the stats band shows', () => {
    expect(gapFormula('Live value', 345.64, 'Cost basis', 352.84, money)).toBe('Live value €345.64 − Cost basis €352.84 = -€7.20');
    expect(ratioFormula(345.64 - 352.84, 352.84, money, 'en-GB')).toBe('-€7.20 ÷ €352.84 = -2.04%');
    expect(ratioFormula(1, 0, money)).toBeNull();
  });
  it('adds up the terms and folds a long tail without losing it from the total', () => {
    expect(sumFormula([{ name: 'A', amount: 1 }, { name: 'B', amount: 2 }], money)).toBe('A €1.00 + B €2.00 = €3.00');
    const many = Array.from({ length: 8 }, (_, i) => ({ name: `T${i}`, amount: 1 }));
    expect(sumFormula(many, money)).toBe('T0 €1.00 + T1 €1.00 + T2 €1.00 + T3 €1.00 + T4 €1.00 + T5 €1.00 + 2 more €2.00 = €8.00');
  });
});
