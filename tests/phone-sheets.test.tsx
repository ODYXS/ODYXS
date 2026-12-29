// Phone sheets and suggestion rows: when a field may take the focus on open, the month's progress row in its four states, and the ticker
// suggestion row. Run: npx vitest run tests/phone-sheets.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MonthActions } from '../src/features/buynext/MonthActions';
import { shouldAutoFocusInput } from '../src/features/dashboard/autoFocus';
import { CurrencyContext } from '../src/features/dashboard/data/CurrencyContext';
import type { CurrencyValue } from '../src/features/dashboard/data/CurrencyContext';
import { TickerOption } from '../src/features/dashboard/TickerCombobox';
import { monthOf } from '../src/features/portfolio/monthLog';
import { PortfolioContext } from '../src/features/portfolio/PortfolioContext';
import type { Portfolio } from '../src/features/portfolio/PortfolioContext';

vi.mock('../src/components/usePhone', () => ({ usePhone: () => true, isPhone: () => true, watchKeyboard: () => () => {} }));

const currency = { currency: 'EUR', hidden: false, format: (n: number) => `${n} EUR`, convert: (n: number) => n } as unknown as CurrencyValue;

const head = (logged: number, monthly: number) => {
  const portfolio = {
    monthLog: { status: 'ready', rows: logged ? [{ month: monthOf(), contributed: logged, currency: 'EUR' }] : [] },
    plan: { status: 'ready' },
  } as unknown as Portfolio;
  return renderToStaticMarkup(
    <CurrencyContext.Provider value={currency}>
      <PortfolioContext.Provider value={portfolio}>
        <MonthActions monthly={monthly} ready title={<h2>Month</h2>}><button type="button">Edit plan</button></MonthActions>
      </PortfolioContext.Provider>
    </CurrencyContext.Provider>,
  );
};

describe('the month on a phone', () => {
  it('reads at zero, partial, complete and with no planned amount', () => {
    expect(head(0, 120)).toContain('<span>0 EUR of 120 EUR</span><b>120 EUR left</b>');
    expect(head(30, 120)).toContain('<b>90 EUR left</b>');
    expect(head(30, 120)).toContain('style="width:25%"');
    expect(head(150, 120)).toContain('<b>Done</b>');
    expect(head(150, 120)).toContain('style="width:100%"');
    const none = head(30, 0);
    expect(none).toContain('<span>30 EUR this month</span></p>');
    expect(none).not.toContain('bn-track');
  });

  it('puts Edit plan with the title, before the progress and the two actions', () => {
    const at = ['Month</h2>', 'Edit plan', 'bn-progress', 'Log contribution', 'Update cash'].map((t) => head(30, 120).indexOf(t));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at).not.toContain(-1);
  });
});

describe('focus on open', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes into a field with a mouse, not on a touch screen', () => {
    for (const touch of [false, true]) {
      vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: touch && q === '(pointer: coarse), (hover: none)' }) });
      expect(shouldAutoFocusInput()).toBe(!touch);
    }
  });
});

describe('a ticker suggestion', () => {
  const result = { symbol: 'ASML', name: 'ASML Holding N.V.', exchange: 'NASDAQ', type: 'Equity' as const, region: 'US' as const };

  it('marks a name shared with another result, so the exchange is shown', () => {
    expect(renderToStaticMarkup(<TickerOption result={result} twin={false} />)).not.toContain('data-twin');
    const twin = renderToStaticMarkup(<TickerOption result={result} twin />);
    expect(twin).toContain('data-twin="true"');
    expect(twin).toContain('<b>ASML</b>');
  });
});
