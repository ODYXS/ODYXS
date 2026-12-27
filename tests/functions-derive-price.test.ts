// Proves the buy price worked out from a broker screenshot: how printed figures are read (European formats, minus signs), each formula, the guardrails,
// and that amounts in two currencies are never combined. Run: npx vitest run tests/functions-derive-price.test.ts
import { describe, expect, it } from 'vitest';
import { decimalMark, estimate, moneyCurrency, readPrinted } from '../functions/_lib/derivePrice';
import type { Shown } from '../functions/_lib/derivePrice';
import { parseScreenshot, priceRow, quotesNeeded } from '../functions/_lib/screenshot';
import type { Quote } from '../functions/_lib/types';

const usd = (n: number) => ({ n, currency: 'USD' });
const eur = (n: number) => ({ n, currency: 'EUR' });
const NONE: Shown = { price: null, value: null, pnl: null, pct: null, quantity: null };
const quote = (symbol: string, price: number, currency = 'USD'): Quote => ({ symbol, price, currency, change: 0, changePct: 0, asOf: '', source: 'x' });

const BLANK = { ticker: 'NVDA', name: 'NVIDIA', market: null, quantity: null, amount: null, buyPrice: null, currency: null, buyDate: null, fees: null, unsure: [] };
const rows = (...raw: Record<string, unknown>[]) => parseScreenshot(JSON.stringify({ positions: raw.map((r) => ({ ...BLANK, ...r })) }))!;
const read = (raw: Record<string, unknown>, q?: Quote) => priceRow(rows(raw)[0], q);

describe('a printed figure', () => {
  it('is read in both number styles, with any minus sign', () => {
    const n = (s: unknown, mark: '.' | ',' | null = null, percent = false) => { const r = readPrinted(s, mark, percent); return r && r.n * (r.sign || 1); };
    for (const [s, want] of [
      ['1.234,56 €', 1234.56], ['$1,234.56', 1234.56], ['1 234,56 €', 1234.56], ["CHF 1'234.50", 1234.5], ['1.234.567', 1234567], ['0,125', 0.125], ['1234,567', 1234.567],
      ['−9,22 €', -9.22], ['-€9.22', -9.22], ['–9.22', -9.22], ['9,22-', -9.22], ['▼ 9.22', -9.22], ['+14.50', 14.5], [-9.22, -9.22],
      ['1.234', null], ['1.2K', null], ['3 Mio', null], ['12.4%', null], ['5.00 (2.00)', null], ['1,23,456.7', null], ['n/a', null], ['', null], [null, null], [NaN, null],
    ] as const) expect(n(s), String(s)).toBe(want);
    expect(n('1.234', ',')).toBe(1234);
    expect(n('1.234', '.')).toBe(1.234);
    expect(n('−36,68 %', null, true)).toBe(-36.68);
    expect(n('(36.68%)', null, true)).toBe(36.68);
    expect(readPrinted('36.68%', null, true)?.sign).toBe(0);
  });

  it('takes the decimal separator from the figures that show it', () => {
    expect(decimalMark(['1.234', '−36,68 %'])).toBe(',');
    expect(decimalMark(['1.234'])).toBeNull();
    expect(decimalMark(['1,5', '1.5'])).toBeNull();
  });

  it('has a currency only when the text and the code agree', () => {
    expect(moneyCurrency('9,22 €', null)).toBe('EUR');
    expect(moneyCurrency('9.22', 'usd')).toBe('USD');
    expect(moneyCurrency('$9.22', null)).toBeNull();
    expect(moneyCurrency('$9.22', 'EUR')).toBeNull();
    expect(moneyCurrency('€9.22', 'USD')).toBeNull();
    for (const [raw, code] of [['120p', 'GBP'], ['120', 'GBp'], ['120 GBX', null]]) expect(moneyCurrency(raw, code)).toBeNull();
  });
});

describe('the formulas', () => {
  const price = (over: Partial<Shown>, currency: string | null = null) => { const e = estimate({ ...NONE, ...over }, currency); return e && [e.buyPrice, e.derived.source]; };
  it('apply in order', () => {
    expect(price({ price: eur(132.61), pct: -36.68, value: eur(50), pnl: eur(1), quantity: 1 })).toEqual([209.4283, 'derived_from_price_and_pct']);
    expect(price({ value: usd(114.2), pnl: usd(14.2), pct: 50, quantity: 2 })).toEqual([50, 'derived_from_value_and_pnl']);
    expect(price({ value: usd(112.4), pct: 12.4, quantity: 4 })).toEqual([25, 'derived_from_value_and_pct']);
    expect(price({ price: usd(60), pnl: usd(-20), quantity: 2 })).toEqual([70, 'derived_from_price_and_pnl']);
    expect(price({ price: usd(0.0123456), pct: 0 })).toEqual([0.01235, 'derived_from_price_and_pct']);
  });

  it('refuse a total loss, a price of zero or less, and missing figures', () => {
    for (const pct of [-100, -150]) expect(price({ price: usd(10), pct })).toBeNull();
    expect(price({ value: usd(10), pnl: usd(10), quantity: 1 })).toBeNull();
    expect(price({ value: usd(10), pnl: usd(12), quantity: 1 })).toBeNull();
    expect(price({ value: usd(10), pct: 5 })).toBeNull();
    expect(price({ value: usd(10), pct: 5, quantity: 0 })).toBeNull();
    expect(price({ price: usd(10) })).toBeNull();
  });

  it('never combine two currencies, or an unknown one', () => {
    expect(price({ value: eur(100), pnl: usd(10), quantity: 1 })).toBeNull();
    expect(price({ price: usd(100), pnl: eur(10), quantity: 1 })).toBeNull();
    expect(price({ value: { n: 100, currency: null }, pnl: { n: 10, currency: null }, quantity: 1 })).toBeNull();
    expect(price({ value: eur(100), pct: 10, quantity: 1 }, 'USD')).toBeNull();
  });
});

describe('a row of the answer', () => {
  it('keeps a printed buy price, unless it is the current price misread', () => {
    const now = { currentPrice: '$150.00', priceCurrency: 'USD', pnlPercent: '+50.00%' };
    expect(read({ ...now, buyPrice: 101, currency: 'USD' })).toMatchObject({ buyPrice: 101, derived: null });
    expect(read({ ...now, buyPrice: 150, currency: 'USD' })).toMatchObject({ buyPrice: 100, derived: { currency: 'USD', currentPrice: 150, pnlPercent: 50 } });
    expect(read({ ...now, buyPrice: 150, currency: 'USD', pnlPercent: '0.00%' })).toMatchObject({ buyPrice: 150, derived: null });
  });

  it('settles the sign, and marks the price when nothing tells gain from loss', () => {
    const now = { currentValue: '€15.92', valueCurrency: 'EUR', pnlAmount: '−€9.22', pnlCurrency: 'EUR', quantity: 2, ticker: 'MC.PA' };
    expect(read(now)).toMatchObject({ buyPrice: 12.57, check: [] });
    expect(read({ ...now, pnlPercent: '36.68%', currentPrice: '€7.96', priceCurrency: 'EUR' })).toMatchObject({ buyPrice: 12.5711, derived: { pnlPercent: -36.68 }, check: [] });
    expect(read({ ...now, pnlPercent: '+36.68%' })).toMatchObject({ buyPrice: null, derived: null });
    expect(read({ ...now, pnlAmount: '€9.22' }).check).toEqual(['buyPrice']);
    expect(read({ ...now, unsure: ['pnlAmount'] }).check).toEqual(['buyPrice']);
  });

  it('says when the percent comes from an account in another currency', () => {
    const shown = { currentPrice: '$132.61', priceCurrency: 'USD', currentValue: '113,00 €', valueCurrency: 'EUR', pnlPercent: '−36,68 %', quantity: 1 };
    expect(read(shown)).toMatchObject({ buyPrice: 209.4283, derived: { currency: 'USD', accountCurrency: 'EUR' } });
  });

  it('asks for a quote only when it is needed, and only for a ticker on the market shown', () => {
    expect(quotesNeeded(rows(
      { pnlPercent: '-36.68%' }, { pnlPercent: '-3%' }, // the same ticker once
      { ticker: 'AAPL', pnlPercent: '+5%', buyPrice: 100 }, { ticker: 'MSFT', pnlPercent: '+5%', currentPrice: '$400', priceCurrency: 'USD' },
      { ticker: 'MC', market: 'EU', pnlPercent: '+5%' }, { ticker: null, pnlPercent: '+5%' }, { ticker: 'TSLA' }, { ticker: 'AMD', pnlAmount: '+5 €', quantity: 1 }, { ticker: 'KO', pnlPercent: '-100%' },
    ))).toEqual(['NVDA']);
  });

  it('uses the live quote, and leaves the price empty without one', () => {
    const q = quote('NVDA', 132.61);
    expect(read({ pnlPercent: '-36.68%' }, q)).toMatchObject({ buyPrice: 209.4283, derived: { source: 'derived_from_live_quote', currentPrice: 132.61 }, check: [] });
    expect(read({ pnlPercent: '-36.68%' })).toMatchObject({ buyPrice: null, derived: null });
    expect(read({ pnlAmount: '+$10.00', pnlCurrency: 'USD', quantity: 2 }, q)).toMatchObject({ buyPrice: 127.61, derived: { source: 'derived_from_live_quote' } });
  });

  it('checks that a bare ticker in a list in euros is the US stock before using its quote', () => {
    const held = { currentValue: '113,00 €', valueCurrency: 'EUR', pnlPercent: '−36,68 %', quantity: 1 };
    expect(read(held, quote('NVDA', 132.61))).toMatchObject({ buyPrice: 209.4283, derived: { currency: 'USD', accountCurrency: 'EUR' }, check: [] });
    // LVMH near 600 EUR is not Moelis near 70 USD: the euro price is kept, and the form warns about the currency
    expect(read({ ...held, ticker: 'MC', currentValue: '600,00 €' }, quote('MC', 70))).toMatchObject({ buyPrice: 947.5679, derived: { currency: 'EUR' } });
    expect(read({ ...held, quantity: null }, quote('NVDA', 132.61)).check).toEqual(['ticker']);
    // the exchange says US: no euro price for it when the quote fails
    expect(read({ ...held, market: 'US' })).toMatchObject({ buyPrice: null, derived: null });
  });

  it('never works out shares from an amount in another currency', () => {
    expect(read({ amount: 100, currency: 'EUR', pnlPercent: '+10%', market: 'US' }, quote('NVDA', 110))).toMatchObject({ amount: 100, buyPrice: null, derived: null });
  });
});
