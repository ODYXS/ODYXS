// v10 phone fixes: a watchlist curve takes the colour of the day change beside it, whatever the month did; on phones the look-through folds its
// method into one disclosure and keeps what is missing in sight. Run: npx vitest run tests/v10-phone-a.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LookThrough from '../src/features/dashboard/LookThrough';
import { WatchlistSection } from '../src/features/dashboard/WatchlistSection';
import type { Quote } from '../src/lib/apiTypes';
import type { WatchlistItem } from '../src/lib/portfolio';

const state = vi.hoisted(() => ({ phone: true, closes: [] as number[] }));
vi.mock('../src/components/usePhone', () => ({ usePhone: () => state.phone }));
vi.mock('../src/features/stock/useStockSheet', () => ({ useStockSheet: () => ({ open: () => {} }) }));
vi.mock('../src/features/dashboard/data/CurrencyContext', () => ({ useCurrency: () => ({ currency: 'USD', convert: (n: number) => n, format: (n: number) => `${n}` }) }));
vi.mock('../src/features/dashboard/data/useMarketCheck', () => ({ useMarketCheck: () => ({ lookup: async () => ({ kind: 'failed' }), preview: null, onBlur: () => {} }) }));
vi.mock('../src/features/dashboard/data/useNames', () => ({ useNames: () => ({}), seedName: () => {}, useCompanyInfo: () => ({ names: {}, sectors: {}, countries: {}, pending: new Set() }) }));
vi.mock('../src/features/dashboard/data/usePortfolioHistory', () => ({
  useSymbolHistory: (tickers: string[]) => ({ histories: Object.fromEntries(tickers.map((t) => [t, { points: state.closes.map((c) => ({ c })) }])) }),
}));
vi.mock('../src/features/dashboard/TickerCombobox', () => ({ TickerCombobox: () => null }));

const item = (ticker: string) => ({ id: ticker, ticker, region: 'US', target_price: null }) as unknown as WatchlistItem;
const quote = (symbol: string, changePct: number | null) => ({ symbol, price: 10, change: 0, changePct, currency: 'USD', asOf: '2026-12-28T20:00:00Z', source: 't' }) as Quote;

const curves = (changes: Record<string, number | null | undefined>) => {
  const tickers = Object.keys(changes);
  const quotes = Object.fromEntries(tickers.filter((t) => changes[t] !== undefined).map((t) => [t, quote(t, changes[t]!)]));
  const html = renderToStaticMarkup(<WatchlistSection items={tickers.map(item)} quotes={quotes} status="ready" error={null} onAdd={async () => ({ ok: true }) as never} />);
  return Object.fromEntries([...html.matchAll(/aria-label="(\S+) over the last month" data-tone="(\w+)" style="--c:([^";]+)/g)].map((m) => [m[1], `${m[2]} ${m[3]}`]));
};

describe('watchlist curve colour', () => {
  beforeEach(() => vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) }));
  afterEach(() => vi.unstubAllGlobals());

  const RED = 'danger var(--loss)';
  const GREEN = 'success var(--gain)';
  const MUTED = 'neutral var(--muted)';

  it.each([['rising', [1, 2, 3]], ['falling', [3, 2, 1]]])('follows the day change over a %s month', (_, closes) => {
    state.closes = closes;
    expect(curves({ SPCX: -0.44, PLTR: -0.64, LMT: -0.19, NVDA: 0.01, ZERO: 0, TINY: -0.004, NULL: null, NONE: undefined })).toEqual({
      SPCX: RED, PLTR: RED, LMT: RED, NVDA: GREEN, ZERO: MUTED, TINY: MUTED, NULL: MUTED, NONE: MUTED,
    });
  });

  it('changes with the quote', () => {
    state.closes = [1, 2];
    expect(curves({ SPCX: -0.44 }).SPCX).toBe(RED);
    expect(curves({ SPCX: 0.44 }).SPCX).toBe(GREEN);
  });
});

describe('look-through notes', () => {
  const render = () => renderToStaticMarkup(<LookThrough holdings={[{ ticker: 'XYZ', region: 'US', value: 10, cost: 10, gain: 0 }]} kinds={{ XYZ: 'ETF' }} currencyNote="Converted." />);

  it('on phones folds the method, closed, and keeps the warnings outside', () => {
    state.phone = true;
    const [shown, folded] = render().split('<details class="lt-notes">');
    for (const text of ['Percent of your priced holdings.', 'Not looked through, no fund data: XYZ', 'No fund data: showing your own companies.']) expect(shown).toContain(text);
    expect(folded).toContain('How this is calculated');
    expect(folded).toContain('ten largest holdings');
    expect(folded).toContain('Converted.');
  });

  it('on desktop keeps the text in the open', () => {
    state.phone = false;
    const html = render();
    expect(html).not.toContain('<details');
    expect(html).toContain('ten largest holdings');
  });
});
