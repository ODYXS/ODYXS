// Proves the browser side of Add position from a screenshot: what is sent and the fixed failure texts, empty values staying empty, the "Check" marks,
// and the two traps (another currency, another market) that must not be saved silently. Run: npx vitest run tests/screenshot-math.test.ts
import { describe, expect, it, vi } from 'vitest';
import { checkRow, currencyClash, dateNote, estimateNote, fileProblem, formOf, NOTHING_READ, readScreenshot, rowOf, toCheck } from '../src/features/dashboard/screenshotMath';
import type { ScreenshotPosition } from '../src/lib/apiTypes';

const NOW = new Date(2026, 11, 27, 12);
const P: ScreenshotPosition = { ticker: 'NVDA', name: 'NVIDIA', market: 'US', quantity: 2, amount: null, buyPrice: 120.5, currency: 'USD', buyDate: '2026-03-04', fees: null, check: ['quantity'], derived: null, inferred: null };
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

describe('an estimated buy price', () => {
  const est: ScreenshotPosition = { ...P, buyPrice: 209.4283, currency: 'EUR', derived: { source: 'derived_from_price_and_pct', currency: 'USD', currentPrice: 132.61, pnlPercent: -36.68 } };
  it('says what it comes from until it is edited, with no figure while amounts are hidden', () => {
    expect(estimateNote(est, '209.4283', false)).toBe('Estimated from $132.61 current price and -36.68% P&L. Edit if needed.');
    expect(estimateNote(est, '210', false)).toBeNull();
    expect(estimateNote(P, '120.5', false)).toBeNull();
    expect(estimateNote({ ...est, derived: { source: 'derived_from_live_quote', currency: 'USD', currentPrice: 132.61, pnlPercent: -36.68, accountCurrency: 'EUR' } }, '209.4283', false))
      .toBe('Estimated from $132.61 live NVDA price and -36.68% P&L, which includes EUR exchange moves. Edit if needed.');
    const value: ScreenshotPosition = { ...est, derived: { source: 'derived_from_value_and_pnl', currency: 'EUR', currentValue: 114.2, pnlAmount: -9.22 } };
    expect(estimateNote(value, '209.4283', false)).toBe('Estimated from €114.20 current value and -€9.22 P&L. Edit if needed.');
    for (const p of [est, value]) expect(estimateNote(p, '209.4283', true)).not.toMatch(/\d/);
  });

  it('is held against its own currency, not the one of the other amounts', () => {
    expect(currencyClash(est, { price: '209.4283' }, 'USD')).toBeNull();
    expect(currencyClash(est, { price: '209.4283' }, 'EUR')).toContain('estimated in USD');
    expect(currencyClash({ ...est, fees: 1 }, { price: '209.4283', fees: '1' }, 'USD')).toContain('EUR');
  });
});

describe('an estimated buy date', () => {
  const at = (inferred: ScreenshotPosition['inferred']): ScreenshotPosition => ({ ...P, buyDate: '2026-11-18', inferred });
  it('is always called estimated, and says only what is true of the way it was found', () => {
    const base = { price: 141.83, currency: 'USD' };
    expect(dateNote(at({ ...base, match: 'traded' }), false)).toBe('Estimated date: 18 Nov 2026, last time NVDA traded near $141.83. Edit if needed.');
    expect(dateNote(at({ ...base, match: 'crossed' }), false)).toBe('Estimated date: 18 Nov 2026, last time NVDA jumped past $141.83 overnight. Edit if needed.');
    expect(dateNote(at({ ...base, match: 'closest' }), false)).toBe('Estimated date: 18 Nov 2026, NVDA did not trade at $141.83 in the last 5 years, this is the closest day. Edit if needed.');
    expect(dateNote(at({ ...base, match: 'traded', convertedFrom: 'EUR' }), false)).toContain('near $141.83 (converted from EUR at the latest rate)');
    for (const match of ['traded', 'crossed', 'closest'] as const) expect(dateNote(at({ ...base, match }), true)).not.toContain('141');
    expect(dateNote(P, false)).toBeNull(); // a printed date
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
