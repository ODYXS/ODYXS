// The Markets tab's server side: the spark read, the three changes (the year-to-date one across a new year), movers over the S&P 500 list and
// the route with a part missing. Run: npx vitest run tests/functions-markets.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet } from '../functions/api/markets/overview';
import { clearMemoryCache } from '../functions/_lib/cache';
import { figureOf, moversOf, parseSpark, withOpen } from '../functions/_lib/markets';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import { SP500 } from '../functions/_lib/sp500';
import type { MarketsResponse } from '../src/lib/apiTypes';

const at = (day: string, time = '14:30') => Date.parse(`${day}T${time}:00Z`) / 1000;

// one spark result: bars are [date, close]; the live price is the last close unless given
const result = (symbol: string, bars: [string, number | null][], meta: Record<string, unknown> = {}) => {
  const [day, close] = bars.filter(([, c]) => c !== null).pop()!;
  return {
    symbol,
    response: [{
      meta: { regularMarketPrice: close, regularMarketTime: at(day, '18:00'), gmtoffset: -18000, longName: `${symbol} Inc.`, ...meta },
      timestamp: bars.map(([d]) => at(d)),
      indicators: { quote: [{ close: bars.map(([, c]) => c) }] },
    }],
  };
};
const spark = (...results: unknown[]) => ({ spark: { result: results } });

afterEach(() => {
  vi.unstubAllGlobals();
  clearMemoryCache();
  clearRateLimit();
});

describe('figures', () => {
  const read = (bars: [string, number | null][], meta?: Record<string, unknown>) => figureOf('X', 'X', parseSpark(spark(result('X', bars, meta))).get('X'));

  it('counts year to date from the last close of the year before, also in the first days of January', () => {
    const f = read([['2026-12-04', 80], ['2026-12-30', 90], ['2026-12-31', 100], ['2027-01-04', 102], ['2027-01-05', 105]]);
    expect(f.ytd).toBeCloseTo(5);
    expect(f.day).toBeCloseTo((105 / 102 - 1) * 100);
    expect(f.month).toBeCloseTo(31.25); // a month before 5 January is 5 December: the close of the 4th
    expect(f.change).toBe(3);
  });

  it('skips an empty bar, lets the live price stand for its day, and says nothing it has no close for', () => {
    const f = read([['2026-12-23', 100], ['2026-12-24', 101], ['2026-12-25', null]], { regularMarketPrice: 103, regularMarketTime: at('2026-12-24', '18:00') });
    expect([f.value, f.change, f.spark]).toEqual([103, 3, [100, 103]]);
    expect([f.ytd, f.month]).toEqual([null, null]);
    expect(figureOf('Y', 'Y', undefined)).toMatchObject({ value: null, day: null, ytd: null, spark: [], asOf: null });
  });

  it('is open only inside the session with a recent quote', () => {
    const session = { currentTradingPeriod: { regular: { start: at('2026-12-24', '14:30'), end: at('2026-12-24', '21:00') } } };
    const f = read([['2026-12-23', 100], ['2026-12-24', 101]], session);
    const open = (now: string) => withOpen(f, at('2026-12-24', now) * 1000).open;
    expect([open('18:05'), open('19:00'), open('22:00')]).toEqual([true, false, false]);
  });
});

describe('movers', () => {
  const series = (symbols: readonly string[], move: (i: number) => number) =>
    parseSpark(spark(...symbols.map((s, i) => result(s, [['2026-12-23', 100], ['2026-12-24', 100 + move(i)]]))));

  it('ranks the constituents, leaving out a stock that did not trade in the latest session', () => {
    const all = series(SP500, (i) => (i % 21) - 10);
    all.set(SP500[0]!, parseSpark(spark(result(SP500[0]!, [['2026-12-22', 1], ['2026-12-23', 50]]))).get(SP500[0]!)!);
    const movers = moversOf(all);
    expect([movers.priced, movers.total]).toEqual([SP500.length - 1, SP500.length]);
    expect(movers.gainers.map((m) => Math.round(m.day))).toEqual([10, 10, 10, 10, 10]);
    expect(movers.losers.map((m) => Math.round(m.day))).toEqual([-10, -10, -10, -10, -10]);
    expect(movers.gainers.some((m) => m.symbol === SP500[0])).toBe(false);
  });

  it('refuses to call a part of the index the S&P 500', () => {
    expect(() => moversOf(series(SP500.slice(0, 400), () => 1))).toThrow('too few');
  });
});

describe('GET /api/markets/overview', () => {
  const get = () => (onRequestGet as unknown as (c: unknown) => Promise<Response>)({ request: new Request('https://x.test/api/markets/overview'), env: {} });
  const stub = (fail: (symbols: string[], range: string) => boolean) => {
    const fetch = vi.fn(async (url: string) => {
      const q = new URL(url).searchParams;
      const symbols = q.get('symbols')!.split(',');
      expect(symbols.length).toBeLessThanOrEqual(20);
      if (fail(symbols, q.get('range')!)) return new Response('', { status: 404 });
      return new Response(JSON.stringify(spark(...symbols.map((s) => result(s, [['2026-12-23', 100], ['2026-12-24', 101]])))));
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('answers the three parts within the subrequest limit and may be cached', async () => {
    const fetch = stub(() => false);
    const res = await get();
    const body = (await res.json()) as MarketsResponse;
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=600');
    expect([body.indices.length, body.gauges.length, body.sectors.length, body.movers?.priced]).toEqual([6, 6, 11, 503]);
    expect(fetch.mock.calls.length).toBeLessThan(50);
  });

  it('keeps the parts that worked, with null figures and no movers for those that did not', async () => {
    stub((symbols, range) => range === '5d' || symbols.includes('XLK'));
    const res = await get();
    const body = (await res.json()) as MarketsResponse;
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect([body.indices[0]!.value, body.sectors[0]!.value, body.movers]).toEqual([101, null, null]);
  });

  it('is 502 when nothing answers', async () => {
    stub(() => true);
    expect((await get()).status).toBe(502);
  });
});
