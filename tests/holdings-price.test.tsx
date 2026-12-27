// The Price column of Holdings is in the display currency, like Value and Gain; without a rate it keeps the ticker's own currency and symbol.
// Run: npx vitest run tests/holdings-price.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CurrencyContext } from '../src/features/dashboard/data/CurrencyContext';
import type { CurrencyValue } from '../src/features/dashboard/data/CurrencyContext';
import { PositionsSection } from '../src/features/dashboard/PositionsSection';
import type { Quote } from '../src/lib/apiTypes';
import { convert, formatMoney } from '../src/lib/currency';
import type { PortfolioRow } from '../src/lib/portfolio';

vi.mock('../src/features/dashboard/data/useNames', () => ({ useNames: () => ({}), seedName: () => {} })); // its store has no server snapshot

const row = { position: { id: '1', ticker: 'NVDA', region: 'US', currency: 'USD', quantity: 1, buy_price: 100, buy_date: '2026-01-05' }, valuation: { stale: false, marketValue: 100, cost: 50, gain: 50, gainPct: 100, dayChange: 0 } } as PortfolioRow;
const quotes = { NVDA: { symbol: 'NVDA', price: 200, change: 0, changePct: 0, currency: 'USD', asOf: '2026-12-26T00:00:00Z', source: 't' } } as Record<string, Quote>;

const html = (rates: Record<string, number> | null) => {
  const value: CurrencyValue = {
    currency: 'EUR', setCurrency: () => {}, rates, ratesStatus: rates ? 'ready' : 'error', hidden: false, setHidden: () => {},
    convert: (amount, from, to = 'EUR') => (rates ? convert(amount, from, to, rates) : from === to ? amount : null),
    format: (amount, code = 'EUR') => formatMoney(amount, code),
  };
  const nothing = async () => ({ ok: true }) as never;
  return renderToStaticMarkup(
    <MemoryRouter>
      <CurrencyContext.Provider value={value}>
        <PositionsSection rows={[row]} quotes={quotes} status="ready" error={null} extras={true} onUpdate={nothing} onRemove={nothing} />
      </CurrencyContext.Provider>
    </MemoryRouter>,
  );
};

describe('holdings price', () => {
  it('shows the display currency with the native price under it, and no export links', () => {
    const out = html({ USD: 2, EUR: 1 });
    expect(out).toContain(`<td class="num">${formatMoney(100, 'EUR')}<span class="hold-native">${formatMoney(200, 'USD')}</span></td>`);
    expect(out).not.toMatch(/Export/);
  });

  it('keeps the native price and its own symbol when there is no rate', () => {
    const out = html(null);
    expect(out).toContain(`<td class="num">${formatMoney(200, 'USD')}</td>`);
    expect(out).not.toContain('hold-native');
  });
});
