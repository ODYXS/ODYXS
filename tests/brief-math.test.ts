// Daily Brief pure helpers: the tolerant read of /api/brief, and the match of stories to the user's tickers and company names (short tickers and
// word-like tickers must not match ordinary words).
import { describe, expect, it } from 'vitest';
import type { BriefStory } from '../src/lib/apiTypes';
import { cleanBrief, clockTime, matchStories, shortName } from '../src/features/newsletter/briefMath';
import type { Holding } from '../src/features/newsletter/briefMath';

const story = (headline: string, what = '', tickers: string[] = []): BriefStory => ({ id: headline, group: 'markets', headline, what, why: 'All in all, NOW is a time to watch T and AAPL.', tickers, sources: [] });
const hits = (text: string, holding: Holding) => matchStories([story(text)], [holding]).length > 0;

describe('matchStories', () => {
  it('matches the tickers the story is tagged with, whatever the dot or dash', () => {
    const stories = [story('Quiet day'), story('Chips rally', '', ['NVDA']), story('Insurer results', '', ['BRK-B'])];
    expect(matchStories(stories, [{ ticker: 'nvda' }, { ticker: 'BRK.B' }])).toEqual([
      { story: stories[1], index: 1, tickers: ['NVDA'] },
      { story: stories[2], index: 2, tickers: ['BRK.B'] },
    ]);
    expect(matchStories(stories, [])).toEqual([]);
  });

  it('matches a written ticker of three capitals or more, on word boundaries only', () => {
    expect(hits('TSLA slides after deliveries', { ticker: 'TSLA' })).toBe(true);
    expect(hits('Funds added to (SPCX).', { ticker: 'SPCX' })).toBe(true);
    expect(hits('XTSLAX is not it', { ticker: 'TSLA' })).toBe(false);
    expect(hits('tsla in lower case', { ticker: 'TSLA' })).toBe(false);
    expect(hits('ASML orders rise', { ticker: 'ASML.AS' })).toBe(true);
  });

  it('never matches ordinary words with a short or word-like ticker, but takes a $ sign', () => {
    for (const ticker of ['T', 'A', 'C', 'ON', 'IT', 'ALL', 'NOW', 'AI', 'CEO', 'MC.PA']) {
      expect(hits('A CEO said ALL banks ON Wall Street are NOW using AI. IT is at T+1, class C, MC.', { ticker }), ticker).toBe(false);
    }
    expect(hits('Traders pile into $T and more', { ticker: 'T' })).toBe(true);
    expect(hits('$TSLA jumps', { ticker: 'T' })).toBe(false);
  });

  it('matches the company name as a headline writes it, never a lower-case common word', () => {
    expect(hits('Tesla misses deliveries', { ticker: 'TSLA', name: 'Tesla, Inc.' })).toBe(true);
    expect(hits('Nvidia lifts its forecast', { ticker: 'NVDA', name: 'NVIDIA Corporation' })).toBe(true);
    expect(hits('Coca-Cola raises its dividend', { ticker: 'KO', name: 'The Coca-Cola Company' })).toBe(true);
    expect(hits('Officials miss the inflation target', { ticker: 'TGT', name: 'Target Corporation' })).toBe(false);
    expect(hits('Applesauce prices rise', { ticker: 'AAPL', name: 'Apple Inc.' })).toBe(false);
  });

  it('reads headline and what, not the general "why" line, and lists each ticker once', () => {
    expect(matchStories([story('Markets close higher')], [{ ticker: 'AAPL' }])).toEqual([]);
    expect(matchStories([story('Phones', 'Apple said sales rose.', ['AAPL'])], [{ ticker: 'AAPL', name: 'Apple Inc.' }, { ticker: 'AAPL' }])[0]!.tickers).toEqual(['AAPL']);
  });

  it('shortens a registered name to the headline form', () => {
    expect(['Amazon.com, Inc.', 'Merck & Co., Inc.', 'ASML Holding N.V.', 'Eli Lilly and Company', 'Meta Platforms, Inc.'].map(shortName)).toEqual(['Amazon', 'Merck', 'ASML', 'Eli Lilly', 'Meta']);
  });
});

describe('cleanBrief', () => {
  const ok = { generatedAt: '2026-12-26T09:05:00Z', windowHours: 24, mode: 'rules', takeaways: ['One', 2, ''], stories: [], raw: [] };

  it('keeps a well formed brief and drops what is malformed inside it', () => {
    const brief = cleanBrief({
      ...ok,
      stories: [null, { id: '1', group: 'macro', headline: 'H', what: 'W', why: 'Y', tickers: ['NVDA', 3], sources: [{ name: 'ECB', url: 'https://x.test' }, { url: 'x' }] }, { id: '2', group: 'sport', headline: 'H' }],
      raw: [{ title: 'T', url: 'u', source: 'ECB', publishedAt: 'p' }, {}],
    });
    expect(brief?.takeaways).toEqual(['One']);
    expect(brief?.stories).toEqual([{ id: '1', group: 'macro', headline: 'H', what: 'W', why: 'Y', tickers: ['NVDA'], sources: [{ name: 'ECB', url: 'https://x.test' }] }]);
    expect(brief?.raw).toHaveLength(1);
  });

  it('reads the bot brief modes: the formatter only when known, the direct text only in direct mode', () => {
    expect(cleanBrief({ ...ok, mode: 'editorial', formatter: 'gemini', direct: 'x' })).toEqual({ ...ok, mode: 'editorial', formatter: 'gemini', takeaways: ['One'] });
    expect(cleanBrief({ ...ok, mode: 'ai', formatter: 'someone' })).not.toHaveProperty('formatter');
    expect(cleanBrief({ ...ok, mode: 'direct', takeaways: [], direct: ' **Fed** holds ' })).toMatchObject({ mode: 'direct', direct: '**Fed** holds', takeaways: [] });
    expect(cleanBrief({ ...ok, mode: 'direct' })).toBeNull();
  });

  it('refuses a body that is not a brief', () => {
    for (const bad of [null, {}, 'x', { ...ok, mode: 'other' }, { ...ok, stories: null }]) expect(cleanBrief(bad)).toBeNull();
  });

  it('writes the time of an update, and nothing for an unreadable one', () => {
    expect(clockTime(ok.generatedAt)).toMatch(/^\d{2}:05$/);
    expect(clockTime('soon')).toBe('');
  });
});
