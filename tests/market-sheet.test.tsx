// The market sheet as shown, and the pure rules behind it: the regime label, basis points and the effect of the euro on the holdings.
// Run: npx vitest run tests/market-sheet.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { FUNDS } from '../functions/_lib/funds';
import { bpsOf, bpsText, euroUp1, regimeOf } from '../src/features/newsletter/marketMath';
import { MarketDetailView } from '../src/features/newsletter/MarketPanel';
import { overlapWith } from '../src/features/stock/fitMath';
import type { MarketDetail } from '../src/lib/apiTypes';

describe('rules', () => {
  it('labels the VIX by its level and the rest by its year', () => {
    expect([19.99, 20, 30].map((v) => regimeOf('^VIX', v, 99)!.label)).toEqual(['Calm', 'Elevated', 'High']);
    expect([19.9, 20, 80, 80.1].map((p) => regimeOf('GC=F', 1, p)!.label)).toEqual(['Low for its year', 'Middle of its year', 'Middle of its year', 'High for its year']);
    expect(regimeOf('GC=F', 1, null)).toBeNull();
  });

  it('turns a change in percent of the yield into basis points', () => {
    expect(bpsOf(5, 25)).toBe(100); // from 4.00% to 5.00%
    expect(bpsText(bpsOf(5, 0))).toMatch(/^0[.,]0 bps$/);
  });

  it('works out what a stronger euro does, by the display currency', () => {
    const held = [{ value: 1010, currency: 'USD' }, { value: 1010, currency: 'EUR' }];
    const euro = euroUp1(held, 'EUR')!;
    expect([euro.traded, euro.share]).toEqual(['USD', 50]);
    expect(euro.move).toBeCloseTo(-10);
    expect(euroUp1(held, 'USD')).toMatchObject({ traded: 'EUR', move: 10.1 });
    expect(euroUp1(held, 'GBP')).toBeNull();
    expect(euroUp1([], 'EUR')).toBeNull();
  });

  it('counts a held fund that tracks the index in full', () => {
    const table = { ...Object.fromEntries(Object.entries(FUNDS).map(([s, f]) => [s, f.holdings])), '^GSPC': FUNDS.SPY!.holdings };
    const found = overlapWith('^GSPC', [{ ticker: 'SPY', value: 100 }], table, 'S&P 500')!;
    expect(found.pct).toBeCloseTo(100);
    expect(found.sameIndex).toEqual(['SPY']);
  });
});

describe('view', () => {
  const base: MarketDetail = {
    kind: 'index', symbol: '^FTSE', name: 'FTSE 100', value: 10938, change: 30, day: 0.28, ytd: 10, y1: null, previous: 10908, opened: null, dayLow: null, dayHigh: null,
    low52: null, high52: null, percentile: null, volatility: null, dividend: null, fund: null, inIndex: null, weights: {}, asOf: '2026-12-24T16:28:00Z', open: false,
  };
  const show = (over: Partial<MarketDetail>) => renderToStaticMarkup(<MemoryRouter><MarketDetailView detail={{ ...base, ...over }} /></MemoryRouter>);

  it('says once what no source gives and never prints null', () => {
    const html = show({});
    expect(html).toContain('its P/E, dividend yield, largest companies, sectors, country weights.');
    expect(html.match(/Not available/g)).toHaveLength(1);
    expect(html).not.toMatch(/null|undefined|NaN/);
  });

  it('shows a sector fund with its P/E and a button for each company', () => {
    const { name, holdings, sectors, pe } = FUNDS.XLK!;
    const html = show({ kind: 'sector', symbol: 'XLK', name: 'Technology', fund: { symbol: 'XLK', name, holdings, sectors, pe }, inIndex: { pct: 35.2, asOf: '2026-12-24' } });
    expect(html).toContain('Price/earnings of XLK');
    expect(html).not.toContain('Not available');
    expect(html.match(/<button[^>]*tick-link/g)).toHaveLength(11); // ten companies and the fund
  });

  it('names and dates the fund that stands in, with a button for each company', () => {
    const { name, holdings, sectors } = FUNDS.SPY!;
    const html = show({ symbol: '^GSPC', name: 'S&P 500', fund: { symbol: 'SPY', name, holdings, sectors } });
    expect(html).toContain('stands in for it');
    expect(html.match(/<button[^>]*tick-link/g)).toHaveLength(10);
  });

  it('gives the yield its changes and its volatility in basis points', () => {
    const html = show({ kind: 'gauge', symbol: '^TNX', name: 'US 10Y yield', value: 5, ytd: 25, volatility: 72.8, percentile: 88 });
    expect(html).toMatch(/\+100[.,]0 bps/);
    expect(html).toContain('73 bps');
    expect(html).toContain('High for its year');
  });
});
