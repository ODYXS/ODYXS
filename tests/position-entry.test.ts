// The position form (Amount <-> Shares, currency label) and fees in the cost basis: valuation, totals, evolution series, formulas, risk returns.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import { summarise, validatePosition, valuePosition } from '../src/lib/portfolio';
import type { Position, PositionInput } from '../src/lib/portfolio';
import { portfolioSeries } from '../src/lib/portfolioSeries';
import { amountFromShares, currencyLabel, entryInput, sharesFromAmount } from '../src/features/dashboard/entryMath';
import type { EntryForm } from '../src/features/dashboard/entryMath';
import { holdingKinds } from '../src/features/dashboard/ideas';
import { dailyReturns } from '../src/features/dashboard/riskMath';
import { addFormula, investedFees } from '../src/features/dashboard/traceMath';

const rates = { EUR: 1, USD: 1.25 };
const pos = (over: Partial<Position> = {}): Position => ({
  id: 'p1', ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 10, buy_price: 100, buy_date: '2024-01-02', created_at: '2024-01-02T00:00:00Z', ...over,
});
const quote = (over: Partial<Quote> = {}): Quote => ({ symbol: 'AAPL', price: 120, change: 2, changePct: 1.7, currency: 'USD', asOf: '2025-01-01T00:00:00Z', source: 'test', ...over });
const form: EntryForm = { ticker: 'NVDA', region: 'US', mode: 'shares', quantity: '2', amount: '', price: '50', fees: '', date: '2024-01-02' };

describe('amount and shares', () => {
  it('turns an amount into shares at the buy price, and back', () => {
    expect(sharesFromAmount('100', '136.2')).toBe('0.73421439');
    expect(sharesFromAmount('100', '3')).toBe('33.33333333');
    expect(amountFromShares('0.73421439', '136.2')).toBe('100');
  });
  it('gives nothing rather than a number when either side is missing, zero or not a number', () => {
    for (const [a, p] of [['', '10'], ['100', ''], ['100', '0'], ['-5', '10'], ['abc', '10'], ['1e-12', '1000']]) expect(sharesFromAmount(a, p)).toBe('');
    expect(amountFromShares('', '10')).toBe('');
  });
  it('hands the computed quantity to validation in amount mode', () => {
    const input = entryInput({ ...form, mode: 'amount', amount: '100', quantity: '999' }, { extras: true });
    expect(input.quantity).toBe('2');
    expect(validatePosition(input)).toMatchObject({ ok: true, value: { quantity: 2, fees: 0 } });
    expect(validatePosition(entryInput({ ...form, mode: 'amount', amount: '100', price: '' }, { extras: true }))).toMatchObject({ ok: false });
  });
  it('labels the currency, and keeps the one the ticker really trades in', () => {
    expect(currencyLabel('USD')).toBe('USD ($)');
    expect(currencyLabel('EUR')).toBe('EUR (€)');
    expect(currencyLabel('GBp')).toBe('GBp');
    expect(validatePosition(entryInput({ ...form, ticker: 'CSPX.AS', region: 'EU' }, { extras: true, currency: 'USD' }))).toMatchObject({ ok: true, value: { currency: 'USD' } });
    const pence = validatePosition(entryInput(form, { extras: true, currency: 'GBp' }));
    expect(pence.ok ? '' : pence.errors.currency).toContain('GBp');
  });
  it('drops the ETF / Stock choice only when the ticker changed', () => {
    expect(entryInput(form, { extras: true })).not.toHaveProperty('asset_type');
    expect(entryInput(form, { extras: true, clearType: true })).toMatchObject({ asset_type: null });
  });
});

describe('fees are part of the cost basis', () => {
  it('rejects negative or unreadable fees and reads a blank as none', () => {
    const base: PositionInput = { ticker: 'AAPL', quantity: 1, buy_price: 10, buy_date: '2024-01-02' };
    for (const fees of [-1, 'abc']) expect(validatePosition({ ...base, fees })).toMatchObject({ ok: false, errors: { fees: 'Fees must be 0 or more.' } });
    expect(validatePosition({ ...base, fees: ' ' })).toMatchObject({ ok: true, value: { fees: 0 } });
    expect(validatePosition({ ...base, fees: '1.5' })).toMatchObject({ ok: true, value: { fees: 1.5 } });
  });
  it('adds them to the cost, which lowers the gain', () => {
    expect(valuePosition(pos({ fees: 50 }), quote(), rates, 'USD')).toMatchObject({ cost: 1050, gain: 150, marketValue: 1200 });
    const s = summarise([pos({ fees: 50 })], { AAPL: quote() }, rates, 'EUR'); // 1 USD = 0.8 EUR
    expect(s.totalCost).toBeCloseTo(840);
    expect(s.totalGain).toBeCloseTo(120);
    expect(investedFees(s.rows)).toBeCloseTo(40);
  });
  it('adds them to invested in the evolution series, without counting them as a market fall', () => {
    const histories = { AAPL: { symbol: 'AAPL', currency: 'USD', points: [{ t: '2024-01-02', c: 100 }, { t: '2024-01-03', c: 100 }] } };
    const positions = [pos(), pos({ id: 'p2', buy_date: '2024-01-03', fees: 50 })];
    const { points } = portfolioSeries({ positions, histories, rates, displayCurrency: 'USD', range: '1y' });
    expect(points).toEqual([{ t: '2024-01-02', value: 1000, invested: 1000 }, { t: '2024-01-03', value: 2000, invested: 2050, fees: 50 }]);
    expect(dailyReturns(points)).toEqual([0]);
  });
  it('writes the cash sum for the net worth popover', () => {
    expect(addFormula('Holdings', 100, 'Cash', 25, (n) => `€${n}`)).toBe('Holdings €100 + Cash €25 = €125');
  });
});

describe('holding types', () => {
  it('prefers the user choice, then the quote data, then the curated list; unknown stays unknown', () => {
    const screen = [{ symbol: 'AAA', kind: 'Stock' }, { symbol: 'BBB', kind: 'ETF' }] as Parameters<typeof holdingKinds>[0];
    const rows = summarise(
      [pos({ ticker: 'AAA' }), pos({ ticker: 'BBB' }), pos({ ticker: 'CCC' }), pos({ ticker: 'DDD' }), pos({ id: 'p9', ticker: 'CCC', asset_type: 'Stock' })],
      {}, rates, 'USD',
    ).rows;
    const quotes = { AAA: quote({ symbol: 'AAA', type: 'ETF' }), CCC: quote({ symbol: 'CCC', type: 'ETF' }) };
    expect(holdingKinds(screen, quotes, rows)).toEqual({ AAA: 'ETF', BBB: 'ETF', CCC: 'Stock' });
  });
});
