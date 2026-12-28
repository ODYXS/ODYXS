// The look-through maths behind the Composition card, and the way from a fund's holdings to a company. Run: npx vitest run tests/look-through.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FUNDS } from '../functions/_lib/funds';
import { lookInside, REST, SECTOR_NAMES } from '../src/features/dashboard/lookThroughMath';
import type { LookInput } from '../src/features/dashboard/lookThroughMath';
import { FinancialsView } from '../src/features/stock/Financials';

const held = (ticker: string, value: number, region: 'US' | 'EU' = 'US') => ({ ticker, region, value, cost: value, gain: 0 });
const run = (over: Partial<LookInput>) => lookInside({ holdings: [], kinds: {}, funds: FUNDS, names: {}, sectors: {}, countries: {}, ...over });
const of = (rows: { name: string; pct: number }[], name: string) => rows.find((r) => r.name === name)?.pct ?? 0;
const weight = (fund: string, name: string) => FUNDS[fund].holdings.rows.find(([n]) => n === name)![1];

describe('look-through', () => {
  it('adds a company held directly to the same company inside funds, both share classes as one', () => {
    const data = run({ holdings: [held('VOO', 50), held('NVDA', 30), held('GOOG', 20)], kinds: { NVDA: 'Stock', GOOG: 'Stock' } });
    expect(data.companies[0]).toMatchObject({ name: 'NVIDIA', direct: 30, inFunds: weight('VOO', 'NVIDIA') / 2 });
    const alphabet = data.companies.filter((c) => c.name.startsWith('Alphabet'));
    expect(alphabet).toHaveLength(1);
    expect(alphabet[0].pct).toBeCloseTo(20 + (weight('VOO', 'Alphabet A') + weight('VOO', 'Alphabet C')) / 2);
    expect(of(data.regions, 'US')).toBeCloseTo(100);
  });

  it('never scales the top ten up: the rest and a fund without data stay not itemised', () => {
    const data = run({ holdings: [held('CAC.PA', 60, 'EU'), held('XYZ', 40)], kinds: { XYZ: 'ETF' } });
    const top = FUNDS['CAC.PA'].holdings.rows.reduce((s, [, p]) => s + p, 0);
    expect(data.named).toBeCloseTo(top * 0.6);
    expect(data.companies.reduce((s, c) => s + c.pct, 0) + data.companiesRest.pct).toBeCloseTo(100);
    expect(data.unknown).toEqual(['XYZ']);
    expect(data.unknownPct).toBeCloseTo(40);
    expect(of(data.regions, 'Europe')).toBeCloseTo(60);
    expect(of(data.regions, REST)).toBeCloseTo(40);
    expect(of(data.sectors, 'Industrials')).toBeCloseTo(29.72 * 0.6);
  });

  it('places direct stocks by head office and sector, and leaves unknown ones out', () => {
    const data = run({
      holdings: [held('TSM', 25), held('SONY', 25), held('SHOP', 25), held('ZZZ', 25)], kinds: { TSM: 'Stock', SONY: 'Stock', SHOP: 'Stock', ZZZ: 'Stock' },
      countries: { SONY: 'JP', SHOP: 'CA' }, sectors: { TSM: 'Technology', SHOP: 'Technology' },
    });
    expect(of(data.regions, 'Asia')).toBe(50);
    expect(of(data.regions, REST)).toBe(50);
    expect(of(data.sectors, 'Information Technology')).toBe(50);
  });

  it('uses the index US share for a world fund and reports what VT cannot say', () => {
    const data = run({ holdings: [held('VT', 100)] });
    expect(of(data.regions, 'US')).toBeCloseTo(62.9);
    expect(of(data.regions, 'Asia')).toBeCloseTo(weight('VT', 'Taiwan Semiconductor'));
    expect(data.sectors).toEqual([{ name: REST, pct: 100 }]);
    expect(run({}).companies).toEqual([]);
  });

  it('understands every sector label of the fund table but the leftovers', () => {
    for (const { sectors } of Object.values(FUNDS)) for (const [label] of sectors?.rows ?? []) {
      if (!/^(other|cash)/i.test(label)) expect(SECTOR_NAMES[label.toLowerCase()], label).toBeDefined();
    }
  });

  it('makes every one of a fund’s holdings a button', () => {
    for (const [symbol, facts] of Object.entries(FUNDS)) {
      const html = renderToStaticMarkup(<FinancialsView data={{ kind: 'fund', symbol, asOf: '', dividendYield: null, facts }} />);
      expect(html.match(/<button type="button" title="Open /g), symbol).toHaveLength(facts.holdings.rows.length);
    }
  });
});
