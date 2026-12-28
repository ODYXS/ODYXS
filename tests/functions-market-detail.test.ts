// The market sheet's server side: the bars read, the figures over a year, the weekly thinning, the allow list and what a missing source leaves.
// Run: npx vitest run tests/functions-market-detail.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as chart } from '../functions/api/markets/chart';
import { onRequestGet as detail } from '../functions/api/markets/detail';
import { onRequestGet as history } from '../functions/api/history';
import { onRequestGet as intraday } from '../functions/api/intraday';
import { clearMemoryCache } from '../functions/_lib/cache';
import { closesFor, marketOf, parseBars, statsOf } from '../functions/_lib/marketDetail';
import { figureOf, monthsBefore, settledBefore } from '../functions/_lib/markets';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { MarketDetail, MarketSeries } from '../src/lib/apiTypes';

const DAY = 86_400;
const END = Date.parse('2026-12-24T15:00:00Z') / 1000;
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

// `n` weekdays up to END; the close of day i from `close`
const body = (n: number, close: (i: number) => number, meta: Record<string, unknown> = {}, dividends?: unknown) => {
  const stamps: number[] = [];
  for (let t = END; stamps.length < n; t -= DAY) if (![0, 6].includes(new Date(t * 1000).getUTCDay())) stamps.unshift(t);
  const c = stamps.map((_, i) => close(i));
  return {
    chart: { result: [{
      meta: { regularMarketPrice: c[n - 1], regularMarketTime: END + 3600, exchangeTimezoneName: 'America/New_York', currency: 'USD', instrumentType: 'INDEX', ...meta },
      timestamp: stamps,
      indicators: { quote: [{ close: c, open: c, high: c.map((x) => x + 1), low: c.map((x) => x - 1) }] },
      ...(dividends ? { events: { dividends } } : {}),
    }] },
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
  clearMemoryCache();
  clearRateLimit();
});

describe('bars and figures', () => {
  it('drops empty bars, reads a zero as missing and lets the latest price stand for its day', () => {
    const b = body(3, (i) => 100 + i);
    const q = b.chart.result[0]!.indicators.quote[0]!;
    (q.close as (number | null)[])[1] = null;
    q.low[2] = 0;
    b.chart.result[0]!.meta.regularMarketPrice = 110;
    const { bars } = parseBars(b);
    expect(bars.map((x) => x.c)).toEqual([100, 110]);
    expect(bars[1]).toMatchObject({ l: null, h: 103 });
    expect(() => parseBars({ chart: { result: null } })).toThrow('no data');
  });

  it('measures the year from the close a year back', () => {
    const own = parseBars(body(600, (i) => (i === 599 ? 150 : 100 + (i % 2))));
    const s = statsOf('^GSPC', own);
    expect(s.percentile).toBe(100);
    expect([s.low52, s.high52]).toEqual([99, 151]);
    expect(s.y1).toBeGreaterThan(48);
    const flat = parseBars(body(600, (i) => 5 + (i % 2) / 100));
    expect(statsOf('^TNX', flat).volatility!).toBeCloseTo(15.9, 0); // one basis point a day, both ways
  });

  it('says nothing about a year it does not have', () => {
    expect(statsOf('^GSPC', parseBars(body(120, (i) => 100 + i)))).toEqual({ y1: null, low52: null, high52: null, percentile: null, volatility: null });
  });

  it('cuts daily closes, and one close a week for five years', () => {
    const own = parseBars(body(600, (i) => 100 + i));
    const month = closesFor(own, '1m');
    expect(month.points[0]!.t).toBe('2026-11-24');
    const weekly = closesFor(own, '5y');
    expect(weekly.points.every((p) => new Date(p.t).getUTCDay() === 1)).toBe(true);
    expect(weekly.points.at(-1)).toEqual({ t: '2026-12-21', c: 699 });
    expect([monthsBefore('2026-03-31', 1), monthsBefore('2028-02-29', 12)]).toEqual(['2026-02-28', '2027-02-28']);
  });

  it('measures the day from the close the source gives, not from a bar of another contract', () => {
    const meta = { instrumentType: 'FUTURE', fulldayPrice: 88.65, fulldayChange: 0.43 };
    const previous = settledBefore(meta, 88.65);
    expect(previous).toBeCloseTo(88.22);
    expect(figureOf('BZ=F', 'Brent', { points: [['2026-12-24', 90.8], ['2026-12-28', 88.65]], time: 0, session: null, name: null, previous }).day).toBeCloseTo(0.487, 2);
    expect(settledBefore({ ...meta, instrumentType: 'CRYPTOCURRENCY' }, 88.65)).toBeUndefined(); // a 24-hour change
    expect(settledBefore({ ...meta, fulldayPrice: 90 }, 88.65)).toBeUndefined(); // after hours
  });
});

describe('the endpoints', () => {
  type Handler = (c: unknown) => Promise<Response>;
  const get = (handler: unknown, query: string) => (handler as Handler)({ request: new Request(`https://x.test/api?${query}`), env: {} });
  const stub = (fail: (symbol: string) => boolean = () => false) => {
    const fetch = vi.fn(async (url: string) => {
      const symbol = decodeURIComponent(new URL(url).pathname.split('/').pop()!);
      return fail(symbol) ? new Response('', { status: 404 }) : new Response(JSON.stringify(body(600, (i) => 100 + i, {}, { a: { amount: 7, date: Date.now() / 1000 - 30 * DAY } })));
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('answers only the symbols of the tab, and no other endpoint starts taking them', async () => {
    const fetch = stub();
    for (const s of ['^GSPC', '^VIX', '^TNX', 'EURUSD=X', 'GC=F', 'BZ=F', 'BTC-USD', 'XLRE']) expect(marketOf(s)?.symbol).toBe(s);
    for (const s of ['AAPL', '^gspc', '^GSPC,^VIX', '../x', '', 'ETH-USD']) {
      expect((await get(detail, `symbol=${encodeURIComponent(s)}`)).status).toBe(400);
      expect((await get(chart, `symbol=${encodeURIComponent(s)}`)).status).toBe(400);
    }
    expect((await get(chart, 'symbol=XLK&range=6m')).status).toBe(400);
    expect((await get(intraday, 'symbol=%5EGSPC')).status).toBe(400);
    expect((await get(history, 'symbols=EURUSD%3DX')).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gives an index its stand-in fund, named, with the yield it paid', async () => {
    const fetch = stub();
    const res = await get(detail, 'symbol=%5EGSPC');
    const d = (await res.json()) as MarketDetail;
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(d).toMatchObject({ kind: 'index', symbol: '^GSPC', dividend: { of: 'SPY' }, fund: { symbol: 'SPY' }, inIndex: null });
    expect(d.fund!.holdings.rows).toHaveLength(10);
    expect(fetch).toHaveBeenCalledTimes(2);
    const year = (await (await get(chart, 'symbol=%5EGSPC&range=1y')).json()) as MarketSeries;
    expect(fetch).toHaveBeenCalledTimes(2); // cut from the same bars
    expect((year.points.at(-1)!.c / year.points[0]!.c - 1) * 100).toBeCloseTo(d.y1!);
    expect(year.points.at(-1)!.t).toBe(iso(END));
  });

  it('has no fund for the FTSE, and a weight in the S&P 500 for every sector', async () => {
    stub();
    expect(await (await get(detail, 'symbol=%5EFTSE')).json()).toMatchObject({ fund: null, dividend: null });
    for (const s of ['XLK', 'XLF', 'XLV', 'XLE', 'XLY', 'XLI', 'XLP', 'XLU', 'XLRE', 'XLB', 'XLC']) {
      const d = (await (await get(detail, `symbol=${s}`)).json()) as MarketDetail;
      expect(d.inIndex?.pct, s).toBeGreaterThan(0);
      expect(d.dividend?.of).toBe(s);
      expect(d.fund?.holdings.rows, s).toHaveLength(10);
      expect(d.fund?.pe?.value, s).toBeGreaterThan(0);
    }
  });

  it('leaves the yield out when the fund does not answer, and is 502 without prices', async () => {
    stub((s) => s === 'SPY');
    const res = await get(detail, 'symbol=%5EGSPC');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(((await res.json()) as MarketDetail).dividend).toBeNull();
    clearMemoryCache();
    stub(() => true);
    expect((await get(detail, 'symbol=%5EGSPC')).status).toBe(502);
    expect((await get(chart, 'symbol=%5EGSPC&range=1y')).status).toBe(502);
  });
});
