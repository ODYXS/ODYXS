// The quick jump's ranking, keys and paths. Run: npx vitest run tests/quick-jump.test.ts
import { describe, expect, it } from 'vitest';
import { isJumpKey, jumpItems, jumpKey, sectionPath } from '../src/features/search/searchMath';

const base = { held: ['AAPL', 'MC.PA', 'AAPL'], watched: ['NVDA', 'AAPL'], names: { AAPL: 'Apple Inc.', 'MC.PA': 'LVMH Moet Hennessy', NVDA: 'NVIDIA' }, found: [] };
const titles = (query: string, extra: Partial<Parameters<typeof jumpItems>[0]> = {}) => jumpItems({ ...base, ...extra, query }).map((i) => i.title);

describe('jump results', () => {
  it('lists holdings, then watchlist, then sections at rest, each ticker once', () => {
    expect(titles('')).toEqual(['AAPL', 'MC.PA', 'NVDA', 'Overview', 'Holdings', 'My Plan', 'Watchlist', 'Daily Brief', 'Earnings', 'Savings']);
  });
  it('ranks exact, then prefix, then word, then substring, and finds names', () => {
    expect(titles('nvda')).toEqual(['NVDA']);
    expect(titles('apple')).toEqual(['AAPL']);
    expect(titles('plan')).toEqual(['My Plan']);
    expect(titles('a', { held: ['XAX', 'AAPL'], watched: [], names: {} }).slice(0, 2)).toEqual(['AAPL', 'XAX']);
  });
  it('appends stock search results without repeating a listed ticker', () => {
    const found = [{ symbol: 'NVDA', name: 'NVIDIA', exchange: 'NASDAQ', type: 'Equity' as const, region: 'US' as const }, { symbol: 'NVO', name: 'Novo', exchange: 'NYSE', type: 'Equity' as const, region: 'US' as const }];
    expect(titles('nv', { found })).toEqual(['NVDA', 'NVO']);
  });
});

describe('jump keys', () => {
  it('moves, wraps and picks; leaves Escape and Tab to the dialog', () => {
    expect(jumpKey(0, 'ArrowDown', 3)).toMatchObject({ active: 1, consume: true });
    expect(jumpKey(2, 'ArrowDown', 3).active).toBe(0);
    expect(jumpKey(0, 'ArrowUp', 3).active).toBe(2);
    expect(jumpKey(1, 'Enter', 3)).toMatchObject({ pick: 1, consume: true });
    expect(jumpKey(0, 'Enter', 0).pick).toBeNull();
    expect(jumpKey(1, 'Escape', 3).consume).toBe(false);
    expect(jumpKey(1, 'Tab', 3).consume).toBe(false);
  });
  it('answers Ctrl+K and Cmd+K only', () => {
    const e = { key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(isJumpKey({ ...e, ctrlKey: true })).toBe(true);
    expect(isJumpKey({ ...e, metaKey: true, key: 'K' })).toBe(true);
    expect(isJumpKey(e)).toBe(false);
    expect(isJumpKey({ ...e, ctrlKey: true, shiftKey: true })).toBe(false);
  });
  it('keeps the dev pages on their own dashboard and brief', () => {
    expect(sectionPath('plan', '/savings')).toBe('/dashboard?tab=plan');
    expect(sectionPath('earnings', '/dev/dashboard')).toBe('/dev/newsletter');
  });
});
