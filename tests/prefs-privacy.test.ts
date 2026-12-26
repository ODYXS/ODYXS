// Hidden amounts and remembered choices: a masked amount carries no digit, public prices stay readable, the tab order is address, then
// remembered, then Overview, and nothing is read from or written to storage without consent. Plus the checks of notes, targets and Buy next.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFS_KEY, saveConsent } from '../src/features/cookies/consentStore';
import { publicPrice } from '../src/features/dashboard/dashboardMath';
import { priceWarning } from '../src/features/dashboard/marketCheck';
import { gapFormula, ratioFormula, sumFormula } from '../src/features/dashboard/traceMath';
import { STORAGE_ITEMS } from '../src/features/legal/legalContent';
import { maskMoney } from '../src/lib/currency';
import { NOTE_MAX, targetPriceError, validateBuyNext, validatePosition } from '../src/lib/portfolio';
import { dashTab, parsePrefs, readPrefs, savePref } from '../src/lib/prefs';

describe('masked amounts', () => {
  it('keeps the sign and the currency, and no digit', () => {
    expect(maskMoney(1234.56, 'EUR')).toBe('€•••.••');
    expect(maskMoney(-0.5, 'USD')).toBe('-$•••.••');
    expect(maskMoney(5, 'EUR', true)).toBe('€•••');
    expect(maskMoney(5, 'not a code')).toBe('not a code•••.••'); // never throws: safeMoney would fall back to the digits
  });
  it('leaves only the percentage readable in the formulas', () => {
    const money = (n: number) => maskMoney(n, 'EUR');
    expect(sumFormula([{ name: 'AAPL', amount: 1200 }, { name: 'MSFT', amount: 34 }], money)).toBe('AAPL €•••.•• + MSFT €•••.•• = €•••.••');
    expect(gapFormula('Value', 10, 'Cost', 25, money)).toBe('Value €•••.•• − Cost €•••.•• = -€•••.••');
    expect(ratioFormula(5, 20, money, 'en-US')).toBe('€•••.•• ÷ €•••.•• = +25.00%');
  });
  it('hides the typed price in the price warning, not the public close', () => {
    const input = { symbol: 'AAPL', currency: 'USD', points: [{ t: '2024-03-12', c: 171.48 }], range: '5y' as const, buyDate: '2024-03-12', price: 50 };
    expect(priceWarning({ ...input, hidden: true })).toBe('On 12 Mar 2024 AAPL closed at 171.48 USD. You entered $•••.••. Check the price and date.');
  });
  it('never masks a market price', () => {
    expect(publicPrice(354.07, 'USD')).toMatch(/354[.,]07/);
    expect(publicPrice(3, 'bad code')).toBe('3 bad code');
  });
});

describe('dashTab', () => {
  it('takes the address first, then the remembered tab, then Overview', () => {
    expect(dashTab('plan', 'holdings')).toBe('plan');
    expect(dashTab(null, 'holdings')).toBe('holdings');
    expect(dashTab('nonsense', 'holdings')).toBe('holdings');
    expect(dashTab(null)).toBe('overview');
  });
});

describe('remembered choices', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('drops anything it did not write', () => {
    expect(parsePrefs(JSON.stringify({ tab: 'plan', range: '3m', stockRange: '1d', hidden: true }))).toEqual({ tab: 'plan', range: '3m', stockRange: '1d', hidden: true });
    expect(parsePrefs(JSON.stringify({ tab: 'admin', range: '9y', stockRange: 1, hidden: 'yes', toString: 1, extra: 1 }))).toEqual({});
    for (const raw of [null, '', 'nope', 'null', '[]', '"x"']) expect(parsePrefs(raw)).toEqual({});
  });
  it('is neither read nor written without consent, and is removed when consent is declined', () => {
    saveConsent(false);
    data.set(PREFS_KEY, JSON.stringify({ hidden: true }));
    expect(readPrefs()).toEqual({});
    data.clear();
    savePref('tab', 'plan');
    expect(data.has(PREFS_KEY)).toBe(false);

    saveConsent(true);
    savePref('tab', 'plan');
    savePref('hidden', true);
    expect(readPrefs()).toEqual({ tab: 'plan', hidden: true });

    saveConsent(false);
    expect(data.has(PREFS_KEY)).toBe(false);
  });
  it('is listed on the Legal page as optional', () => {
    expect(STORAGE_ITEMS.find((i) => i.name === PREFS_KEY)?.group).toBe('preferences');
  });
});

describe('new inputs', () => {
  const position = { ticker: 'AAPL', quantity: 1, buy_price: 100, buy_date: '2024-01-02' };
  const note = (n: string | null) => validatePosition({ ...position, note: n });
  it('makes a note one trimmed line of at most 280 characters', () => {
    expect(note('  Long-term\r\n AI \u2028 play  ')).toMatchObject({ ok: true, value: { note: 'Long-term AI play' } });
    expect(note('x'.repeat(NOTE_MAX))).toMatchObject({ ok: true });
    expect(note('x'.repeat(NOTE_MAX + 1))).toMatchObject({ ok: false, errors: { note: expect.stringContaining('280') } });
    for (const blank of ['', '  \n ', null]) expect(note(blank)).toMatchObject({ ok: true, value: { note: null } });
    expect(validatePosition(position)).toMatchObject({ ok: true, value: expect.not.objectContaining({ note: expect.anything() }) });
  });
  it('accepts a target price above 0, or none', () => {
    for (const ok of [null, 0.01, 120]) expect(targetPriceError(ok)).toBeNull();
    for (const bad of [0, -1, NaN, Infinity]) expect(targetPriceError(bad)).not.toBeNull();
  });
  it('checks a Buy next entry', () => {
    expect(validateBuyNext({ ticker: ' cw8.pa ', amount: 150, currency: 'EUR' })).toEqual({ ok: true, value: { ticker: 'CW8.PA', region: 'EU', amount: 150, currency: 'EUR' } });
    expect(validateBuyNext({ ticker: 'NVDA', amount: null, currency: 'USD' })).toEqual({ ok: true, value: { ticker: 'NVDA', region: 'US', amount: null, currency: null } });
    expect(validateBuyNext({ ticker: '??', amount: 0, currency: null })).toMatchObject({ ok: false, errors: { ticker: expect.any(String), amount: expect.any(String), currency: expect.any(String) } });
  });
});
