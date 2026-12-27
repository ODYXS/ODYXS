// Proves the browser side of Add position from a screenshot: what is sent and the fixed failure texts, empty values staying empty, the "Check" marks,
// and the two traps (another currency, another market) that must not be saved silently. Run: npx vitest run tests/screenshot-math.test.ts
import { describe, expect, it, vi } from 'vitest';
import { checkRow, currencyClash, fileProblem, formOf, NOTHING_READ, readScreenshot, rowOf, toCheck } from '../src/features/dashboard/screenshotMath';
import type { ScreenshotPosition } from '../src/lib/apiTypes';

const NOW = new Date(2026, 11, 27, 12);
const P: ScreenshotPosition = { ticker: 'NVDA', name: 'NVIDIA', market: 'US', quantity: 2, amount: null, buyPrice: 120.5, currency: 'USD', buyDate: '2026-03-04', fees: null, check: ['quantity'] };
const image = new Blob(['x'], { type: 'image/jpeg' });
const never = new AbortController().signal;
const read = (reply: Response | Error, token: string | null = 'a.b.c') => {
  const send = vi.fn(async () => { if (reply instanceof Error) throw reply; return reply; });
  return { send, result: readScreenshot(image, async () => token, never, send as unknown as typeof fetch) };
};

describe('the request', () => {
  it('sends the image with the session token, and nothing when signed out', async () => {
    const ok = read(Response.json({ positions: [P] }));
    expect(await ok.result).toEqual({ ok: true, positions: [P] });
    expect(ok.send).toHaveBeenCalledWith('/api/positions/parse-screenshot', expect.objectContaining({ method: 'POST', body: image, headers: expect.objectContaining({ 'Content-Type': 'image/jpeg', Authorization: 'Bearer a.b.c' }) }));
    const out = read(Response.json({ positions: [P] }), null);
    expect(await out.result).toMatchObject({ ok: false });
    expect(out.send).not.toHaveBeenCalled();
  });

  it('never shows the server its own words, and says so when nothing was found', async () => {
    for (const status of [400, 401, 413, 415, 429, 500, 502, 503]) expect(JSON.stringify(await read(Response.json({ error: 'sekret' }, { status })).result)).not.toContain('sekret');
    expect(await read(Response.json({ positions: [] })).result).toEqual({ ok: false, message: NOTHING_READ });
    expect(await read(Response.json({})).result).toMatchObject({ ok: false });
    expect(await read(new TypeError('sekret')).result).toEqual({ ok: false, message: 'Could not reach the server. Check your connection.' });
  });

  it('checks the file first', () => {
    expect(fileProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(fileProblem({ type: 'image/heic', size: 1000 })).toMatch(/PNG/);
    expect(fileProblem({ type: 'image/png', size: 9e6 })).toMatch(/8 MB/);
  });
});

describe('the form', () => {
  it('leaves what was not read empty, the buy date too, and puts the name where a ticker can be searched', () => {
    expect(formOf({ ...P, ticker: null, quantity: null, buyPrice: null, buyDate: null })).toEqual({ ticker: 'NVIDIA', mode: 'shares', quantity: '', amount: '', price: '', fees: '', date: '' });
    expect(formOf({ ...P, quantity: null, amount: 500 })).toMatchObject({ mode: 'amount', amount: '500', quantity: '' });
  });

  it('marks an uncertain field until it is edited', () => {
    expect(toCheck(P, 'quantity', '2')).toBe(true);
    expect(toCheck(P, 'quantity', '3')).toBe(false);
    expect(toCheck(P, 'price', '120.5')).toBe(false);
    expect(toCheck(null, 'quantity', '2')).toBe(false);
  });

  it('speaks up while a figure read in another currency is still there', () => {
    const eur = { ...P, currency: 'EUR', fees: 1 };
    expect(currencyClash(eur, { price: '120.5' }, 'USD')).toContain('EUR');
    expect(currencyClash(eur, { price: '130', fees: '1' }, 'USD')).toContain('USD');
    expect(currencyClash(eur, { price: '130', fees: '' }, 'USD')).toBeNull();
    expect(currencyClash(eur, { price: '120.5' }, 'EUR')).toBeNull();
    expect(currencyClash({ ...eur, currency: null }, { price: '120.5' }, 'USD')).toBeNull();
  });
});

describe('a row of the checklist', () => {
  const check = (p: ScreenshotPosition, over = {}) => checkRow(p, { ...rowOf(p), ...over }, true, NOW);
  it('is ready only when complete and on the market shown', () => {
    expect(check(P)).toMatchObject({ ok: true, value: { ticker: 'NVDA', region: 'US', quantity: 2, buy_price: 120.5, currency: 'USD' } });
    expect(check({ ...P, buyDate: null, ticker: null })).toMatchObject({ ok: false, errors: { ticker: expect.any(String), buy_date: expect.any(String) } });
    const mc = { ...P, ticker: 'MC', market: 'EU' as const, currency: 'EUR' };
    expect(check(mc)).toMatchObject({ ok: false, errors: { ticker: expect.stringContaining('European') } });
    expect(check(mc, { ticker: 'MC.PA' })).toMatchObject({ ok: true, value: { ticker: 'MC.PA', currency: 'EUR' } });
  });

  it('works the shares out of an amount only when the price was read too', () => {
    expect(rowOf({ ...P, quantity: null, amount: 241 }).quantity).toBe('2');
    expect(rowOf({ ...P, quantity: null, amount: 241, buyPrice: null }).quantity).toBe('');
  });
});
