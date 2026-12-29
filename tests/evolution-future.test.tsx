// The "Future growth" switch of the Portfolio evolution card: off leaves actual history only, with no plan lines, dates or controls; on brings them
// back; the choice is remembered only with preference consent. Run: npx vitest run tests/evolution-future.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveConsent } from '../src/features/cookies/consentStore';
import type { Evolution } from '../src/features/dashboard/data/usePortfolioHistory';
import { EvolutionCard } from '../src/features/dashboard/EvolutionCard';
import { fullDate } from '../src/features/dashboard/evolutionMath';
import { parsePrefs, readPrefs, savePref } from '../src/lib/prefs';

// a server render has no snapshot for the live consent store: read it once instead
vi.mock('../src/features/cookies/consentStore', async (original) => {
  const real = await original<typeof import('../src/features/cookies/consentStore')>();
  return { ...real, useConsent: () => ({ consent: real.getConsent() }) };
});
vi.mock('../src/features/dashboard/data/CurrencyContext', () => ({
  useCurrency: () => ({ currency: 'EUR', format: (n: number) => `EUR ${n.toFixed(2)}`, hidden: false, convert: (n: number) => n }),
}));
vi.mock('../src/features/portfolio/PortfolioContext', () => ({ usePortfolio: () => ({ monthLog: { rows: [] }, buyNext: { items: [] } }) }));
vi.mock('../src/features/dashboard/data/useExpectedGrowth', () => ({ useExpectedGrowth: () => ({ estimates: {}, loading: false }) }));

const points = [
  { t: '2026-10-01', value: 1000, invested: 900, fees: 0 },
  { t: '2026-11-02', value: 1100, invested: 900, fees: 0 },
  { t: '2026-12-01', value: 1200, invested: 900, fees: 0 },
];
const evo: Evolution = { range: '1y', setRange: () => {}, series: { points, staleSymbols: [], approximations: [], fromPurchase: true }, shownRange: '1y', status: 'ready', refresh: () => {} } as unknown as Evolution;
const render = () => renderToStaticMarkup(
  <MemoryRouter>
    <EvolutionCard evo={evo} rows={[]} positionCount={1} positionsStatus="ready" plan={{ monthly: 100, gap: 0 }} day={31} onDay={() => {}} />
  </MemoryRouter>,
);
const PLAN = ['Plan: money in', 'Projected value at 7% a year', 'Add as', 'Add on', 'Expected growth', 'Hide my plan', 'then your plan from the last close'];
const lastClose = fullDate('2026-12-01');
// the dates of the chart's data table, one row for each point on the X axis
const dates = (html: string) => [...html.matchAll(/<tr><th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);

describe('future growth switch', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) });
    saveConsent(true);
  });
  afterEach(() => {
    saveConsent(false);
    vi.unstubAllGlobals();
  });

  it('is on by default, with the plan on the chart', () => {
    const html = render();
    expect(html).toMatch(/aria-pressed="true"[^>]*><svg[^]*?<\/svg><span>Future growth<\/span>/);
    for (const text of PLAN) expect(html).toContain(text);
    expect(dates(html).length).toBeGreaterThan(points.length);
  });

  it('off shows actual history only, and on brings everything back', () => {
    savePref('showFutureGrowth', false);
    const off = render();
    expect(off).toMatch(/aria-pressed="false"[^>]*><svg[^]*?<\/svg><span>Future growth<\/span>/);
    for (const text of PLAN) expect(off).not.toContain(text);
    expect(off).toContain('Portfolio value');
    expect(off).toContain('Total invested');
    expect(dates(off)).toHaveLength(points.length);
    expect(dates(off).at(-1)).toBe(lastClose);
    savePref('showFutureGrowth', true);
    for (const text of PLAN) expect(render()).toContain(text);
  });

  it('is remembered only with consent, and only as a boolean', () => {
    savePref('showFutureGrowth', false);
    expect(readPrefs().showFutureGrowth).toBe(false);
    expect(parsePrefs('{"showFutureGrowth":"no"}')).toEqual({});
    saveConsent(false);
    savePref('showFutureGrowth', false);
    expect(readPrefs()).toEqual({});
  });
});
