// Proves /api/stock and /api/intraday: the Yahoo parsers on saved answers, the valuation rules, 400s, soft failures, the 502 and the cache.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as intraday } from '../functions/api/intraday';
import { onRequestGet as stock } from '../functions/api/stock';
import { clearMemoryCache } from '../functions/_lib/cache';
import { parseFinnhubValuation } from '../functions/_lib/providers/finnhub';
import { parseYahooDetail, parseYahooFundamentals, parseYahooIntraday, parseYahooYear } from '../functions/_lib/providers/yahoo';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import { avgVolume, dividendYield, valuation } from '../functions/_lib/stockMath';
import type { Env, IntradayResponse, StockDetail } from '../functions/_lib/types';
import detailRaw from './fixtures/yahoo-detail-aapl.json?raw';
import aaplFund from './fixtures/yahoo-fundamentals-aapl.json?raw';
import brkFund from './fixtures/yahoo-fundamentals-brk-b.json?raw';
import tsmFund from './fixtures/yahoo-fundamentals-tsm.json?raw';
import intradayRaw from './fixtures/yahoo-intraday-aapl-1d.json?raw';
import yearRaw from './fixtures/yahoo-year-aapl.json?raw';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const call = (handler: typeof stock, path: string, env: Env = {}) =>
  handler({ request: new Request(`https://hub.test${path}`), env } as unknown as Parameters<typeof stock>[0]) as Promise<Response>;

const upstream = (over: Record<string, () => Response> = {}) =>
  vi.fn(async (url: string) => {
    const hit = Object.entries(over).find(([part]) => url.includes(part));
    if (hit) return hit[1]();
    if (url.includes('fundamentals-timeseries')) return new Response(aaplFund);
    if (url.includes('range=1y')) return new Response(yearRaw);
    if (url.includes('interval=5m') || url.includes('interval=30m')) return new Response(intradayRaw);
    if (url.includes('/AAPL?')) return new Response(detailRaw);
    return new Response('{"chart":{"result":null}}', { status: 404 });
  });
const gone = () => new Response('x', { status: 404 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('stock parsers and figures', () => {
  it('reads the listing from the chart meta', () => {
    expect(parseYahooDetail('AAPL', JSON.parse(detailRaw))).toMatchObject({
      symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', type: 'Stock', currency: 'USD', price: 345.67, day: '2026-12-24',
      volume: 12929927, dayLow: 342.6, dayHigh: 345.83, week52Low: 243.42, week52High: 360.83,
    });
  });

  it('leaves the price day out of the average volume and sums only the last 12 months of dividends', () => {
    const year = parseYahooYear(JSON.parse(yearRaw));
    expect(year.volumes).toHaveLength(8);
    expect(avgVolume(year.volumes, '2026-12-24')).toBe(Math.round((39987700 + 55215800 + 62630900 + 146206200 + 39083800 + 32541400 + 24436300) / 7));
    expect(avgVolume([['2026-12-24', 5]], '2026-12-24')).toBeNull();
    expect(dividendYield(year.dividends, 345.67, NOW)).toBeCloseTo((1.07 / 345.67) * 100);
    expect(dividendYield([{ t: 0, amount: 3 }], 100, NOW)).toBeNull();
    expect(() => parseYahooYear({})).toThrow('no data');
  });

  it('gives market cap and P/E only when currencies match and the share count is plausible', () => {
    const value = (raw: string, currency = 'USD') => valuation(100, currency, 3_000_000, parseYahooFundamentals(JSON.parse(raw)), NOW);
    expect(value(aaplFund).marketCap).toBe(14532259000 * 100);
    expect(value(aaplFund).pe).toBeCloseTo((14532259000 * 100) / 132175000000);
    expect(value(tsmFund)).toEqual({ marketCap: null, pe: null, foreign: true }); // reports in TWD
    expect(value(brkFund)).toEqual({ marketCap: null, pe: null, foreign: false }); // A-share units
    const loss = { shares: { value: 1e9, currency: 'USD', date: '2026-09-30' }, netIncome: { value: -1, currency: 'USD', date: '2026-09-30' } };
    expect(valuation(10, 'USD', null, loss, NOW)).toEqual({ marketCap: 1e10, pe: null, foreign: false });
    expect(valuation(10, 'USD', null, loss, NOW + 800 * 86_400_000).marketCap).toBeNull(); // stale
  });

  it('tolerates null entries and empty fundamentals', () => {
    expect(parseYahooFundamentals({ timeseries: { result: [{ quarterlyOrdinarySharesNumber: [null, {}] }, {}] } })).toEqual({ shares: null, netIncome: null });
    expect(() => parseYahooFundamentals(null)).toThrow('no data');
  });

  it('reads Finnhub market cap in millions', () => {
    expect(parseFinnhubValuation({ metric: { marketCapitalization: 2.5, peTTM: 30 } })).toEqual({ marketCap: 2_500_000, pe: 30 });
    expect(parseFinnhubValuation({})).toEqual({ marketCap: null, pe: null });
  });

  it('turns intraday bars into ISO instants and drops null closes', () => {
    const body = JSON.parse(intradayRaw);
    body.chart.result[0].indicators.quote[0].close[1] = null;
    const out = parseYahooIntraday('AAPL', '1d', body);
    expect(out).toMatchObject({ currency: 'USD', range: '1d', previousClose: 342.43, timeZone: 'America/New_York' });
    expect(out.points).toHaveLength(5);
    expect(out.points[0]).toEqual({ t: new Date(1798133700 * 1000).toISOString(), c: 344.47 });
    expect(() => parseYahooIntraday('AAPL', '1d', { chart: { result: [{ meta: {} }] } })).toThrow('no data');
  });
});

describe('GET /api/stock', () => {
  it('answers 400 for no symbol, a bad one or two', async () => {
    for (const q of ['', '?symbol=', '?symbol=VOD.L', '?symbol=%3Cx%3E', '?symbol=AAPL,MSFT']) expect((await call(stock, `/api/stock${q}`)).status, q).toBe(400);
  });

  it('assembles the detail with three calls and caches it', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const res = await call(stock, '/api/stock?symbol=aapl');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    const body = (await res.json()) as StockDetail;
    expect(body).toMatchObject({ symbol: 'AAPL', type: 'Stock', nextEarnings: null, avgVolume: expect.any(Number), marketCap: 14532259000 * 345.67 });
    expect(body.pe).toBeGreaterThan(30);
    expect(body).not.toHaveProperty('day');
    await call(stock, '/api/stock?symbol=AAPL');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps the price when every optional source fails', async () => {
    vi.stubGlobal('fetch', upstream({ 'fundamentals-timeseries': gone, 'range=1y': gone, 'finnhub.io': gone }));
    const res = await call(stock, '/api/stock?symbol=AAPL', { FINNHUB_API_KEY: 'k' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ price: 345.67, avgVolume: null, marketCap: null, pe: null, dividendYield: null, nextEarnings: null });
  });

  it('uses Finnhub for the next earnings and for figures Yahoo lacks', async () => {
    vi.stubGlobal('fetch', upstream({
      'fundamentals-timeseries': gone,
      '/calendar/earnings': () => new Response(JSON.stringify({ earningsCalendar: [{ symbol: 'AAPL', date: '2027-01-29', hour: 'amc', epsEstimate: 2.5 }] })),
      '/stock/metric': () => new Response(JSON.stringify({ metric: { marketCapitalization: 100, peTTM: 20 } })),
    }));
    const body = await (await call(stock, '/api/stock?symbol=AAPL', { FINNHUB_API_KEY: 'k' })).json();
    expect(body).toMatchObject({ marketCap: 100_000_000, pe: 20, nextEarnings: { date: '2027-01-29', hour: 'amc', epsEstimate: 2.5 } });
  });

  it('is 502 without a price', async () => {
    vi.stubGlobal('fetch', upstream());
    const res = await call(stock, '/api/stock?symbol=ZZZZ');
    expect([res.status, await res.json()]).toEqual([502, { error: 'stock unavailable' }]);
  });
});

describe('GET /api/intraday', () => {
  it('answers 400 on a bad range or symbol, 502 for an unknown one', async () => {
    vi.stubGlobal('fetch', upstream({ '/ZZZZ?': gone }));
    expect((await call(intraday, '/api/intraday?symbol=AAPL&range=5y')).status).toBe(400);
    expect((await call(intraday, '/api/intraday?range=1d')).status).toBe(400);
    expect((await call(intraday, '/api/intraday?symbol=ZZZZ')).status).toBe(502);
  });

  it('asks 5m bars for a day and 30m bars for a week, with their own cache times', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const d = await call(intraday, '/api/intraday?symbol=AAPL');
    const w = await call(intraday, '/api/intraday?symbol=AAPL&range=1w');
    expect([d.headers.get('Cache-Control'), w.headers.get('Cache-Control')]).toEqual(['public, max-age=60', 'public, max-age=600']);
    expect(((await w.json()) as IntradayResponse).range).toBe('1w');
    expect(fetchMock.mock.calls.map((c) => c[0].split('?')[1])).toEqual(['interval=5m&range=1d', 'interval=30m&range=5d']);
  });
});
