// Ask AI in the browser: holding weights (never amounts), history, the request body, the streamed answer and what counts as a follow-up.
// Run: npx vitest run tests/ask-client.test.ts
import { describe, expect, it } from 'vitest';
import { clearRisk, publishRisk, riskFor } from '../src/features/dashboard/riskStore';
import { askBody, askHistory, askHoldings, parseAskResponse, readAskStream, streamedText } from '../src/features/newsletter/askAi';
import { bareTicker, jumpItems } from '../src/features/search/searchMath';

const context = { tickers: [], stock: null, page: null };
const done = { type: 'done', answer: 'Clean answer.', provider: 'gemini', disclaimer: 'AI-generated.' };
const data = (event: object) => `data: ${JSON.stringify(event)}\n\n`;
const delta = (text: string) => data({ type: 'delta', text });

// the stream cut into pieces of `size` bytes, so lines, events and characters are all split somewhere
const stream = (text: string, size: number, fail = false) => {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (at < bytes.length) c.enqueue(bytes.slice(at, (at += size)));
      else if (fail) c.error(new Error('dropped'));
      else c.close();
    },
  });
};

describe('holdings', () => {
  it('sends weights in percent to one decimal, the ten largest, and no amount', () => {
    const values = Array.from({ length: 12 }, (_, i) => ({ ticker: `T${i}`, value: (i + 1) * 1000.55 }));
    const out = askHoldings(values);
    expect(out).toHaveLength(10);
    expect(out[0]).toEqual({ ticker: 'T11', weight: 15.4 });
    expect(out.at(-1)).toEqual({ ticker: 'T2', weight: 3.8 });
    expect(out.every((h) => Object.keys(h).join() === 'ticker,weight')).toBe(true);
    expect(JSON.stringify(out)).not.toContain('1000');
  });
  it('is empty without a value, and leaves out symbols the server refuses', () => {
    expect(askHoldings([])).toEqual([]);
    expect(askHoldings([{ ticker: 'bad ticker', value: 5 }, { ticker: 'mc.pa', value: 5 }])).toEqual([{ ticker: 'MC.PA', weight: 50 }]);
  });
});

describe('risk store', () => {
  const real = [{ id: 'a', quantity: 2 }, { id: 'b', quantity: 1 }];
  it('hands the score only to the positions it was worked out from, until cleared', () => {
    publishRisk(real, 41.6, 'moderate');
    expect(riskFor([...real].reverse())).toEqual({ score: 42, level: 'moderate' });
    expect(riskFor([{ id: 'fake-1', quantity: 2 }])).toBeNull();
    expect(riskFor([real[0]!])).toBeNull();
    clearRisk();
    expect(riskFor(real)).toBeNull();
    publishRisk(real, null, 'unknown');
    expect(riskFor(real)).toBeNull();
  });
});

describe('request body', () => {
  it('keeps the last three answered turns, cut to the limits', () => {
    const thread = [{ question: 'one?', answer: 'a' }, { question: 'two?', answer: 'b' }, { question: 'failed?' }, { question: 'three?', answer: 'x'.repeat(2000) }, { question: 'q'.repeat(600), answer: 'd' }];
    const history = askHistory(thread);
    expect(history.map((t) => t.q.slice(0, 4))).toEqual(['two?', 'thre', 'qqqq']);
    expect(history[1]!.a).toHaveLength(1200);
    expect(history[2]!.q).toHaveLength(500);
  });
  it('carries holdings, risk and history only when there are some, and always asks to stream', () => {
    expect(JSON.parse(askBody('Mood?', { ...context, holdings: [], risk: null }))).toEqual({ question: 'Mood?', stream: true });
    const holdings = [{ ticker: 'NVDA', weight: 62.5 }];
    const risk = { score: 70, level: 'high' as const };
    const history = [{ q: 'Why?', a: 'Because.' }];
    expect(JSON.parse(askBody('And now?', { ...context, holdings, risk }, history))).toEqual({ question: 'And now?', holdings, risk, history, stream: true });
  });

  it('stays under the server body limit (16 KB) at its fullest: ten holdings and three long turns in accented text', () => {
    const holdings = askHoldings(Array.from({ length: 12 }, (_, i) => ({ ticker: `TICKER${i}.PA`, value: i + 1 })));
    const history = askHistory(Array.from({ length: 4 }, () => ({ question: '\u00e9'.repeat(600), answer: 'Cours \u00e9lev\u00e9.\n'.repeat(200) })));
    const body = askBody('\u00e9'.repeat(500), { tickers: Array.from({ length: 30 }, (_, i) => `TICKER${i}.PA`), stock: 'MC.PA', page: 'dashboard', holdings, risk: { score: 100, level: 'elevated' } }, history);
    expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(16_384); // MAX_BODY_BYTES in functions/_lib/ask.ts, not importable from the app project
    expect(JSON.parse(body)).toMatchObject({ holdings, history: { length: 3 }, stream: true });
  });
});

describe('response and stream', () => {
  it('keeps at most three follow-ups and the sources, dropping what is not text', () => {
    const ok = { answer: 'Up.', provider: 'groq', disclaimer: 'AI.' };
    expect(parseAskResponse({ ...ok, followUps: ['One?', 2, ' ', 'Two?', 'Three?', 'Four?'], sources: ['Yahoo, 29 Dec', null] })).toEqual({ ...ok, followUps: ['One?', 'Two?', 'Three?'], sources: ['Yahoo, 29 Dec'] });
    expect(parseAskResponse({ ...ok, followUps: 'One?', sources: {} })).toEqual(ok);
  });

  it('hides a trailing Follow-ups line and its beginning, nothing else', () => {
    for (const tail of ['F', 'Follow-u', 'Follow-ups:', 'Follows-ups: A?', '**Follow-ups:** A? | B?']) expect(streamedText(`Why: news.\n${tail}`), tail).toBe('Why: news.');
    expect(streamedText('Why: news.\nFees are low.')).toBe('Why: news.\nFees are low.');
    expect(streamedText('Follow-ups: are a thing.\nYes.')).toBe('Follow-ups: are a thing.\nYes.');
  });

  it('reads deltas then done, whatever the chunk size', async () => {
    const text = delta('Le CAC 40 \u00e9volue.\n') + delta('Follow-ups: Why? | And?') + data({ ...done, followUps: ['Why?', 'And?'], sources: ['Brief, 29 Dec'] });
    for (const size of [1, 3, 7, 10000]) {
      const shown: string[] = [];
      const out = await readAskStream(stream(text.replace(/\n\n/g, size === 3 ? '\r\n\r\n' : '\n\n'), size), (t) => shown.push(t));
      expect(out, `size ${size}`).toMatchObject({ answer: 'Clean answer.', followUps: ['Why?', 'And?'], sources: ['Brief, 29 Dec'] });
      expect(shown.at(-1)).toBe('Le CAC 40 \u00e9volue.');
    }
  });

  it('keeps the received text without done, also when the connection drops; no text is a failure', async () => {
    const half = delta('Up 2%. ') + delta('More to');
    expect(await readAskStream(stream(half, 5), () => {})).toEqual({ answer: 'Up 2%. More to' });
    expect(await readAskStream(stream(half, 5, true), () => {})).toEqual({ answer: 'Up 2%. More to' });
    expect(await readAskStream(stream('data: not json\n\n: ping\n\n', 4), () => {})).toBeNull();
    expect(await readAskStream(stream('', 4, true), () => {})).toBeNull();
  });
});

describe('search bar', () => {
  it('takes only a ticker meant as one back to the list', () => {
    expect(bareTicker('NVDA', [])).toBe(true);
    expect(bareTicker(' MC.PA ', [])).toBe(true);
    expect(bareTicker('nvda', ['NVDA'])).toBe(true);
    for (const q of ['', 'a', 'A', 'why', 'And', 'why?', 'and last week?']) expect(bareTicker(q, ['NVDA']), q).toBe(false);
  });
  it('offers the holdings questions only to a signed-in reader who holds something', () => {
    const base = { query: '', watched: [], names: {}, found: [], canQueue: true, searching: false };
    const asks = (member: boolean, held: string[]) => jumpItems({ ...base, member, held }).filter((i) => i.ask).map((i) => i.title);
    expect(asks(true, ['AAPL'])[0]).toBe('What moved my holdings today?');
    for (const titles of [asks(false, []), asks(true, [])]) {
      expect(titles).toHaveLength(3);
      expect(titles.join(' ')).not.toMatch(/my holdings|concentrated/);
    }
    expect(jumpItems({ ...base, member: false, held: [], query: 'holdings' }).map((i) => i.title)).toEqual(['Ask AI']);
  });
});
