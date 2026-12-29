// The phone layouts of the second and third tabs of the stock sheet: losses drawn as losses, missing figures grouped, unchanged ones folded.
// Run: npx vitest run tests/stock-phone-view.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeepDiveView } from '../src/features/stock/DeepDive';
import { FinancialsView } from '../src/features/stock/Financials';
import { FitFigures } from '../src/features/stock/PortfolioFit';
import type { CompanyDeepDive, CompanyFinancials } from '../src/lib/apiTypes';

const na = { value: null };
const company: CompanyFinancials = {
  kind: 'company', symbol: 'X', asOf: '2026-12-24T18:00:00Z', currency: 'USD', yearEnd: null, quarters: [], years: [], dividendYield: null, payoutRatio: null, analysts: null, surprises: [],
  multiples: { pe: na, forwardPe: na, peg: na, ps: { value: 65.5 }, pb: { value: 11.9 }, evEbitda: na },
  returns: { gross: 56.7, operating: -2, net: -10.7, roe: 117.9, roa: null },
  balance: { asOf: null, cash: 90e9, debt: 39e9, freeCashFlow: -40e9, debtToEquity: 0.22, currentRatio: 3.08 },
};
const none = { y3: null, y5: null };
const deep: CompanyDeepDive = {
  kind: 'company', symbol: 'X', asOf: '2026-12-24T18:00:00Z', listing: 'USD', currency: 'USD', yearEnd: null, sheetEnd: null,
  efficiency: { roic: -0.3, fcfYield: -1.9, fcfConversion: null, capex: 174.5, sbc: 14.8, shareChange: null },
  growth: { from: null, to: null, revenue: none, eps: none, fcf: none },
  margins: [{ end: '2023-12-31', gross: 41.2, operating: 4.9, fcf: 1 }, { end: '2025-12-31', gross: 49.4, operating: -11.1, fcf: -75.6 }],
  stress: { netDebtToEbitda: -4.9, interestCoverage: { value: -0.3 }, quickRatio: 2.93 }, bands: { pe: null, evEbitda: null },
  implied: { growth: null, freeCashFlow: -1, marketCap: 1, years: 10, discountPct: 10, terminalPct: 2.5, why: 'negative' },
};
const count = (html: string, part: string) => html.split(part).length - 1;

describe('phone financials', () => {
  const html = renderToStaticMarkup(<FinancialsView data={company} phone />);
  it('groups the missing multiples and keeps the others', () => {
    expect(html).toMatch(/Not available: (<!-- -->)?P\/E \(12 mo\), Forward P\/E, EV \/ EBITDA, PEG/);
    expect(html).toContain('Price / book');
  });
  it('draws a loss with a fill and a zero line, and nothing for a missing figure', () => {
    expect(html).toContain('<i class="loss"');
    expect(html).toContain('<b style="left:min(');
    expect(html).toContain('Return on assets');
    expect(html).toContain('n/a');
  });
  it('leads with net cash and hides the dividends nobody gives', () => {
    expect(html).toContain('Net cash');
    expect(html).not.toContain('Dividends');
  });
});

describe('phone deep dive', () => {
  const html = renderToStaticMarkup(<DeepDiveView data={deep} phone />);
  it('says once that there is no history, and keeps the reason for the missing growth', () => {
    expect(count(html, 'Not enough history')).toBe(1);
    expect(html).not.toContain('Too few past readings');
    expect(html).toContain('negative free cash flow');
    expect(html).toContain('needs a positive free cash flow');
  });
  it('gives each margin its direction and groups what is missing', () => {
    expect(html).toContain('pts since');
    expect(html).toMatch(/Not available: (<!-- -->)?FCF conversion, Share count/);
    expect(html).not.toMatch(/null|undefined|NaN/);
  });
});

describe('phone portfolio fit', () => {
  it('folds away the figures that read the same and keeps the two that matter', () => {
    const html = renderToStaticMarkup(<FitFigures symbol="SPCX" score={['87', '87']} weight={{ name: 'SPCX', before: 87, after: 88.2 }}
      lines={[{ name: 'Largest holding, SPCX', before: 87, after: 88.2 }, { name: 'Traded in USD', before: 100, after: 100 }, { name: 'Traded in EUR', before: 0, after: 0.01 }]} />);
    expect(html).toContain('2 unchanged figures');
    expect(html.indexOf('SPCX weight')).toBeLessThan(html.indexOf('<details'));
    expect(html.indexOf('Largest holding')).toBeLessThan(html.indexOf('<details'));
    expect(html.indexOf('Traded in USD')).toBeGreaterThan(html.indexOf('<details'));
  });
});
