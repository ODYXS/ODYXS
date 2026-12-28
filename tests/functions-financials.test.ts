// Proves the Financials tab's figures: no ratio across two currencies or two periods, losses and banks give null, holes in the quarters are not
// drawn as quarters, Finnhub only fills gaps; and /api/stock/:symbol/financials: fund or company, soft failures, cache time, bounded calls.
// Run: npx vitest run tests/functions-financials.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../functions/api/stock/[symbol]/financials';
import { clearMemoryCache } from '../functions/_lib/cache';
import { buildFinancials } from '../functions/_lib/financials';
import { FUNDS } from '../functions/_lib/funds';
import { parseFinnhubAnalysts, parseFinnhubMetrics, parseFinnhubSurprises } from '../functions/_lib/providers/finnhub';
import { parseYahooSeries } from '../functions/_lib/providers/yahoo';
import type { YahooSeries } from '../functions/_lib/providers/yahoo';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { CompanyFinancials, FinancialsResponse } from '../src/lib/apiTypes';
import detailRaw from './fixtures/yahoo-detail-aapl.json?raw';
import yearRaw from './fixtures/yahoo-year-aapl.json?raw';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const ENDS = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
const at = (value: number, date = '2026-09-30', currency: string | null = 'USD') => [{ date, currency, value }];
const quarterly = (values: number[], ends = ENDS) => values.map((value, i) => ({ date: ends[i], currency: 'USD', value }));

const company = (over: YahooSeries = {}): YahooSeries => ({
  trailingOperatingRevenue: at(1000), trailingNetIncomeCommonStockholders: at(200), trailingGrossProfit: at(600), trailingNormalizedEBITDA: at(400),
  trailingFreeCashFlow: at(150), trailingCashDividendsPaid: at(-50),
  quarterlyOperatingRevenue: quarterly([200, 220, 240, 260, 280]), quarterlyNetIncomeCommonStockholders: quarterly([20, 40, 50, 50, 60]),
  quarterlyOrdinarySharesNumber: quarterly([100, 100, 100, 100, 100]),
  quarterlyCashCashEquivalentsAndShortTermInvestments: at(300), quarterlyTotalDebt: at(100), quarterlyCommonStockEquity: at(500), quarterlyTotalAssets: at(2000),
  quarterlyCurrentAssets: at(800), quarterlyCurrentLiabilities: at(400), quarterlyPeRatio: at(33, '2026-09-30', null), ...over,
});
const build = (series: YahooSeries, over = {}) => buildFinancials({ price: 40, currency: 'USD', sharesPerDay: 10, series, metrics: null, now: NOW, ...over });

describe('buildFinancials', () => {
  it('works out the ratios of a plain company', () => {
    const f = build(company());
    expect(Object.fromEntries(Object.entries(f.multiples).map(([k, v]) => [k, v.value]))).toEqual({ pe: 20, forwardPe: null, peg: null, ps: 4, pb: 8, evEbitda: 9.5 });
    expect(f.returns).toEqual({ gross: 60, operating: null, net: 20, roe: 40, roa: 10 });
    expect(f.balance).toEqual({ asOf: '2026-09-30', cash: 300, debt: 100, freeCashFlow: 150, debtToEquity: 0.2, currentRatio: 2 });
    expect(f.payoutRatio).toBe(25);
    expect(f.quarters.map((q) => q.end)).toEqual(ENDS.slice(1));
    expect(f.quarters[3]).toMatchObject({ revenue: 280, eps: 0.6 });
    expect(f.quarters[3].revenueGrowth).toBeCloseTo(40);
    expect(f.quarters[3].epsGrowth).toBeCloseTo(200);
    expect(f.quarters[0].revenueGrowth).toBeNull(); // no quarter a year before
  });

  it('never divides a price by accounts in another currency: dated quarter-end ratios, no EPS', () => {
    const f = build(company(), { currency: 'EUR', metrics: parseFinnhubMetrics({ metric: { peTTM: 5, evEbitdaTTM: 5 } }) });
    expect(f.multiples.pe).toEqual({ value: 33, asOf: '2026-09-30' });
    expect(f.multiples.evEbitda).toEqual({ value: null }); // Finnhub is not used for a likely ADR either
    expect(f.quarters.every((q) => q.eps === null && q.netIncome !== null)).toBe(true);
    expect([f.currency, f.returns.net]).toEqual(['USD', 20]);
  });

  it('gives a loss maker no P/E from any source and no growth from a loss', () => {
    const f = build(company({ trailingNetIncomeCommonStockholders: at(-200), quarterlyNetIncomeCommonStockholders: quarterly([-20, 1, 1, 1, 5]) }), { metrics: parseFinnhubMetrics({ metric: { peTTM: 12 } }) });
    expect(f.multiples.pe).toEqual({ value: null });
    expect(f.returns.net).toBe(-20);
    expect(f.payoutRatio).toBeNull();
    expect(f.quarters[3].epsGrowth).toBeNull();
  });

  it('gives a bank no gross margin, net cash, free cash flow or EV / EBITDA', () => {
    const bank = company({ trailingFreeCashFlow: at(-900) });
    for (const t of ['trailingGrossProfit', 'trailingNormalizedEBITDA', 'quarterlyCashCashEquivalentsAndShortTermInvestments']) delete bank[t];
    const f = build(bank);
    expect([f.returns.gross, f.balance.cash, f.balance.freeCashFlow, f.multiples.evEbitda.value]).toEqual([null, null, null, null]);
    expect(f.multiples.pe.value).toBe(20);
  });

  it('does not mix two period ends in one ratio', () => {
    expect(build(company({ trailingGrossProfit: at(600, '2025-09-30') })).returns.gross).toBeNull();
  });

  it('drops quarters that do not add up to the 12 months, have holes or are old', () => {
    expect(build(company({ quarterlyOperatingRevenue: quarterly([200, 440, 240, 260, 280]) })).quarters).toEqual([]);
    expect(build(company({ quarterlyOperatingRevenue: quarterly([500, 500], ['2026-03-31', '2026-09-30']) })).quarters).toEqual([]);
    expect(build(company(), { now: NOW + 900 * 86_400_000 }).quarters).toEqual([]);
  });

  it('survives having nothing', () => {
    expect(build({})).toMatchObject({ currency: null, yearEnd: null, quarters: [], years: [], payoutRatio: null });
  });
});

describe('provider answers', () => {
  it('reads the series in date order and skips holes', () => {
    const row = (asOfDate: string, raw: unknown) => ({ asOfDate, currencyCode: 'USD', reportedValue: { raw } });
    const out = parseYahooSeries({ timeseries: { result: [{ quarterlyTotalDebt: [row('2026-09-30', 2), null, row('2026-06-30', 1), row('2026-03-31', 'x')] }, {}] } });
    expect(out).toEqual({ quarterlyTotalDebt: [{ date: '2026-06-30', currency: 'USD', value: 1 }, { date: '2026-09-30', currency: 'USD', value: 2 }] });
    expect(() => parseYahooSeries({})).toThrow('no data');
  });

  it('reads Finnhub opinions and surprises, and takes nothing from an error body', () => {
    expect(parseFinnhubAnalysts([{ period: '2026-11-01', buy: 9 }, { period: '2026-12-01', strongBuy: 1, buy: 2, hold: 3, sell: 4, strongSell: 5 }])).toEqual({ period: '2026-12-01', buy: 3, hold: 3, sell: 9 });
    expect(parseFinnhubSurprises([{ quarter: 1, year: 2026, actual: 1, estimate: 2 }, { quarter: 2, year: 2026, actual: null, estimate: 2 }, { quarter: 3, year: 2026, actual: 3, estimate: 2 }]).map((s) => s.quarter)).toEqual([3, 1]);
    for (const body of [{ error: 'x' }, null, [null]]) expect([parseFinnhubAnalysts(body), parseFinnhubSurprises(body)]).toEqual([null, []]);
  });
});

describe('fund table', () => {
  it('holds plausible, ordered and dated figures', () => {
    for (const [symbol, f] of Object.entries(FUNDS)) {
      const top = f.holdings.rows.map(([, pct]) => pct);
      expect(top, symbol).toHaveLength(10);
      expect(top, symbol).toEqual([...top].sort((a, b) => b - a));
      const sum = f.sectors?.rows.reduce((s, [, pct]) => s + pct, 0) ?? 100;
      expect(Math.abs(sum - 100), `${symbol} sectors add up to ${sum}`).toBeLessThan(0.5);
      expect(f.page.startsWith('https://') && f.ter.pct > 0 && f.ter.pct < 1 && f.holdings.asOf <= f.read, symbol).toBe(true);
    }
  });
});

describe('GET /api/stock/:symbol/financials', () => {
  const series = JSON.stringify({ timeseries: { result: Object.entries(company()).map(([type, points]) => ({ [type]: points!.map((p) => ({ asOfDate: p.date, currencyCode: p.currency, reportedValue: { raw: p.value } })) })) } });
  const upstream = (over: Record<string, () => Response> = {}) => vi.fn(async (url: string) => {
    const hit = Object.entries(over).find(([part]) => url.includes(part));
    if (hit) return hit[1]();
    if (url.includes('fundamentals-timeseries')) return new Response(series);
    if (url.includes('range=1y')) return new Response(yearRaw);
    if (url.includes('/v8/finance/chart/')) return new Response(url.includes('/VOO?') || url.includes('/XYZ?') ? detailRaw.replace('"EQUITY"', '"ETF"') : detailRaw);
    return new Response('[]');
  });
  const call = async (symbol: string, env = {}) => {
    const res = (await onRequestGet({ request: new Request(`https://hub.test/api/stock/${symbol}/financials`), env } as unknown as Parameters<typeof onRequestGet>[0])) as Response;
    return { res, body: (await res.json()) as FinancialsResponse };
  };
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

  it('answers a company with at most 6 calls, cached 6 hours', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const { res, body } = await call('aapl', { FINNHUB_API_KEY: 'k' });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600');
    expect(body).toMatchObject({ kind: 'company', symbol: 'AAPL', currency: 'USD', surprises: [], analysts: null });
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(6);
    const before = fetchMock.mock.calls.length;
    await call('AAPL', { FINNHUB_API_KEY: 'k' });
    expect(fetchMock.mock.calls.length).toBe(before);
    expect(fetchMock.mock.calls.every(([url]) => !url.includes('token='))).toBe(true);
  });

  it('keeps the rest when one source fails, for 5 minutes only, and is 502 when nothing is left', async () => {
    vi.stubGlobal('fetch', upstream({ 'finnhub.io': gone }));
    const { res, body } = await call('AAPL', { FINNHUB_API_KEY: 'k' });
    expect([res.status, res.headers.get('Cache-Control')]).toEqual([200, 'public, max-age=300']);
    expect((body as CompanyFinancials).returns.net).toBe(20);
    clearMemoryCache();
    vi.stubGlobal('fetch', upstream({ 'fundamentals-timeseries': gone }));
    expect((await call('AAPL')).res.status).toBe(502);
  });

  it('answers a fund from the table, or says it has no facts, without asking for accounts', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    expect((await call('VOO')).body).toMatchObject({ kind: 'fund', facts: { issuer: 'Vanguard' }, dividendYield: expect.any(Number) });
    expect((await call('XYZ')).body).toMatchObject({ kind: 'fund', facts: null });
    expect(fetchMock.mock.calls.some(([url]) => url.includes('fundamentals'))).toBe(false);
  });
});
