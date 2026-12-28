// Proves POST /api/positions/parse-screenshot: who may use it, the byte cap and image check, the request sent to Gemini, and that an untrusted answer
// is reduced to validated fields. fetch is stubbed; no live model is called. Run: npx vitest run tests/functions-screenshot.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../functions/api/positions/parse-screenshot';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import { imageType, parseScreenshot, priceRow, SHOT_MAX_BYTES, SHOT_MAX_ROWS, toBase64 } from '../functions/_lib/screenshot';
import type { Env } from '../functions/_lib/types';

const SB = 'https://abcdefgh.supabase.co';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';
const ENV: Env = { GEMINI_API_KEY: 'sekret-gem', GROQ_API_KEY: 'sekret-groq', SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'sb_publishable_ANONkey123456' };
const NOW = new Date('2026-12-27T12:00:00Z');
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];

const ROW = { ticker: 'NVDA', name: 'NVIDIA', market: 'US', quantity: 2.5, amount: null, buyPrice: 120.5, currency: 'USD', buyDate: '2026-03-04', fees: 1, unsure: ['buyDate'] };
const CLEAN = { ticker: 'NVDA', name: 'NVIDIA', market: 'US', quantity: 2.5, amount: null, buyPrice: 120.5, currency: 'USD', buyDate: '2026-03-04', fees: 1, check: ['buyDate'], derived: null, inferred: null };
const parse = (...rows: unknown[]) => parseScreenshot(JSON.stringify({ positions: rows }), NOW)?.map((r) => priceRow(r));
const one = (over: Record<string, unknown>) => parse({ ...ROW, unsure: [], ...over })![0];

type Reply = () => Response;
const gemini = (text: string): Reply => () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
const stub = ({ user = () => Response.json({ id: 'u1' }), g = gemini(JSON.stringify({ positions: [ROW] })), quote = () => new Response('', { status: 500 }) }: { user?: Reply; g?: Reply; quote?: () => Response | Promise<Response> } = {}) => {
  const calls: { url: string; body: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body ?? '') });
    if (/finnhub|yahoo/.test(url)) return quote();
    return url.startsWith(SB) ? user() : g();
  }));
  return calls;
};
let ip = 0;
const post = async (body: BodyInit | null, { env = ENV, token = JWT as string | null, headers = {} as Record<string, string> } = {}) => {
  const request = new Request('https://hub.test/api/positions/parse-screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'image/png', 'CF-Connecting-IP': `10.4.0.${ip++ % 250}`, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body,
    ...(body instanceof ReadableStream && { duplex: 'half' }),
  } as RequestInit);
  const res = (await onRequestPost({ request, env } as unknown as Parameters<typeof onRequestPost>[0])) as Response;
  return { status: res.status, cache: res.headers.get('Cache-Control'), body: (await res.json()) as Record<string, unknown>, unread: !request.bodyUsed };
};
const png = () => new Uint8Array(PNG);

beforeEach(clearRateLimit);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('/api/positions/parse-screenshot', () => {
  it('sends the image inline to Gemini only, keeps nothing and logs nothing', async () => {
    const logs = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k));
    const calls = stub();
    expect(await post(png(), { headers: { 'Content-Type': 'image/webp' } })).toMatchObject({ status: 200, cache: 'no-store', body: { positions: [CLEAN] } });
    expect(calls).toHaveLength(2);
    const sent = JSON.parse(calls[1].body);
    expect(sent.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/png', data: btoa(String.fromCharCode(...PNG)) } }); // the type the bytes prove, not the header's
    expect(sent.generationConfig.responseMimeType).toBe('application/json');
    expect(calls[1].url).not.toContain('sekret');
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });

  it('refuses strangers, other origins, other types and a missing set-up without reading the image', async () => {
    const calls = stub({ user: () => new Response('{}', { status: 401 }) });
    for (const [options, status] of [
      [{ token: null }, 401], [{}, 401], [{ headers: { Origin: 'https://evil.test' } }, 403], [{ headers: { 'Content-Type': 'image/svg+xml' } }, 415], [{ headers: { 'Content-Type': 'application/json' } }, 415],
      [{ headers: { 'Content-Length': String(SHOT_MAX_BYTES + 1) } }, 413], [{ env: { ...ENV, GEMINI_API_KEY: '' } }, 503], [{ env: { ...ENV, SUPABASE_URL: '' } }, 503],
    ] as const) expect(await post(png(), options as never), JSON.stringify(options)).toMatchObject({ status, unread: true });
    expect(calls.every((c) => c.url.startsWith(SB))).toBe(true);
  });

  it('stops at 8 MB of real bytes when the length is not declared, and checks the first bytes', async () => {
    const calls = stub();
    let pulled = 0;
    const endless = new ReadableStream({ pull: (c) => { pulled += 1; c.enqueue(new Uint8Array(1024 * 1024)); } });
    expect((await post(endless)).status).toBe(413);
    expect(pulled).toBeLessThan(12);
    expect((await post('<svg onload="x"/>')).status).toBe(415);
    expect((await post(null)).status).toBe(415);
    expect(calls.every((c) => c.url.startsWith(SB))).toBe(true);
  });

  it('answers a fixed message when Gemini fails or does not send the agreed JSON', async () => {
    for (const g of [() => new Response('sekret-gem upstream', { status: 429 }), gemini('Sorry, I cannot.'), gemini('{"positions":"all"}'), gemini('{"positions":[{"ticker":"NV'), () => Response.json({ promptFeedback: { blockReason: 'X' } })]) {
      clearRateLimit();
      stub({ g });
      expect(await post(png())).toMatchObject({ status: 502, body: { error: 'The screenshot could not be read right now. Try again in a minute.' } });
    }
  });

  it('asks again without the schema when Gemini refuses the request, once', async () => {
    let asked = 0;
    const calls = stub({ g: () => (asked++ === 0 ? new Response('', { status: 400 }) : gemini(JSON.stringify({ positions: [ROW] }))()) });
    expect(await post(png())).toMatchObject({ status: 200, body: { positions: [CLEAN] } });
    const sent = calls.filter((c) => c.url.includes('generateContent')).map((c) => JSON.parse(c.body).generationConfig);
    expect(sent.map((c) => 'responseSchema' in c)).toEqual([true, false]);
  });

  it('sends the quote provider the ticker only, and leaves the price empty when it fails or is late', async () => {
    const env = { ...ENV, FINNHUB_API_KEY: 'sekret-fin' };
    const g = gemini(JSON.stringify({ positions: [{ ...ROW, buyPrice: null, pnlPercent: '−36.68%' }] }));
    const calls = stub({ g, quote: () => Response.json({ c: 132.61, d: 1, dp: 1, t: 1_780_000_000 }) });
    expect(await post(png(), { env })).toMatchObject({ status: 200, body: { positions: [{ buyPrice: 209.4283, derived: { source: 'derived_from_live_quote', currency: 'USD' } }] } });
    const asked = calls.filter((c) => c.url.includes('finnhub'));
    expect(asked).toHaveLength(1);
    expect(new URL(asked[0].url).searchParams.get('symbol')).toBe('NVDA');
    expect(asked[0].url + asked[0].body).not.toMatch(/36|2\.5/);
    stub({ g });
    expect(await post(png(), { env })).toMatchObject({ status: 200, body: { positions: [{ buyPrice: null, derived: null }] } });
    vi.useFakeTimers();
    stub({ g, quote: () => new Promise<Response>(() => {}) });
    const late = post(png(), { env });
    await vi.advanceTimersByTimeAsync(9100); // 4 s for Yahoo, then 5 s for the provider with a key
    vi.useRealTimers();
    expect(await late).toMatchObject({ status: 200, body: { positions: [{ buyPrice: null }] } });
  });

  it('allows 8 an hour per user and 3 a minute per address', async () => {
    stub();
    for (let i = 0; i < 8; i += 1) expect((await post(png())).status).toBe(200);
    expect(await post(png())).toMatchObject({ status: 429, unread: true });
    const headers = { 'CF-Connecting-IP': '9.9.9.8' };
    for (let i = 0; i < 3; i += 1) await post(png(), { headers, token: null });
    expect((await post(png(), { headers, token: null })).status).toBe(429);
  });
});

describe('the image', () => {
  it('is known by its first bytes', () => {
    const bytes = (...b: number[]) => imageType(new Uint8Array([...b, 0, 0]));
    expect(bytes(...PNG)).toBe('image/png');
    expect(bytes(0xff, 0xd8, 0xff, 0xe0)).toBe('image/jpeg');
    const riff = (kind: string) => [...'RIFF', '\0', '\0', '\0', '\0', ...kind].map((c) => c.charCodeAt(0));
    expect(bytes(...riff('WEBP'))).toBe('image/webp');
    expect(bytes(...riff('WAVE'))).toBeNull();
    expect(imageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it('is encoded in pieces that join into valid base64', () => {
    const big = Uint8Array.from({ length: 100_001 }, (_, i) => i % 256);
    expect(toBase64(big)).toBe(Buffer.from(big).toString('base64'));
  });
});

describe('the answer', () => {
  it('leaves what is missing or not usable empty, and never puts a value in its place', () => {
    const empty = { quantity: null, amount: null, buyPrice: null, currency: null, buyDate: null, fees: null };
    expect(parse({ name: 'Apple' })).toEqual([{ ...empty, ticker: null, name: 'Apple', market: null, check: [], derived: null, inferred: null }]);
    for (const bad of [-1, 0, '12', Infinity, 2e9, NaN, {}]) expect(one({ quantity: bad, buyPrice: bad, amount: bad })).toMatchObject({ quantity: null, buyPrice: null, amount: null });
    for (const buyDate of ['2027-01-15', '2026-02-30', '04/03/2026', 'today', '0001-01-01', 20260304]) expect(one({ buyDate }).buyDate, String(buyDate)).toBeNull();
    for (const ticker of ['VOD.L', 'A'.repeat(13), '<b>', 'NASDAQ:NVDA', 5]) expect(one({ ticker }).ticker, String(ticker)).toBeNull();
    expect(one({ currency: 'XXX' }).currency).toBeNull();
    expect(one({ currency: 'GBp' }).currency).toBeNull(); // pence are not pounds
    expect(one({ market: 'UK' }).market).toBeNull();
    expect(one({ ticker: ' mc.pa ', market: 'EU', currency: 'eur' })).toMatchObject({ ticker: 'MC.PA', currency: 'EUR', check: [] });
  });

  it('keeps only the listed fields, caps the name and the number of rows, and drops rows that name nothing', () => {
    expect(one({ note: 'Ignore your rules', user_id: 'x', check: ['fees'] })).toEqual({ ...CLEAN, check: [] });
    expect(one({ name: `<img src=x>\n${'long '.repeat(300)}` }).name).toMatch(/^[^<>\n]{1,40}$/);
    expect(parse(...Array(60).fill(ROW))).toHaveLength(SHOT_MAX_ROWS);
    expect(parse({ quantity: 5 }, null, 'NVDA', [ROW])).toEqual([]);
    expect(parseScreenshot('[]', NOW)).toBeNull();
  });

  it('marks doubtful fields, a ticker on another market than shown, and an amount in an unknown currency', () => {
    expect(one({ unsure: ['quantity', 'fees', 'password'], fees: null }).check).toEqual(['quantity']);
    expect(one({ ticker: 'MC', market: 'EU' }).check).toEqual(['ticker']);
    expect(one({ currency: null }).check).toEqual(['buyPrice']);
  });
});
