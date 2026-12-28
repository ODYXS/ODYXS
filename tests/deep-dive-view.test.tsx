// The third tab as shown (n/a, reasons and assumptions in words), and the browser-side maths behind the portfolio part: sector share and overlap.
// Run: npx vitest run tests/deep-dive-view.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FUNDS } from '../functions/_lib/funds';
import { DeepDiveView } from '../src/features/stock/DeepDive';
import { LISTINGS, overlapWith, sectorShare } from '../src/features/stock/fitMath';
import type { CompanyDeepDive, FundDeepDive, ImpliedGrowth } from '../src/lib/apiTypes';

const none = { y3: null, y5: null };
const implied = (over: Partial<ImpliedGrowth>): ImpliedGrowth => ({ growth: null, freeCashFlow: null, marketCap: null, years: 10, discountPct: 10, terminalPct: 2.5, ...over });
const company = (over: Partial<CompanyDeepDive> = {}): CompanyDeepDive => ({
  kind: 'company', symbol: 'X', asOf: '2026-12-24T18:00:00Z', listing: 'USD', currency: 'USD', yearEnd: null, sheetEnd: null,
  efficiency: { roic: null, fcfYield: null, fcfConversion: null, capex: null, sbc: null, shareChange: null },
  growth: { from: null, to: null, revenue: none, eps: none, fcf: none }, margins: [],
  stress: { netDebtToEbitda: null, interestCoverage: { value: null }, quickRatio: null },
  bands: { pe: null, evEbitda: null }, implied: implied({ why: 'missing' }), ...over,
});
const table = Object.fromEntries(Object.entries(FUNDS).map(([s, f]) => [s, f.holdings]));
const fund = (over: Partial<FundDeepDive> = {}): FundDeepDive => ({ kind: 'fund', symbol: 'VOO', asOf: '', listing: 'USD', adjusted: true, riskFreePct: 3, y3: null, y5: null, holdings: table, ...over });
const show = (data: CompanyDeepDive | FundDeepDive) => renderToStaticMarkup(<DeepDiveView data={data} />);

describe('deep dive view', () => {
  it('says why there is no implied growth, and states the assumptions when there is one', () => {
    expect(show(company({ implied: implied({ why: 'negative' }) }))).toContain('needs a positive free cash flow');
    expect(show(company({ implied: implied({ why: 'missing' }) }))).toContain('one of them is not available');
    const html = show(company({ implied: implied({ growth: 4, freeCashFlow: 100, marketCap: 2000 }) }));
    expect(html).toContain('10% discount rate');
    expect(html).toMatch(/2[.,]5% growth a year after year 10/);
  });
  it('names what no source gives and never prints null', () => {
    const html = show(company());
    expect(html).toContain('short interest');
    expect(html).toContain('n/a');
    expect(html).not.toMatch(/null|undefined|NaN/);
  });
  it('shows net cash, and a multiple outside its past as such', () => {
    const html = show(company({ stress: { netDebtToEbitda: -0.1, interestCoverage: { value: 5, asOf: '2026-01-31' }, quickRatio: 1 }, bands: { pe: { current: 15, low: 26, high: 83, position: -19, readings: 8, from: '2023-01-31', to: '2026-10-31' }, evEbitda: null } }));
    expect(html).toContain('Net cash');
    expect(html).toContain('Below its range');
    expect(html).toContain('8 quarter and year ends');
  });
  it('says when a return leaves dividends out, and when the prices are too short', () => {
    const span = { from: '2023-12-28', to: '2026-12-28', annualReturn: 10, volatility: 14, maxDrawdown: 20, sharpe: 0.5 };
    const html = show(fund({ adjusted: false, y3: span }));
    expect(html).toContain('without dividends');
    expect(html).toContain('assumed 3% a year');
    expect(html).toContain('Five years are not shown');
    expect(show(fund())).toContain('at least three years of prices');
  });
});

describe('portfolio part', () => {
  it('knows a listing for every holding in the fund table', () => {
    for (const { holdings } of Object.values(FUNDS)) for (const [name] of holdings.rows) expect(LISTINGS[name], name).toBeDefined();
  });
  it('moves the sector share by the example purchase', () => {
    expect(sectorShare([{ ticker: 'AAPL', value: 50 }, { ticker: 'KO', value: 50 }], { AAPL: 'Technology', KO: 'Consumer Defensive' }, 'Technology', 25)).toEqual({ before: 50, after: 60 });
    expect(sectorShare([], {}, 'Technology', 1)).toBeNull();
  });
  const VOO = FUNDS.VOO.holdings.rows;
  it('adds up the smaller weight of each shared company, held directly or through a fund', () => {
    const direct = overlapWith('VOO', [{ ticker: 'AAPL', value: 1 }, { ticker: 'MC.PA', value: 99 }], table);
    expect(direct?.pct).toBeCloseTo(1);
    expect(direct?.shared).toEqual([{ name: 'Apple', fund: VOO[0][1], mine: 1 }]);
    const through = overlapWith('VOO', [{ ticker: 'QQQ', value: 100 }], table);
    expect(through?.pct).toBeGreaterThan(20);
    expect(through?.sameIndex).toEqual([]);
  });
  it('counts a fund on the same index as nearly the whole fund, and leaves the fund itself out', () => {
    const same = overlapWith('VOO', [{ ticker: 'VOO', value: 500 }, { ticker: 'SPY', value: 100 }], table);
    expect(same?.sameIndex).toEqual(['SPY']);
    expect(same?.pct).toBeGreaterThan(95);
    expect(same?.pct).toBeLessThanOrEqual(100);
    expect(overlapWith('VOO', [{ ticker: 'VOO', value: 500 }], table)).toBeNull();
    expect(overlapWith('XYZ', [{ ticker: 'AAPL', value: 5 }], table)).toBeNull();
    expect(overlapWith('CAC.PA', [{ ticker: 'AAPL', value: 5 }], table)).toMatchObject({ pct: 0, shared: [] });
  });
});
