// Update cash (add, withdraw, set; currencies; never below zero) and the portfolio's quote symbols (nothing until every list has answered).
// Run: npx vitest run tests/cash-quotes.test.ts
import { describe, expect, it } from 'vitest';
import { cashAfter } from '../src/features/plan/cashMath';
import { DEFAULT_PLAN } from '../src/features/plan/planData';
import { quoteSymbols } from '../src/features/portfolio/usePortfolioQuotes';
import { convert } from '../src/lib/currency';

const RATES = { EUR: 1, USD: 2 };
const rated = (n: number, from: string, to: string) => convert(n, from, to, RATES);
const bare = (n: number, from: string, to: string) => convert(n, from, to, {});
const plan = { ...DEFAULT_PLAN, cash: 100, currency: 'EUR' as const, monthly_saving: 40 };

describe('update cash', () => {
  it('adds, withdraws and sets, with decimal commas', () => {
    expect(cashAfter(plan, 'add', '20,5', 'EUR', rated)).toEqual({ ok: true, plan: { ...plan, cash: 120.5 } });
    expect(cashAfter(plan, 'withdraw', '100', 'EUR', rated)).toEqual({ ok: true, plan: { ...plan, cash: 0 } });
    expect(cashAfter(plan, 'set', '7', 'EUR', rated)).toEqual({ ok: true, plan: { ...plan, cash: 7 } });
  });

  it('converts into the currency of the balance; a new total or a first balance moves the plan', () => {
    expect(cashAfter(plan, 'add', '50', 'USD', rated)).toEqual({ ok: true, plan: { ...plan, cash: 125 } });
    expect(cashAfter(plan, 'set', '50', 'USD', rated)).toEqual({ ok: true, plan: { ...plan, currency: 'USD', cash: 50, monthly_saving: 80 } });
    expect(cashAfter({ ...plan, cash: 0 }, 'add', '50', 'USD', rated)).toEqual({ ok: true, plan: { ...plan, currency: 'USD', cash: 50, monthly_saving: 80 } });
  });

  it('refuses below zero, missing rates and empty or negative amounts', () => {
    for (const r of [cashAfter(plan, 'withdraw', '100,01', 'EUR', rated), cashAfter(plan, 'add', '5', 'USD', bare), cashAfter(plan, 'set', '', 'EUR', rated), cashAfter(plan, 'add', '-5', 'EUR', rated)]) expect(r.ok).toBe(false);
  });
});

describe('portfolio quote symbols', () => {
  const list = (status: string, ...tickers: string[]) => ({ status, items: tickers.map((ticker) => ({ ticker })) });

  it('asks for nothing until every list has answered', () => {
    expect(quoteSymbols([list('loading'), list('loading'), list('ready', 'VOO')])).toEqual([]);
    expect(quoteSymbols([list('ready', 'ANT'), list('loading'), list('ready', 'VOO')])).toEqual([]);
    expect(quoteSymbols([list('ready', 'ANT'), list('ready'), list('ready', 'VOO')])).toEqual(['ANT', 'VOO']);
  });

  it('is not blocked by a list that failed', () => {
    expect(quoteSymbols([list('ready', 'ANT'), list('error'), list('unavailable')])).toEqual(['ANT']);
  });
});
