// The Daily Brief page's own logic: the Markdown of a 'direct' brief against hostile input, the owner's publish call, the labels of the four
// modes and what a quiet day shows. Run: npx vitest run tests/brief-page.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Brief, EarningsEvent } from '../src/lib/apiTypes';
import { BriefMarkdown } from '../src/features/newsletter/BriefMarkdown';
import { BriefView } from '../src/features/newsletter/BriefView';
import { attribution, bottomLine, recap } from '../src/features/newsletter/briefMath';
import { nextReports } from '../src/features/newsletter/newsletterMath';
import { publishBrief } from '../src/features/newsletter/publishBrief';
import { NextEarnings } from '../src/features/newsletter/QuietDay';

const md = (source: string) => renderToStaticMarkup(<BriefMarkdown source={source} />);

describe('direct brief markdown', () => {
  it('renders headings, bold, lists, paragraphs and safe links', () => {
    const html = md('# Title\n\nA **bold** [word](https://example.com/a).\n\n- one\n- two\n\n1. first\nsee https://example.com/b.');
    expect(html).toContain('<h3>Title</h3>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="https://example.com/a"');
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(html).toContain('<ol><li>first</li></ol>');
    expect(html).toContain('href="https://example.com/b"');
  });

  it('turns every written-out address into a chip that reads as its site, and leaves named links alone', () => {
    const html = md('See https://www.reuters.com/markets/a?b=1, **https://bbc.co.uk/x** and [https://ft.com/y](https://ft.com/y) or https://en.wikipedia.org/wiki/A_(b). [Named](https://example.com/n) ftp://no.example');
    const chips = [...html.matchAll(/<a class="bf-chip" href="([^"]+)" target="_blank" rel="noopener noreferrer">([^<]+)<span aria-hidden="true">\u00a0\u2197<\/span>/g)].map((m) => [m[1], m[2]]);
    expect(chips).toEqual([
      ['https://www.reuters.com/markets/a?b=1', 'reuters.com'], ['https://bbc.co.uk/x', 'bbc.co.uk'], ['https://ft.com/y', 'ft.com'], ['https://en.wikipedia.org/wiki/A_(b)', 'en.wikipedia.org'],
    ]);
    expect(html).toContain('<a href="https://example.com/n" target="_blank" rel="noopener noreferrer">Named<span');
    expect(html).toContain('ftp://no.example');
    expect(html).not.toContain('href="ftp');
  });

  it('keeps hostile input as text: no tags, no scripts, no unsafe links, no images', () => {
    const html = md([
      '<script>alert(1)</script> <img src=x onerror=alert(1)>',
      '[click](javascript:alert(1)) [data](data:text/html,<b>x</b>) [vb](vbscript:x)',
      '![pic](https://example.com/p.png)',
      '**<iframe src="https://evil.test"></iframe>**',
    ].join('\n'));
    expect(html).not.toMatch(/<(script|img|iframe)/i);
    expect(html).not.toMatch(/href="(?!https:\/\/)/);
    expect(html).not.toMatch(/href="https:\/\/example\.com\/p\.png/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('click');
  });

  it('reads nested brackets and survives very long hostile lines quickly', () => {
    expect(md('[see [1] here](https://example.com/n)')).toContain('href="https://example.com/n"');
    const started = Date.now();
    md(['['.repeat(8000), '**a'.repeat(2600), '[x]('.repeat(2000), 'https://'.repeat(1000), '('.repeat(8000)].join('\n'));
    md('w'.repeat(100_000));
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

const PAYLOAD = { title: 'Desk', items: [{ title: 'x' }], raw_text: '- x' };
const TOKEN = 'secret.jwt.value';
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
const run = (send: ReturnType<typeof reply>, token: string | null = TOKEN) => publishBrief(PAYLOAD, async () => token, send as unknown as typeof fetch);

describe('publish call', () => {
  it('posts the text to /api/brief with the access token', async () => {
    const send = reply(200, { ok: true, mode: 'editorial', brief: { formatter: 'groq' } });
    const result = await run(send);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/brief');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body as string)).toEqual({ text: '- x', title: 'Desk' });
    expect(result).toMatchObject({ ok: true, line: 'Published and formatted by Groq.' });
    expect(await run(reply(200, { ok: true, mode: 'direct', brief: {} }))).toMatchObject({ line: expect.stringContaining('as written') });
  });

  it('answers with fixed texts that never hold the token or the server message', async () => {
    for (const status of [400, 401, 403, 413, 429, 500, 502, 503]) {
      const result = await run(reply(status, { error: `upstream said ${TOKEN}` }));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).not.toContain(TOKEN);
    }
    expect(await run(reply(403, {}))).toEqual({ ok: false, message: 'Only the site owner can publish.' });
    const broken = vi.fn(async () => { throw new Error(`no route ${TOKEN}`); });
    expect(await run(broken)).toEqual({ ok: false, message: 'Could not reach the server. Check your connection.' });
    const none = reply(200, {});
    expect((await run(none, null)).ok).toBe(false);
    expect(none).not.toHaveBeenCalled();
  });
});

const brief = (over: Partial<Brief>): Brief => ({ generatedAt: '2026-12-26T10:00:00Z', windowHours: 24, mode: 'editorial', formatter: 'gemini', takeaways: [], stories: [], raw: [], ...over });
const view = (data: Brief, extra: object = {}) =>
  renderToStaticMarkup(<MemoryRouter><BriefView status="ready" data={data} onRefresh={() => {}} now={Date.parse('2026-12-26T12:00:00Z')} {...extra} /></MemoryRouter>);

describe('mode labels', () => {
  it('says who wrote and who formatted each of the four modes', () => {
    expect(attribution(brief({}))).toBe('ODYXS Brief \u00b7 Formatted by Gemini');
    expect(attribution(brief({ formatter: 'groq' }))).toBe('ODYXS Brief \u00b7 Formatted by Groq');
    expect(attribution(brief({ mode: 'direct', formatter: undefined }))).toBe('Direct brief');
    expect(attribution(brief({ mode: 'ai', formatter: 'groq' }))).toBe('News feed \u00b7 Rewritten by Groq');
    expect(attribution(brief({ mode: 'rules', formatter: undefined }))).toBe('News feed \u00b7 No AI rewrite');
    expect(bottomLine('ai')).toContain('No ODYXS brief');
    expect(bottomLine('rules')).toContain('without AI');
    for (const mode of ['editorial', 'direct', 'ai', 'rules', undefined] as const) expect(bottomLine(mode)).toContain('Not financial advice.');
  });
});

describe('brief page', () => {
  const story = { id: 's', group: 'macro' as const, headline: 'Fed holds', what: 'No change.', why: 'Rates matter.', tickers: ['NVDA'], sources: [{ name: 'Reuters', url: 'https://reuters.test/a' }] };

  it('has its source and ticker chips on the story card and no Ask AI', () => {
    const html = view(brief({ takeaways: ['One.'], stories: [story] }));
    expect(html).toMatch(/<a class="bf-chip" href="https:\/\/reuters\.test\/a"[^>]*>Reuters/);
    expect(html).toContain('NVDA');
    expect(html).not.toMatch(/Ask AI|AI-generated/);
    expect(html).toContain('Updated <time');
  });

  it('recaps three stories under their ticker or topic, without cutting a sentence, and reads a stored story without the old labels', () => {
    const stories = [story, { ...story, id: 'b', tickers: [], headline: 'Inflation slows\u2026', what: 'Inflation slowed. Prices rose 2.1%.' }, { ...story, id: 'c', tickers: [] }, { ...story, id: 'd' }];
    expect(recap(stories, 'editorial').map((p) => [p.lead, p.text])).toEqual([['NVDA', 'Fed holds'], ['Macro', 'Inflation slowed. Prices rose 2.1%.'], ['Macro', 'Fed holds']]);
    expect(recap(stories, 'rules')[1]!.text).toBe('Inflation slows\u2026'); // a publisher's own headline stays
    const html = view(brief({ takeaways: ['Model line.'], stories: [story] }));
    expect(html).toContain('30-second recap');
    expect(html).toContain('<b>NVDA:</b> Fed holds');
    expect(html).toContain('<b>Impact:</b> Rates matter.');
    expect(html).toContain('No change.');
    expect(html).not.toMatch(/What happened|Why it matters|Model line/);
    expect(view(brief({ mode: 'rules', stories: [story] }))).not.toContain('Impact:');
  });

  it('says the date of a brief older than 24 h instead of passing it off as today\u2019s', () => {
    const html = view(brief({ generatedAt: '2026-12-24T10:00:00Z', takeaways: ['One.'], stories: [story] }));
    expect(html).toContain('not from the last 24 hours');
    expect(html).toContain('dateTime="2026-12-24T10:00:00Z"');
    expect(html).toContain('Latest brief');
    expect(html).not.toMatch(/Updated <time|Today/);
  });
});

describe('quiet day', () => {
  const event = (symbol: string, date: string): EarningsEvent => ({ symbol, date, epsEstimate: null });

  it('is one calm card with the next earnings and the last brief, and no promise', () => {
    const html = view(brief({ mode: 'ai' }), { lastBriefAt: '2026-12-24T10:00:00Z', earnings: <p>earnings here</p> });
    expect(html).toContain('A quiet day');
    expect(html).toContain('earnings here');
    expect(html).toContain('Last ODYXS brief:');
    expect(html).toContain('2 days ago');
    expect(html).not.toMatch(/tomorrow|next brief|come back/i);
    expect(view(brief({ mode: 'ai' }))).not.toContain('Last ODYXS brief'); // unknown: nothing is made up
  });

  it('is not shown for a direct brief', () => {
    const html = view(brief({ mode: 'direct', formatter: undefined, direct: 'Plain words' }));
    expect(html).not.toContain('A quiet day');
    expect(html).toContain('Plain words');
  });

  it('lists each ticker once, soonest first, from today on', () => {
    const events = [event('MSFT', '2027-01-20'), event('AAPL', '2026-12-30'), event('AAPL', '2027-03-30'), event('OLD', '2026-12-01')];
    expect(nextReports(events, '2026-12-26').map((e) => `${e.symbol} ${e.date}`)).toEqual(['AAPL 2026-12-30', 'MSFT 2027-01-20']);
    expect(renderToStaticMarkup(<MemoryRouter><NextEarnings status="ready" events={[]} /></MemoryRouter>)).toContain('None of your US tickers');
    const pills = renderToStaticMarkup(<MemoryRouter><NextEarnings status="ready" events={[{ ...event('AAPL', '2099-01-05'), hour: 'bmo' }, event('MSFT', '2099-01-06')]} /></MemoryRouter>);
    expect(pills).toContain('>BMO<');
    expect(pills).toContain('>TBD<');
    expect(pills).not.toContain('Time not set');
  });
});
