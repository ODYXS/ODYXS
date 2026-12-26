// The asset type and real currency from Yahoo's chart metadata, and the capped, cached type lookup for quotes of other providers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearMemoryCache } from '../functions/_lib/cache';
import { parseYahooChart } from '../functions/_lib/providers/yahoo';
import { NEW_PER_REQUEST, withTypes } from '../functions/_lib/quoteTypes';
import type { Quote } from '../functions/_lib/types';
import yahooRaw from './fixtures/yahoo-chart-mc-pa.json?raw';

const chart = (meta: object) => ({ chart: { result: [{ meta: { regularMarketPrice: 10, chartPreviousClose: 9, regularMarketTime: 1795451939, ...meta } }] } });
const quote = (symbol: string): Quote => ({ symbol, price: 1, change: 0, changePct: 0, currency: 'USD', asOf: '2026-01-01T00:00:00.000Z', source: 'finnhub' });

beforeEach(() => clearMemoryCache());
afterEach(() => vi.unstubAllGlobals());

describe('parseYahooChart metadata', () => {
  it('reads ETF / EQUITY as ETF / Stock and leaves anything else out', () => {
    expect(parseYahooChart('MC.PA', JSON.parse(yahooRaw)).type).toBe('Stock');
    expect(parseYahooChart('VOO', chart({ instrumentType: 'ETF' })).type).toBe('ETF');
    expect(parseYahooChart('VOO', chart({ instrumentType: 'MUTUALFUND' }))).not.toHaveProperty('type');
  });
  it('reports the currency the listing really trades in, the region one when absent', () => {
    expect(parseYahooChart('CSPX.AS', chart({ currency: 'USD' })).currency).toBe('USD');
    expect(parseYahooChart('CSPX.AS', chart({})).currency).toBe('EUR');
  });
});

describe('withTypes', () => {
  it('asks Yahoo once per symbol, at most the cap per request, and keeps the answer', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls += 1;
      return new Response(JSON.stringify(chart({ instrumentType: 'ETF' })));
    });
    const quotes = Array.from({ length: NEW_PER_REQUEST + 2 }, (_, i) => quote(`S${i}`));
    const first = await withTypes({}, quotes);
    expect(calls).toBe(NEW_PER_REQUEST);
    expect(first.filter((q) => q.type === 'ETF')).toHaveLength(NEW_PER_REQUEST);
    const second = await withTypes({}, quotes);
    expect(calls).toBe(NEW_PER_REQUEST + 2);
    expect(second.every((q) => q.type === 'ETF')).toBe(true);
  });
  it('keeps the quote when the lookup fails', async () => {
    vi.stubGlobal('fetch', async () => new Response('no', { status: 404 }));
    expect(await withTypes({}, [quote('ZZZZ')])).toEqual([quote('ZZZZ')]);
  });
});
