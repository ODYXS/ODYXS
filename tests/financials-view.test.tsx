// The second tab of the stock sheet as shown: n/a for what no source gives, no empty sections, dates next to copied fund figures.
// Run: npx vitest run tests/financials-view.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FUNDS } from '../functions/_lib/funds';
import { FinancialsView } from '../src/features/stock/Financials';
import type { CompanyFinancials } from '../src/lib/apiTypes';

const na = { value: null };
const none = {
  currency: 'USD', yearEnd: null, quarters: [], years: [], payoutRatio: null,
  multiples: { pe: na, forwardPe: na, peg: na, ps: na, pb: na, evEbitda: na },
  returns: { gross: null, operating: null, net: null, roe: null, roa: null },
  balance: { asOf: null, cash: null, debt: null, freeCashFlow: null, debtToEquity: null, currentRatio: null },
};
const company = (over: Partial<CompanyFinancials> = {}): CompanyFinancials => ({ kind: 'company', symbol: 'X', asOf: '2026-12-24T18:00:00Z', dividendYield: null, analysts: null, surprises: [], ...none, ...over });
const show = (data: Parameters<typeof FinancialsView>[0]['data']) => renderToStaticMarkup(<FinancialsView data={data} />);

describe('financials view', () => {
  it('says so when there is nothing, with no empty section', () => {
    const html = show(company());
    expect(html).toContain('No published accounts');
    expect(html).not.toContain('<h3>');
  });

  it('shows only the sections it has, with n/a inside them', () => {
    const html = show(company({ multiples: { ...none.multiples, ps: { value: 4 } }, surprises: [{ quarter: 3, year: 2026, actual: 1, estimate: 2 }], analysts: { period: '2026-12-01', buy: 3, hold: 1, sell: 0 } }));
    expect(html).toContain('Price / sales');
    expect(html).toContain('n/a');
    expect(html).toContain('Miss');
    expect(html).toContain('4 analysts');
    expect(html).not.toContain('Profitability');
    expect(html).not.toContain('Revenue and earnings');
  });

  it('dates the fund figures and says what is missing', () => {
    const cw8 = show({ kind: 'fund', symbol: 'CW8.PA', asOf: '', dividendYield: null, facts: FUNDS['CW8.PA'] });
    expect(cw8).toMatch(/0[.,]38%/);
    expect(cw8).toContain('read on');
    expect(cw8).toContain('Of the index it tracks');
    expect(show({ kind: 'fund', symbol: 'VT', asOf: '', dividendYield: 1, facts: FUNDS.VT })).toContain('Not available for this fund');
    expect(show({ kind: 'fund', symbol: 'Z', asOf: '', dividendYield: 1, facts: null })).toContain('not available here for this fund');
  });
});
