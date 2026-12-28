// The Ask AI and search bar's rows, ranking, keys and paths. Run: npx vitest run tests/quick-jump.test.ts
import { describe, expect, it } from 'vitest';
import { closeOverlay, getOverlay, openOverlay } from '../src/features/dock/overlayStore';
import { closeQuickJump, dismissQuickJump, onQuickJumpOpen, openQuickJump } from '../src/features/search/quickJumpStore';
import { isJumpKey, isQuestion, jumpItems, jumpKey, jumpRuns, sectionPath, typedTicker } from '../src/features/search/searchMath';

const base = { held: ['AAPL', 'MC.PA', 'AAPL'], watched: ['NVDA', 'AAPL'], names: { AAPL: 'Apple Inc.', 'MC.PA': 'LVMH Moet Hennessy', NVDA: 'NVIDIA' }, found: [], member: true, canQueue: true, searching: false };
const titles = (query: string, extra: Partial<Parameters<typeof jumpItems>[0]> = {}) => jumpItems({ ...base, ...extra, query }).map((i) => i.title);

describe('jump results', () => {
  const actions = (t: string) => [`Open ${t} Deep-Dive`, `Queue ${t} in Buy Next`, `+ Add ${t} position`, `Ask AI about ${t}`];
  const found = [{ symbol: 'NVDA', name: 'NVIDIA', exchange: 'NASDAQ', type: 'Equity' as const, region: 'US' as const }, { symbol: 'NVO', name: 'Novo', exchange: 'NYSE', type: 'Equity' as const, region: 'US' as const }];

  it('lists holdings, then watchlist, then sections and starter questions at rest, each ticker once', () => {
    expect(titles('').slice(0, 9)).toEqual(['AAPL', 'MC.PA', 'NVDA', 'Overview', 'Holdings', 'My Plan', 'Watchlist', 'Daily Brief', 'Earnings']);
    expect(jumpItems({ ...base, query: '' }).slice(9).map((i) => i.meta)).toEqual(['Ask AI', 'Ask AI', 'Ask AI']);
  });
  it('hides the signed-in dashboard tabs when signed out', () => {
    const rest = titles('', { held: [], watched: [], member: false });
    expect(rest.slice(0, 3)).toEqual(['Overview', 'Daily Brief', 'Earnings']);
    expect(titles('plan', { member: false })).not.toContain('My Plan');
    expect(titles('watchlist', { member: false })).not.toContain('Watchlist');
  });
  it('gives the best ticker its four actions, then Ask AI with the typed text last', () => {
    expect(titles('nvda')).toEqual([...actions('NVDA'), 'Ask AI']);
    expect(titles('apple').slice(0, 4)).toEqual(actions('AAPL'));
  });
  it('offers only what works signed out, or without the Buy Next list', () => {
    expect(titles('nvda', { held: [], watched: [], member: false, found })).toEqual(['Open NVDA Deep-Dive', 'Ask AI about NVDA', 'NVO', 'Ask AI']);
    expect(titles('nvda', { canQueue: false }).slice(0, 3)).toEqual(['Open NVDA Deep-Dive', '+ Add NVDA position', 'Ask AI about NVDA']);
  });
  it('ranks exact, then prefix, then word, then substring', () => {
    expect(titles('plan')[0]).toBe('My Plan');
    expect(titles('a', { held: ['XAX', 'AAPL'], watched: [], names: {} })[0]).toBe('Open AAPL Deep-Dive');
    // a symbol typed in full beats a page that only contains the letters
    expect(titles('ai', { held: [], watched: [], found: [{ ...found[0], symbol: 'AI', name: 'C3.ai' }] }).slice(0, 4)).toEqual(actions('AI'));
  });
  it('appends stock search results without repeating a listed ticker', () => {
    expect(titles('nv', { found })).toEqual([...actions('NVDA'), 'NVO']); // two letters: too short to ask
  });
  it('still offers the typed ticker and Ask AI when the stock search has failed', () => {
    expect(titles('nvo', { failed: true })).toEqual([...actions('NVO'), 'Ask AI']);
    expect(titles('nvo', { failed: true, member: false })).toEqual(['Open NVO Deep-Dive', 'Ask AI about NVO', 'Ask AI']);
    expect(jumpItems({ ...base, query: 'mc.pa', failed: true }).filter((i) => i.title === 'MC.PA')).toEqual([]); // held: already listed with its actions
    expect(titles('nvda', { failed: true })).toEqual([...actions('NVDA'), 'Ask AI']);
    expect(titles('plan', { failed: true })[0]).toBe('My Plan'); // what is known here comes first
    expect(titles('air liquide', { failed: true })).toEqual(['Ask AI']);
    expect(titles('nvo')).toEqual(['Ask AI']); // no guess while the search works
  });
  it('heads each run of rows with its group, keeping the order', () => {
    const runs = (query: string, extra: Partial<Parameters<typeof jumpItems>[0]> = {}) => jumpRuns(jumpItems({ ...base, ...extra, query })).map((r) => [r.group, r.start, r.items.length]);
    expect(runs('')).toEqual([['Your tickers', 0, 3], ['Pages', 3, 6], ['Ask AI', 9, 3]]);
    // the best ticker's actions stay under its own group; a result not held or watched goes under the search's
    expect(runs('nv', { found })).toEqual([['Your tickers', 0, 4], ['Search results', 4, 1]]);
    expect(runs('nvo', { failed: true })).toEqual([['Search results', 0, 4], ['Ask AI', 4, 1]]);
    const items = jumpItems({ ...base, query: 'nvda', found });
    expect(jumpRuns(items).flatMap((r) => r.items)).toEqual(items);
  });
  it('knows what reads like a ticker', () => {
    for (const [q, t] of [['nvda', 'NVDA'], [' brk-b ', 'BRK-B'], ['mc.pa', 'MC.PA'], ['V', 'V']]) expect(typedTicker(q!), q).toBe(t);
    for (const q of ['', 'liquide', 'air liquide', 'vod.l', '1234', 'nvda?']) expect(typedTicker(q), q).toBeNull();
  });
  it('asks a question on Enter, and leaves a ticker search alone while it is still out', () => {
    const [first] = jumpItems({ ...base, query: 'why do rates move stocks?' });
    expect(first).toMatchObject({ title: 'Ask AI', ask: 'why do rates move stocks?' });
    expect(titles('NVO', { searching: true })).toEqual([]);
    expect(titles('NVO')).toEqual(['Ask AI']);
    expect(titles('hi')).not.toContain('Ask AI'); // under the three characters the server takes
    for (const q of ['What is NVDA', 'is it cheap', 'nvda?', 'tell me about rates', 'one two three four five six']) expect(isQuestion(q), q).toBe(true);
    for (const q of ['NVDA', 'Air Liquide', 'Bank of New York', 'what', 'isrg']) expect(isQuestion(q), q).toBe(false);
  });
});

describe('the bar store', () => {
  it('gives the focus back to the opener when the reader closes it, not on a plain close', () => {
    let focused = 0;
    const opener = { isConnected: true, focus: () => void focused++ } as unknown as HTMLElement;
    openQuickJump(opener);
    closeQuickJump();
    expect(focused).toBe(0);
    openQuickJump(opener, 'What is moving NVDA?');
    dismissQuickJump();
    expect(focused).toBe(1);
  });
});

describe('one overlay at a time', () => {
  it('swaps the bar with the Account sheet or the Tools, either way, at once', () => {
    openOverlay('account');
    openQuickJump(null);
    expect(getOverlay()).toBeNull();
    let open = 0;
    const off = onQuickJumpOpen(() => void open++);
    openOverlay('tools'); // closes the bar
    expect(getOverlay()).toBe('tools');
    expect(open).toBe(0);
    off();
    closeOverlay();
  });
});

describe('jump keys', () => {
  it('moves, wraps and picks; leaves Escape and Tab to the dialog', () => {
    // the list is drawn bottom up: up goes to the next row
    expect(jumpKey(0, 'ArrowUp', 3)).toMatchObject({ active: 1, consume: true });
    expect(jumpKey(2, 'ArrowUp', 3).active).toBe(0);
    expect(jumpKey(0, 'ArrowDown', 3).active).toBe(2);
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
    expect(sectionPath('plan', '/legal')).toBe('/dashboard?tab=plan');
    expect(sectionPath('earnings', '/dev/dashboard')).toBe('/dev/newsletter');
  });
});
