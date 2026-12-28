// Proves the Deep Dive figures: the reverse DCF finds the growth it was given and gives no number without a positive cash flow, bands need a real
// past, growth and coverage never mix periods, currencies or losses, a fund's return and fall come out of its closes; and the endpoint: company
// or fund, soft failures, cache time, bounded calls.
// Run: npx vitest run tests/functions-deep-dive.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../functions/api/stock/[symbol]/deep-dive';
import { clearMemoryCache } from '../functions/_lib/cache';
import { buildDeepDive, fundSpan, impliedGrowth, valuationBand } from '../functions/_lib/deepDive';
import { parseFinnhubDeep } from '../functions/_lib/providers/finnhub';
import { parseYahooTotalReturn } from '../functions/_lib/providers/yahoo';
import type { YahooSeries } from '../functions/_lib/providers/yahoo';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { CompanyDeepDive, DeepDiveResponse, FundDeepDive } from '../src/lib/apiTypes';
import detailRaw from './fixtures/yahoo-detail-aapl.json?raw';
import yearRaw from './fixtures/yahoo-year-aapl.json?raw';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const END = '2026-09-30';
const YEARS = ['2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31'];
const at = (value: number, date = END, currency: string | null = 'USD') => [{ date, currency, value }];
const annual = (values: number[]) => values.map((value, i) => ({ date: YEARS[i], currency: 'USD', value }));

const company = (over: YahooSeries = {}): YahooSeries => ({
  trailingOperatingRevenue: at(1000), trailingNetIncomeCommonStockholders: at(200), trailingOperatingIncome: at(300), trailingNormalizedEBITDA: at(400), trailingFreeCashFlow: at(150),
  trailingCapitalExpenditure: at(-50), trailingStockBasedCompensation: at(20), trailingInterestExpense: at(10), trailingTaxRateForCalcs: at(0.2),
  annualOperatingRevenue: annual([1000, 1100, 1210, 1331]), annualNetIncomeCommonStockholders: annual([100, 110, 121, 133.1]), annualFreeCashFlow: annual([-5, 50, 60, 70]),
  annualOperatingIncome: annual([200, 220, 242, 266.2]), annualOrdinarySharesNumber: annual([100, 100, 100, 100]),
  quarterlyOrdinarySharesNumber: [...at(100, '2025-09-30'), ...at(98)],
  quarterlyCashCashEquivalentsAndShortTermInvestments: at(300), quarterlyTotalDebt: at(500), quarterlyTotalAssets: at(2000), quarterlyCurrentLiabilities: at(400), quarterlyReceivables: at(100), quarterlyInvestedCapital: at(1200),
  annualPeRatio: annual([10, 20, 30, 40]).map((p) => ({ ...p, currency: null })), quarterlyPeRatio: at(35, END, null), ...over,
});
const build = (series: YahooSeries, over = {}) => buildDeepDive({ price: 40, currency: 'USD', sharesPerDay: 10, series, metrics: null, growth5: null, now: NOW, ...over });

describe('reverse DCF', () => {
  it('finds the growth behind a price', () => {
    // flat cash flow for ten years, then 2.5% for ever, at 10%: 100 x (annuity 6.144567 + 1.025 / 0.075 x 0.385543)
    const flat = 100 * (6.144567 + (1.025 / 0.075) * 0.385543);
    expect(impliedGrowth(100, flat).growth).toBeCloseTo(0, 3);
    expect(impliedGrowth(100, flat * 2).growth).toBeGreaterThan(5);
    expect(impliedGrowth(100, flat)).toMatchObject({ years: 10, discountPct: 10, terminalPct: 2.5 });
  });

  it('gives no number, and says why, without a positive cash flow or a market cap, or far outside any growth', () => {
    expect(impliedGrowth(-1, 1000)).toMatchObject({ growth: null, why: 'negative' });
    expect(impliedGrowth(0, 1000)).toMatchObject({ growth: null, why: 'negative' });
    expect(impliedGrowth(null, 1000)).toMatchObject({ growth: null, why: 'missing' });
    expect(impliedGrowth(10, null)).toMatchObject({ growth: null, why: 'missing' });
    expect(impliedGrowth(1, 1e9)).toMatchObject({ growth: null, why: 'range' });
    expect(impliedGrowth(1000, 1)).toMatchObject({ growth: null, why: 'range' });
  });
});

describe('valuation band', () => {
  const past = annual([10, 20, 30, 40]);
  it('places today between the lowest and highest reading, and outside them when it is', () => {
    expect(valuationBand({ value: 25 }, past)).toEqual({ current: 25, low: 10, high: 40, position: 50, readings: 4, from: YEARS[0], to: YEARS[3] });
    expect(valuationBand({ value: 55 }, past)?.position).toBe(150);
  });
  it('needs a figure today and enough years, and leaves losses and repeated dates out', () => {
    expect(valuationBand({ value: null }, past)).toBeNull();
    expect(valuationBand({ value: 25 }, past.slice(1))).toBeNull();
    expect(valuationBand({ value: 25 }, [...past.slice(1), past[1], ...at(-8, '2021-12-31')])).toBeNull();
    expect(valuationBand({ value: 25 }, ['2026-01-31', '2026-03-31', '2026-06-30', END].flatMap((d, i) => at(10 + i, d)))).toBeNull();
  });
});

describe('buildDeepDive', () => {
  it('works out the figures of a plain company', () => {
    const d = build(company());
    expect(d.efficiency).toMatchObject({ roic: 20, fcfConversion: 75, capex: 5, sbc: 2, shareChange: -2 });
    expect(d.efficiency.fcfYield).toBeCloseTo((150 / (98 * 40)) * 100);
    expect(d.growth).toMatchObject({ from: YEARS[0], to: YEARS[3] });
    expect(d.growth.revenue.y3).toBeCloseTo(10);
    expect(d.growth.eps.y3).toBeCloseTo(10);
    expect(d.growth.fcf).toEqual({ y3: null, y5: null }); // it started from a loss
    expect(d.stress).toEqual({ netDebtToEbitda: 0.5, interestCoverage: { value: 30 }, quickRatio: 1 });
    expect(d.margins).toHaveLength(4);
    expect(d.margins[3].operating).toBeCloseTo(20);
    expect(d.bands.pe).toMatchObject({ current: 19.6, low: 10, high: 40, readings: 5 });
  });

  it('keeps market cap figures out when price and accounts are in two currencies', () => {
    const d = build(company({ quarterlyEnterprisesValueEBITDARatio: at(9) }), { currency: 'EUR' });
    expect(d.efficiency.fcfYield).toBeNull();
    expect(d.implied).toMatchObject({ growth: null, why: 'missing', marketCap: null });
    expect(d.efficiency.roic).toBe(20);
    expect(d.bands.pe).toMatchObject({ current: 35, asOf: END });
  });

  it('gives a bank no cash flow figure and no debt ratio', () => {
    const bank = company();
    for (const t of ['quarterlyCashCashEquivalentsAndShortTermInvestments', 'trailingOperatingIncome', 'trailingNormalizedEBITDA']) delete bank[t];
    const d = build(bank, { growth5: { revenue: 4, eps: 5, fcf: 6 } });
    expect([d.efficiency.fcfYield, d.efficiency.fcfConversion, d.efficiency.roic, d.stress.netDebtToEbitda, d.stress.quickRatio, d.growth.fcf.y5]).toEqual([null, null, null, null, null, null]);
    expect(d.implied.growth).toBeNull();
    expect(d.margins.every((m) => m.fcf === null)).toBe(true);
    expect(d.growth.revenue.y5).toBe(4);
  });

  it('revives no multiple for a loss maker and does not tax a loss', () => {
    const d = build(company({ trailingNetIncomeCommonStockholders: at(-10), trailingNormalizedEBITDA: at(-20), trailingOperatingIncome: at(-120), quarterlyEnterprisesValueEBITDARatio: at(9), annualEnterprisesValueEBITDARatio: annual([5, 6, 7, 8]) }));
    expect(d.bands).toEqual({ pe: null, evEbitda: null });
    expect([d.efficiency.roic, d.efficiency.fcfConversion, d.stress.netDebtToEbitda]).toEqual([-10, null, null]);
  });

  it('takes interest from the last full year with its date, never from an old one, and hides a jump that looks like a split', () => {
    const lagging = company({ annualInterestExpense: annual([5, 5, 5, 11]) });
    delete lagging.trailingInterestExpense;
    expect(build(lagging).stress.interestCoverage.asOf).toBe(YEARS[3]);
    expect(build(lagging).stress.interestCoverage.value).toBeCloseTo(24.2);
    expect(build({ ...lagging, annualInterestExpense: annual([5, 5]) }).stress.interestCoverage).toEqual({ value: null });
    expect(build(company({ quarterlyOrdinarySharesNumber: [...at(10, '2025-09-30'), ...at(100)] })).efficiency.shareChange).toBeNull();
  });

  it('survives having nothing', () => {
    expect(build({})).toMatchObject({ currency: null, yearEnd: null, margins: [], growth: { from: null, to: null }, bands: { pe: null, evEbitda: null } });
  });
});

describe('fundSpan', () => {
  const day = (i: number) => new Date(Date.parse('2021-12-28T00:00:00Z') + i * 86_400_000).toISOString().slice(0, 10);
  const total = 1826; // five years of days
  const points = Array.from({ length: total + 1 }, (_, i) => ({ t: day(i), c: 100 * 1.1 ** (i / 365.25) * (i >= 900 && i < 910 ? 0.8 : 1) }));
  it('gives the yearly return and the largest fall, over the span asked for', () => {
    const five = fundSpan({ adjusted: true, points }, 5);
    expect(five).toMatchObject({ from: '2021-12-28', to: '2026-12-28' });
    expect(five?.annualReturn).toBeCloseTo(10, 5);
    expect(five?.maxDrawdown).toBeCloseTo(20, 1);
    expect(five?.sharpe).toBeCloseTo((five!.annualReturn - 3) / five!.volatility);
    expect(fundSpan({ adjusted: true, points }, 3)).toMatchObject({ from: '2023-12-28' });
    expect(fundSpan({ adjusted: true, points }, 3)?.maxDrawdown).toBeGreaterThan(19);
  });
  it('gives nothing for a fund younger than the span', () => {
    expect(fundSpan({ adjusted: true, points: points.slice(300) }, 5)).toBeNull();
    expect(fundSpan({ adjusted: true, points: [] }, 3)).toBeNull();
  });
});

const chart = (adjclose?: (number | null)[]) => {
  const [n, start] = [1300, Date.parse('2021-12-28T15:00:00Z') / 1000];
  const timestamp = Array.from({ length: n }, (_, i) => start + Math.round((i * 1826 * 86_400) / (n - 1)));
  const close = timestamp.map((_, i) => 100 + i / 10);
  return { chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' }, timestamp, indicators: { quote: [{ close }], adjclose: [{ adjclose: adjclose ?? close.map((c) => c / 2) }] } }] } };
};

describe('provider answers', () => {
  it('prefers adjusted closes, and says when there are none', () => {
    expect(parseYahooTotalReturn(chart())).toMatchObject({ adjusted: true });
    expect(parseYahooTotalReturn(chart()).points[0].c).toBe(50);
    const plain = parseYahooTotalReturn(chart([]));
    expect([plain.adjusted, plain.points[0].c]).toEqual([false, 100]);
    expect(() => parseYahooTotalReturn({})).toThrow('no data');
  });
  it('reads five-year growth, a loss included, and nothing from an error body', () => {
    expect(parseFinnhubDeep({ metric: { revenueGrowth5Y: 12, epsGrowth5Y: -3, peTTM: 20 } })).toMatchObject({ multiples: { pe: 20 }, growth5: { revenue: 12, eps: -3, fcf: null } });
    expect(parseFinnhubDeep({ error: 'x' }).growth5).toEqual({ revenue: null, eps: null, fcf: null });
  });
});

describe('GET /api/stock/:symbol/deep-dive', () => {
  const series = JSON.stringify({ timeseries: { result: Object.entries(company()).map(([type, points]) => ({ [type]: points!.map((p) => ({ asOfDate: p.date, currencyCode: p.currency, reportedValue: { raw: p.value } })) })) } });
  const upstream = (over: Record<string, () => Response> = {}) => vi.fn(async (url: string) => {
    const hit = Object.entries(over).find(([part]) => url.includes(part));
    if (hit) return hit[1]();
    if (url.includes('fundamentals-timeseries')) return new Response(series);
    if (url.includes('range=1y')) return new Response(yearRaw);
    if (url.includes('range=5y')) return new Response(JSON.stringify(chart()));
    if (url.includes('/v8/finance/chart/')) return new Response(url.includes('/VOO?') ? detailRaw.replace('"EQUITY"', '"ETF"') : detailRaw);
    return new Response('{}');
  });
  const call = async (symbol: string, env = {}) => {
    const res = (await onRequestGet({ request: new Request(`https://hub.test/api/stock/${symbol}/deep-dive`), env } as unknown as Parameters<typeof onRequestGet>[0])) as Response;
    return { res, body: (await res.json()) as DeepDiveResponse };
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

  it('answers a company with at most 4 calls, cached 6 hours, the key never in an address', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const { res, body } = await call('aapl', { FINNHUB_API_KEY: 'k' });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600');
    expect(body).toMatchObject({ kind: 'company', symbol: 'AAPL', listing: 'USD', efficiency: { roic: 20 } });
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
    expect(fetchMock.mock.calls.every(([url]) => !url.includes('token='))).toBe(true);
    const before = fetchMock.mock.calls.length;
    await call('AAPL', { FINNHUB_API_KEY: 'k' });
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it('keeps the rest for 5 minutes when Finnhub fails, and is 502 without the accounts', async () => {
    vi.stubGlobal('fetch', upstream({ 'finnhub.io': gone }));
    const { res, body } = await call('AAPL', { FINNHUB_API_KEY: 'k' });
    expect([res.status, res.headers.get('Cache-Control')]).toEqual([200, 'public, max-age=300']);
    expect((body as CompanyDeepDive).growth.revenue.y5).toBeNull();
    clearMemoryCache();
    vi.stubGlobal('fetch', upstream({ 'fundamentals-timeseries': gone }));
    expect((await call('AAPL')).res.status).toBe(502);
  });

  it('answers a fund from its prices with 2 calls, and still answers without them', async () => {
    const fetchMock = upstream();
    vi.stubGlobal('fetch', fetchMock);
    const { body } = await call('VOO');
    expect(body).toMatchObject({ kind: 'fund', adjusted: true, riskFreePct: 3, y5: { maxDrawdown: 0 } });
    expect((body as FundDeepDive).holdings.VOO.rows).toHaveLength(10);
    expect(fetchMock.mock.calls).toHaveLength(2);
    clearMemoryCache();
    vi.stubGlobal('fetch', upstream({ 'range=5y': gone }));
    const cut = await call('VOO');
    expect([cut.res.status, cut.res.headers.get('Cache-Control')]).toEqual([200, 'public, max-age=300']);
    expect(cut.body).toMatchObject({ y3: null, y5: null });
  });
});
