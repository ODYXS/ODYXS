/// <reference types="@cloudflare/workers-types" />
// GET /api/portfolio/expected-growth: the model (past return, company blend, benchmark stand-in), bad input, partial failure, cache and call budget.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../functions/api/portfolio/expected-growth';
import { clearMemoryCache } from '../functions/_lib/cache';
import { benchmarkEstimate, benchmarkFor, companyEstimate, dailySigma, fundEstimate, historySignal, pastOf, RATE_MAX, RATE_MIN } from '../functions/_lib/expectedGrowth';
import type { Past } from '../functions/_lib/expectedGrowth';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { ExpectedGrowthResponse } from '../src/lib/apiTypes';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const DAY = 86_400_000;
// closes growing by `rate` % a year, `every` days apart, up to NOW; wobble: alternate moves, so there is a volatility
const closes = (count: number, every: number, rate: number, wobble = 0) => Array.from({ length: count }, (_, i) => {
  const at = NOW - (count - 1 - i) * every * DAY;
  return { at, c: 100 * (1 + rate / 100) ** ((i * every) / 365.25) * (i % 2 ? 1 + wobble : 1) };
});
const history = (count: number, every: number, rate: number, wobble = 0) => ({ adjusted: true, points: closes(count, every, rate, wobble).map(({ at, c }) => ({ t: new Date(at).toISOString().slice(0, 10), c })) });
const past = (over: Partial<Past> = {}): Past => ({ years: 10, cagr: 13, lastYear: 4, sigma: 20, ...over });

describe('the growth model', () => {
  it('measures the past: yearly return, the last year, volatility', () => {
    const p = pastOf(history(521, 7, 12));
    expect(p.years).toBeCloseTo(9.97, 1);
    expect(p.cagr).toBeCloseTo(12, 6);
    expect(p.lastYear).toBeCloseTo(12, 6);
    expect(pastOf(history(30, 7, 12))).toMatchObject({ cagr: null, lastYear: null });
  });
  it('pulls a past return towards 7%, the more so the shorter it is, and keeps it between the limits', () => {
    expect(historySignal(10, 13)).toBe(10);
    expect(historySignal(2, 13)).toBe(8);
    expect([historySignal(10, 90), historySignal(10, -40)]).toEqual([RATE_MAX, RATE_MIN]);
  });
  it('takes the last 12 months for a fund that hardly moves', () => {
    expect(fundEstimate(past())).toMatchObject({ rate: 10, sigma: 20, basis: 'history' });
    expect(fundEstimate(past({ sigma: 0.3 }))).toMatchObject({ rate: 4, basis: 'cash' });
    expect(fundEstimate(past({ cagr: null, lastYear: null }))).toBeNull();
  });
  it('blends a company 40 / 40 / 20, over what is known', () => {
    expect(companyEstimate(past(), { revenue: 18, implied: 3, dividendYield: 2 })).toMatchObject({ rate: 13, basis: 'blend' }); // 10, 20 and 5
    expect(companyEstimate(past(), { revenue: null, implied: 3, dividendYield: 2 })!.rate).toBeCloseTo((10 * 40 + 5 * 20) / 60, 1);
    expect(companyEstimate(past(), { revenue: 200, implied: null, dividendYield: null })!.rate).toBe(17.5); // sales growth counts at 25 at most
    expect(companyEstimate(past(), null)).toMatchObject({ rate: 10, basis: 'history' });
    expect(companyEstimate(past({ cagr: null }), null)).toBeNull();
  });
  it('picks the benchmark of a new listing: industry, sector, else the market', () => {
    expect([{ sector: 'Industrials', industry: 'Aerospace & Defense' }, { sector: 'Industrials' }, { sector: 'Nothing' }, null].map(benchmarkFor)).toEqual(['ITA', 'XLI', 'SPY', 'SPY']);
    expect(benchmarkEstimate('XLI', fundEstimate(past())!, null)).toMatchObject({ rate: 10, sigma: 20, basis: 'benchmark', label: 'Sector benchmark XLI (limited history)' });
    expect(benchmarkEstimate('SPY', fundEstimate(past())!, 61)).toMatchObject({ sigma: 61, label: 'Market benchmark SPY (limited history)' });
  });
  it('needs 60 daily closes for a volatility of its own', () => {
    expect(dailySigma(history(59, 1, 10, 0.02))).toBeNull();
    expect(dailySigma(history(60, 1, 10, 0.02))).toBeGreaterThan(20);
  });
});

describe('GET /api/portfolio/expected-growth', () => {
  const chart = (symbol: string, type: string, rows: { at: number; c: number }[]) => new Response(JSON.stringify({ chart: { result: [{
    meta: { symbol, currency: 'USD', instrumentType: type, regularMarketPrice: 100, chartPreviousClose: 99, regularMarketTime: NOW / 1000, regularMarketVolume: 10, exchangeTimezoneName: 'America/New_York' },
    timestamp: rows.map((r) => r.at / 1000), indicators: { quote: [{ close: rows.map((r) => r.c), volume: rows.map(() => 10) }], adjclose: [{ adjclose: rows.map((r) => r.c) }] },
  }] } }));
  const point = (date: string, value: number) => ({ asOfDate: date, currencyCode: 'USD', reportedValue: { raw: value } });
  const accounts = () => new Response(JSON.stringify({ timeseries: { result: [{ annualOperatingRevenue: [point('2022-12-31', 1000), point('2025-12-31', 1331)] }] } })); // 10% a year
  const upstream = (over: Record<string, () => Response> = {}) => vi.fn(async (url: string) => {
    const hit = Object.entries(over).find(([part]) => url.includes(part));
    if (hit) return hit[1]();
    if (url.includes('fundamentals-timeseries')) return accounts();
    const symbol = /finance\/chart\/([^?]+)/.exec(url)?.[1];
    if (symbol?.startsWith('NEW')) return chart(symbol, 'EQUITY', url.includes('interval=1d') ? closes(130, 1, 5, 0.02) : closes(20, 7, 5));
    if (symbol) return chart(symbol, ['CO', 'CO2'].includes(symbol) ? 'EQUITY' : 'ETF', closes(521, 7, 13, 0.02));
    if (url.includes('/v1/finance/search')) return new Response(JSON.stringify({ quotes: [{ symbol: new URL(url).searchParams.get('q'), quoteType: 'EQUITY', longname: 'New', exchange: 'NMS', sector: 'Energy' }] }));
    return new Response('{}');
  });
  const call = async (tickers: string) => {
    const res = (await onRequestGet({ request: new Request(`https://hub.test/api/portfolio/expected-growth?tickers=${tickers}`), env: {} } as unknown as Parameters<typeof onRequestGet>[0])) as Response;
    return { status: res.status, cache: res.headers.get('Cache-Control'), body: (await res.json()) as ExpectedGrowthResponse };
  };
  const gone = () => new Response('secret upstream body', { status: 404 });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    clearMemoryCache();
    clearRateLimit();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('refuses bad input before any call', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    for (const bad of ['', '%24%24', 'A,B.XX', 'A,B,C,D,E,F,G,H,I']) expect((await call(bad)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers a fund, a company and a new listing, and keeps them a day', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const { status, cache, body } = await call('VOO,CO,NEW');
    expect([status, cache, body.errors]).toEqual([200, 'public, max-age=86400', []]);
    const [fund, company, fresh] = body.estimates;
    expect(fund).toMatchObject({ symbol: 'VOO', price: 100, currency: 'USD', rate: 10, basis: 'history' });
    expect(company).toMatchObject({ rate: 10, basis: 'blend', label: 'Past return, 10 years; sales growth' });
    expect(fresh).toMatchObject({ rate: 10, basis: 'benchmark', label: 'Sector benchmark XLE (limited history)' });
    expect(fresh.sigma).toBeGreaterThan(25); // its own daily moves, not the benchmark's
    const before = fetchMock.mock.calls.length;
    await call('NEW,CO');
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('answers around what fails: a missing optional source is asked for again, a missing price is an error', async () => {
    vi.stubGlobal('fetch', upstream({ 'fundamentals-timeseries': gone, 'chart/BAD?': gone }));
    const cut = await call('CO,BAD');
    expect([cut.status, cut.cache]).toEqual([200, 'public, max-age=300']);
    expect(cut.body.estimates).toMatchObject([{ symbol: 'CO', basis: 'history' }]);
    expect(cut.body.errors).toEqual([{ symbol: 'BAD', reason: 'yahoo: HTTP 404' }]);
    vi.stubGlobal('fetch', upstream());
    expect((await call('CO')).body.estimates[0].basis).toBe('blend');
    vi.stubGlobal('fetch', upstream({ '/v1/finance/search': gone }));
    expect((await call('NEW')).body.estimates[0].label).toBe('Market benchmark SPY (limited history)');
    vi.stubGlobal('fetch', upstream({ '/chart/': gone }));
    expect((await call('BAD')).status).toBe(502);
  });

  it('stays under 50 calls when every one of them needs its retry', async () => {
    const seen = new Set<string>();
    const answer = upstream();
    const flaky = vi.fn(async (url: string) => (seen.has(url) ? answer(url) : (seen.add(url), new Response('', { status: 503 }))));
    vi.stubGlobal('fetch', flaky);
    const { body } = await call('NEW1,NEW2,NEW3,NEW4,NEW5,NEW6,NEW7,NEW8');
    expect(body.estimates).toHaveLength(8);
    expect(flaky.mock.calls.length).toBeLessThan(50);
  });
});
