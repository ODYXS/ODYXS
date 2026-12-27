// A 'direct' brief (the bot's text as written) read into story cards without AI (directMath.ts) and shown by BriefView, on a real sample of the
// bot's format. Run: npx vitest run tests/brief-direct.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Brief } from '../src/lib/apiTypes';
import { BriefView } from '../src/features/newsletter/BriefView';
import { directStories, recapOrder } from '../src/features/newsletter/directMath';
import { recap } from '../src/features/newsletter/briefMath';
import sample from './fixtures/direct-brief-sample.md?raw';

const words = (s: string) => s.split(/\s+/).length;
const view = (direct: string) => {
  const data: Brief = { generatedAt: '2026-12-25T11:08:00Z', windowHours: 24, mode: 'direct', direct, takeaways: [], stories: [], raw: [] };
  return renderToStaticMarkup(<MemoryRouter><BriefView status="ready" data={data} onRefresh={() => {}} now={Date.parse('2026-12-25T13:00:00Z')} /></MemoryRouter>);
};

describe('direct brief cards', () => {
  const stories = directStories(sample);

  it('makes one story per bullet, under the topic of its section, with its own link as the source', () => {
    expect(stories.map((s) => [s.group, s.headline])).toEqual([
      ['markets', 'Nikkei 225 down 0.61%, Topix down 0.37%'],
      ['markets', 'Hang Seng, KOSPI and TAIEX closed'],
      ['markets', 'DAX up 1.41%, Euro Stoxx 50 up 1.36%'],
      ['macro', 'U.S. 10Y Treasury at 5.013%, down 1.5 bps'],
      ['macro', 'Central Banks: Policy paths are diverging into 2027'],
    ]);
    expect(stories.map((s) => s.sources.map((x) => x.name))).toEqual([['edgeconsultancykw.com'], ['news.rthk.hk'], ['reuters.com'], ['morningstar.com'], ['bloomberg.com']]);
  });

  it('takes the summary and the Watch or Impact line from the text, and invents none', () => {
    expect(stories[0]!.what).toMatch(/^Tokyo stocks slipped ~370 points.*60,722\.85\.$/);
    expect([stories[0]!.strip, stories[0]!.why]).toEqual(['Watch', 'Whether chip-equipment names stabilize when U.S. and Taiwanese peers reopen Monday.']);
    expect(stories[1]!.what).toMatch(/^In Seoul, institutions bought 1\.8 trillion won/);
    expect([stories[1]!.strip, stories[1]!.why.slice(0, 33)]).toEqual(['Impact', 'These markets face catch-up risk ']);
    expect(stories[2]!.what).toMatch(/^On Thursday, shares hit a five-week high/);
    expect(stories[3]!.why).toBe('');
    expect(stories[4]!.what).toContain('4.00%\u20134.25% on Dec 9');
    const flat = sample.replace(/\s+/g, ' ').toLowerCase();
    for (const s of stories) for (const line of [s.what, s.why]) expect(flat).toContain(line.toLowerCase());
  });

  it('recaps one story per section in three lines of 15 words at most, with whole numbers', () => {
    const points = recap(recapOrder(stories), 'direct');
    expect(points.map((p) => p.text)).toEqual([stories[0]!.headline, stories[2]!.headline, stories[3]!.headline]);
    for (const p of points) expect(words(`${p.lead}: ${p.text}`)).toBeLessThanOrEqual(15);
    const long = 'Markets rose sharply across every major region on the day with the index adding 1.8 trillion won of value in total for investors.';
    const [first] = directStories(`- ${long}\n- ${long}\n- ${long}`);
    expect(first!.headline.endsWith('\u2026')).toBe(true);
    expect(words(first!.headline)).toBeLessThanOrEqual(12);
    expect(first!.headline).not.toMatch(/\d\u2026/);
    expect(first!.what).toBe(long);
  });

  it('reads other wording: markdown headings, old labels, a source on its own line', () => {
    const [a, b, c] = directStories([
      '## Tech',
      '- **What happened.** Nvidia shares rose 3.1% after it said it would ship more chips. **Why it matters.** It is a large weight in many funds.',
      '  (https://example.com/n)',
      '- Oil: Brent fell 1.2% to $71.40 a barrel, its third drop in a row on rising U.S. stockpiles.',
      '  [Source: Reuters](https://example.com/o)',
      '- Gold hit $4,500 an ounce for the first time, extending a rally that has lifted the metal all year.',
    ].join('\n'));
    expect([a!.group, a!.headline, a!.why, a!.strip, a!.sources.length]).toEqual(['tech', 'Nvidia shares rose 3.1% after it said it would ship more chips', 'It is a large weight in many funds.', 'Impact', 1]);
    expect(a!.what).not.toMatch(/What happened|Why it matters/);
    expect([b!.group, b!.what.endsWith('stockpiles.'), b!.sources.length, c!.why]).toEqual(['tech', true, 1, '']);
  });

  it('gives nothing for text it cannot read as three sound stories', () => {
    expect(directStories('A quiet paragraph with no list at all, only words about markets today.')).toEqual([]);
    expect(directStories('- Nvidia rose\n- Tesla fell\n- Oil slipped\n- Gold rose')).toEqual([]);
    expect(directStories(sample.split('\n').filter((l) => !l.startsWith('\u2022 D') && !l.startsWith('\u2022 C') && !l.startsWith('\u2022 Y')).join('\n'))).toEqual([]);
  });

  it('keeps hostile input as text, with no unsafe link, and stays fast', () => {
    const bad = '- <img src=x onerror=alert(1)> moved markets a great deal today says nobody at all. [x](javascript:alert(1))';
    const html = view(`${bad}\n${bad}\n${bad}`);
    expect(html).toContain('class="bf-story"');
    expect(html).not.toMatch(/<img|href="javascript/i);
    const started = Date.now();
    directStories(['- ' + '('.repeat(5000), '- ' + ' :'.repeat(5000), '- ' + 'A. '.repeat(3000), 'B'.repeat(20000)].join('\n'));
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('shows the cards and the recap, with the whole text behind one disclosure', () => {
    const html = view(sample);
    expect(html.match(/class="bf-story"/g)).toHaveLength(5);
    expect(html).toContain('30-second recap');
    expect(html).toContain('<b>Watch:</b> Whether chip-equipment');
    expect(html).toContain('<summary>Read the full brief</summary>');
    expect(html).toContain('SNAPSHOT (CHRISTMAS DAY)');
    expect(html).toContain('Direct brief');
    expect(html).toContain('without AI');
  });

  it('falls back to the text as written', () => {
    const html = view('Plain **words** only');
    expect(html).toContain('<strong>words</strong>');
    expect(html).toContain('Shown as written, without AI');
    expect(html).not.toMatch(/bf-story|Read the full brief/);
  });
});
