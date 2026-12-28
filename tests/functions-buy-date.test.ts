// Proves the buy date estimated from past prices: which day wins, when there is none, currency conversion without made-up rates, and through the
// endpoint that a printed date is kept, only the ticker is sent and the requests stay under 50. Run: npx vitest run tests/functions-buy-date.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../functions/api/positions/parse-screenshot';
import { closestTo, convert, parseChart, reachedOn } from '../functions/_lib/buyDate';
import type { Bar } from '../functions/_lib/buyDate';
import { clearMemoryCache } from '../functions/_lib/cache';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { ScreenshotPosition } from '../src/lib/apiTypes';

const T0 = Date.UTC(2026, 10, 2, 14, 30) / 1000; // Monday 2 November 2026, the New York open
const bar = (day: number, open: number, high: number, low: number, close: number): Bar => ({ t: T0 + day * 86400, open, high, low, close });
const flat = (day: number, price: number) => bar(day, price, price, price, price);

describe('the day', () => {
  it('is the most recent one whose range holds the price, within 0.5%', () => {
    const bars = [bar(0, 100, 110, 95, 105), bar(1, 105, 112, 100, 108), bar(2, 120, 130, 118, 125)];
    expect(reachedOn(105, bars)).toEqual({ bar: bars[1], match: 'traded' });
    expect(reachedOn(130.6, bars)).toEqual({ bar: bars[2], match: 'traded' });
    expect(reachedOn(131, bars)).toBeNull();
  });

  it('is the last overnight gap over the price, up or down, only when no day traded there', () => {
    const gap = [flat(0, 100), flat(1, 120), flat(2, 100), flat(3, 101)];
    expect(reachedOn(110, gap)).toEqual({ bar: gap[2], match: 'crossed' });
    const older = [bar(0, 110, 111, 109, 110), ...gap.map((b) => ({ ...b, t: b.t + 86400 }))];
    expect(reachedOn(110, older)).toEqual({ bar: older[0], match: 'traded' });
    expect(reachedOn(110, [])).toBeNull();
  });

  it('is else the nearest close, the most recent of equals, and none beyond 5%', () => {
    const bars = [flat(0, 100), flat(1, 100), flat(2, 90)];
    expect(closestTo(103, bars)).toEqual({ bar: bars[1], match: 'closest' });
    expect(closestTo(106, bars)).toBeNull();
    expect(closestTo(100, [])).toBeNull();
  });

  it('needs real rates, and never takes pence for pounds', () => {
    const rates = { EUR: 1, USD: 1.25, GBP: 0.8 };
    expect(convert(100, 'EUR', 'USD', rates)).toBe(125);
    expect(convert(80, 'GBP', 'USD', rates)).toBeCloseTo(125);
    expect(convert(100, 'USD', 'USD', null)).toBe(100);
    expect(convert(100, 'EUR', 'USD', null)).toBeNull();
    expect(convert(100, 'GBP', 'GBp', rates)).toBeNull();
    expect(convert(100, 'GBp', 'USD', rates)).toBeNull();
  });

  it('comes from complete bars only', () => {
    const body = (meta: object) => ({ chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York', regularMarketPrice: 9, ...meta }, timestamp: [1, 2], indicators: { quote: [{ open: [5, null], high: [6, 6], low: [4, 4], close: [5, 5] }] } }] } });
    expect(parseChart(body({}))).toEqual({ currency: 'USD', price: 9, zone: 'America/New_York', bars: [{ t: 1, open: 5, high: 6, low: 4, close: 5 }] });
    expect(() => parseChart(body({ currency: undefined }))).toThrow();
    expect(() => parseChart({ chart: { result: null } })).toThrow();
  });
});

const SB = 'https://abcdefgh.supabase.co';
const ENV = { GEMINI_API_KEY: 'k', FINNHUB_API_KEY: 'k', SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'sb_publishable_ANONkey123456' };
const ROW = { ticker: 'NVDA', name: 'NVIDIA', market: 'US', quantity: 7.25, amount: null, buyPrice: 140, currency: 'USD', buyDate: null, fees: null, unsure: [] };
const chart = (bars: Bar[], currency = 'USD') =>
  Response.json({ chart: { result: [{ meta: { currency, exchangeTimezoneName: 'America/New_York', regularMarketPrice: bars.at(-1)?.close }, timestamp: bars.map((b) => b.t), indicators: { quote: [{ open: bars.map((b) => b.open), high: bars.map((b) => b.high), low: bars.map((b) => b.low), close: bars.map((b) => b.close) }] } }] } });
const down = () => new Response('', { status: 500 });

type Feeds = { year?: () => Response | Promise<Response>; five?: () => Response | Promise<Response>; fx?: () => Response };
const read = async (rows: object[], { year = down, five = down, fx = down }: Feeds) => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    if (url.startsWith(SB)) return Response.json({ id: 'u1' });
    if (url.includes('yahoo')) return url.includes('range=1y') ? year() : five();
    if (url.includes('frankfurter')) return fx();
    if (url.includes('finnhub')) return down();
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ positions: rows }) }] } }] });
  }));
  const request = new Request('https://hub.test/api/positions/parse-screenshot', { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: 'Bearer a.b.c' }, body: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]) });
  const res = (await onRequestPost({ request, env: ENV } as unknown as Parameters<typeof onRequestPost>[0])) as Response;
  expect(res.status).toBe(200);
  return { urls, positions: ((await res.json()) as { positions: ScreenshotPosition[] }).positions };
};

describe('through the endpoint', () => {
  beforeEach(() => { clearRateLimit(); clearMemoryCache(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const year = () => chart([flat(0, 140), flat(1, 160)]);

  it('fills an unprinted date from the past year, sending the ticker only', async () => {
    const { urls, positions } = await read([ROW, { ...ROW, quantity: 1 }], { year });
    for (const p of positions) expect(p).toMatchObject({ buyDate: '2026-11-02', inferred: { match: 'traded', price: 140, currency: 'USD' } });
    const asked = urls.filter((u) => u.includes('yahoo'));
    expect(asked).toEqual(['https://query1.finance.yahoo.com/v8/finance/chart/NVDA?interval=1d&range=1y']);
  });

  it('dates a derived buy price too, with one request for the live price and the past', async () => {
    const { urls, positions } = await read([{ ...ROW, buyPrice: null, pnlPercent: '+14.29%' }], { year });
    expect(positions[0]).toMatchObject({ derived: { source: 'derived_from_live_quote', currentPrice: 160 }, buyDate: '2026-11-02', inferred: { match: 'traded' } });
    expect(urls).toHaveLength(3);
  });

  it('keeps a printed date, and leaves the date empty without a usable price or on another market', async () => {
    const { urls, positions } = await read([{ ...ROW, buyDate: '2026-03-04' }, { ...ROW, buyPrice: null }, { ...ROW, currency: null }, { ...ROW, currency: 'GBp' }, { ...ROW, market: 'EU' }], { year });
    expect(positions.map((p) => p.buyDate)).toEqual(['2026-03-04', null, null, null, null]);
    expect(positions.every((p) => p.inferred === null)).toBe(true);
    expect(urls.some((u) => u.includes('yahoo'))).toBe(false);
  });

  it('looks 5 years back only when the past year never reached the price, and says when it is only the closest day', async () => {
    const low = { ...ROW, buyPrice: 50 };
    expect((await read([low], { year, five: () => chart([flat(-900, 50), flat(0, 140)]) })).positions[0]).toMatchObject({ buyDate: '2024-05-16', inferred: { match: 'traded' } });
    expect((await read([low], { year, five: () => chart([flat(-900, 52), flat(-899, 80)]) })).positions[0].inferred).toMatchObject({ match: 'closest' });
    expect((await read([low], { year, five: () => chart([flat(-900, 60)]) })).positions[0]).toMatchObject({ buyDate: null, inferred: null });
    clearRateLimit();
    expect((await read([{ ...ROW, buyPrice: 163 }], { year })).positions[0].buyDate).toBeNull(); // the 5 years did not load: nothing can be said
  });

  it('converts with the published rate, and gives no date without one', async () => {
    const eur = { ...ROW, buyPrice: 112, currency: 'EUR' };
    expect((await read([eur], { year, fx: () => Response.json({ base: 'EUR', date: '2026-12-24', rates: { USD: 1.25 } }) })).positions[0])
      .toMatchObject({ buyPrice: 112, currency: 'EUR', buyDate: '2026-11-02', inferred: { price: 140, currency: 'USD', convertedFrom: 'EUR' } });
    clearMemoryCache();
    expect((await read([eur], { year })).positions[0]).toMatchObject({ buyPrice: 112, buyDate: null, inferred: null });
  });

  it('leaves the date empty when the history is down or never answers', async () => {
    expect((await read([ROW], {})).positions[0]).toMatchObject({ buyPrice: 140, buyDate: null });
    vi.useFakeTimers();
    const slow = read([ROW], { year: () => new Promise<Response>(() => {}) });
    await vi.advanceTimersByTimeAsync(4100);
    expect((await slow).positions[0]).toMatchObject({ buyPrice: 140, buyDate: null });
  });

  it('stays under 50 requests with 25 tickers, whatever fails', async () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ ...ROW, ticker: `T${String.fromCharCode(65 + i)}`, buyPrice: null, pnlPercent: '+300%', currency: 'EUR' }));
    const printed = rows.map((r) => ({ ...r, buyPrice: 40 }));
    for (const [list, feeds] of [[rows, {}], [rows, { year }], [printed, { year }], [printed, { year, fx: () => Response.json({ base: 'EUR', date: '2026-12-24', rates: { USD: 1.25 } }) }]] as [object[], Feeds][]) {
      clearRateLimit();
      clearMemoryCache();
      expect((await read(list, feeds)).urls.length).toBeLessThanOrEqual(49); // one is left for a second try at Gemini
    }
  });
});
