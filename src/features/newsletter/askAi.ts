// Helpers for Ask AI: question cleaning, what goes in the POST body (the question, ticker symbols, the page and, signed in, holding weights in
// percent and the risk score, never an amount or a quantity), the fixed error messages, the response and stream checks and answer paragraphs.
// No DOM and no request here; useAsk.ts does the fetch.
import { ASK_HISTORY_A_MAX, ASK_HISTORY_MAX, ASK_HISTORY_Q_MAX, ASK_HOLDINGS_MAX } from '../../lib/apiTypes';
import type { AskHolding, AskProvider, AskResponse, AskRisk, AskStreamEvent, AskTurn } from '../../lib/apiTypes';
import { pageKey } from '../../lib/pages';

// Same limits as functions/_lib/ask.ts: the server refuses anything outside them.
export const QUESTION_MIN = 3;
export const QUESTION_MAX = 500;
export const TICKERS_MAX = 20;
const TICKER = /^[A-Z0-9]{1,8}(?:[.-][A-Z]{1,3})?$/;

export const PROVIDER_LABEL: Record<AskProvider, string> = { gemini: 'Google Gemini', groq: 'Groq' };

const cleanLine = (s: string): string => s.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

// Cleaned question, or null when it is too short or too long to send.
export const cleanQuestion = (raw: string): string | null => {
  const q = cleanLine(raw);
  return q.length >= QUESTION_MIN && q.length <= QUESTION_MAX ? q : null;
};

export type AskPage = 'home' | 'dashboard' | 'brief' | 'legal';
const PAGES: Record<string, AskPage> = { '/': 'home', '/dashboard': 'dashboard', '/dev/dashboard': 'dashboard', '/brief': 'brief', '/dev/newsletter': 'brief', '/legal': 'legal' };

export type AskContext = { tickers: string[]; stock: string | null; page: AskPage | null; holdings?: AskHolding[]; risk?: AskRisk | null };
type Listed = readonly { ticker: string }[];

// Of the lists only the ticker of each row is read: never quantities, prices or cash. The open stock goes first.
export const askContext = (positions: Listed, watchlist: Listed, stock: string | null, pathname: string): AskContext => ({
  tickers: [...new Set([...(stock ? [stock] : []), ...[...positions, ...watchlist].map((row) => row.ticker.toUpperCase())])],
  stock,
  page: PAGES[pageKey(pathname)] ?? null,
});

// Valued holdings -> percent of their total, one decimal, the ten largest. The values themselves stay in the browser.
export const askHoldings = (holdings: readonly { ticker: string; value: number }[]): AskHolding[] => {
  const total = holdings.reduce((sum, h) => sum + h.value, 0);
  if (!(total > 0)) return [];
  return [...holdings]
    .sort((a, b) => b.value - a.value)
    .map((h) => ({ ticker: h.ticker.toUpperCase(), weight: Math.round((h.value / total) * 1000) / 10 }))
    .filter((h) => TICKER.test(h.ticker) && h.weight > 0)
    .slice(0, ASK_HOLDINGS_MAX);
};

// The answered turns of the thread, the last three, cut to what the server takes.
export const askHistory = (thread: readonly { question: string; answer?: string }[]): AskTurn[] =>
  thread.flatMap(({ question, answer }) => (answer ? [{ q: question.slice(0, ASK_HISTORY_Q_MAX), a: answer.slice(0, ASK_HISTORY_A_MAX) }] : [])).slice(-ASK_HISTORY_MAX);

// JSON body for POST /api/ask. Symbols the server would refuse are left out, so one odd watchlist entry cannot block the question.
export const askBody = (question: string, { tickers, stock, page, holdings, risk }: AskContext, history: readonly AskTurn[] = []): string => {
  const symbols = tickers.filter((t) => TICKER.test(t)).slice(0, TICKERS_MAX);
  return JSON.stringify({
    question,
    ...(symbols.length ? { tickers: symbols } : {}),
    ...(stock && TICKER.test(stock) ? { stock } : {}),
    ...(page ? { page } : {}),
    ...(holdings?.length ? { holdings } : {}),
    ...(risk ? { risk } : {}),
    ...(history.length ? { history } : {}),
    stream: true,
  });
};

// Fixed, friendly text per HTTP status. The server's own message is never shown.
export const askErrorMessage = (status: number): string =>
  status === 429
    ? 'Slow down a little, try again in a minute.'
    : status === 503
      ? 'AI answers are not set up yet.'
      : status === 502
        ? 'The AI is busy. Try again in a moment.'
        : 'The AI is unavailable right now.';

const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string').map(cleanLine).filter(Boolean) : []);

export const parseAskResponse = (raw: unknown): AskResponse | null => {
  const r = raw as Partial<AskResponse> | null;
  if (typeof r?.answer !== 'string' || !r.answer.trim() || typeof r.disclaimer !== 'string') return null;
  if (r.provider !== 'gemini' && r.provider !== 'groq') return null;
  const followUps = strings(r.followUps).filter((q) => cleanQuestion(q)).slice(0, 3);
  const sources = strings(r.sources);
  return { answer: r.answer, provider: r.provider, disclaimer: r.disclaimer, ...(followUps.length ? { followUps } : {}), ...(sources.length ? { sources } : {}) };
};

// While the text streams: a last line starting "Follow-ups:" (or the beginning of those words) is left out; 'done' brings them as chips.
const FOLLOW_UPS = ['follow-ups:', 'follows-ups:'];
export const streamedText = (text: string): string => {
  const shown = text.trimEnd();
  const at = shown.lastIndexOf('\n') + 1;
  const last = shown.slice(at).replace(/^[\s*_#]+/, '').toLowerCase();
  return last && FOLLOW_UPS.some((label) => label.startsWith(last) || last.startsWith(label)) ? shown.slice(0, at).trimEnd() : shown;
};

// One block of text/event-stream -> an event of the contract, or null.
const streamEvent = (block: string): AskStreamEvent | null => {
  const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
  try {
    const event = JSON.parse(data) as AskStreamEvent | null;
    if (event?.type === 'delta') return typeof event.text === 'string' ? event : null;
    const done = event?.type === 'done' ? parseAskResponse(event) : null;
    return done && { type: 'done', ...done };
  } catch {
    return null;
  }
};

export type AskResult = Pick<AskResponse, 'answer' | 'followUps' | 'sources'>;

// Reads a streamed answer, however the chunks are cut. 'done' replaces the text shown; without it what was received is kept (a dropped or
// timed-out connection too), and null means no text came.
export const readAskStream = async (body: ReadableStream<Uint8Array>, onText: (text: string) => void): Promise<AskResult | null> => {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const event = streamEvent(block);
        if (event?.type === 'done') {
          void reader.cancel().catch(() => undefined);
          return event;
        }
        if (event?.type !== 'delta') continue;
        text += event.text;
        const shown = streamedText(text);
        if (shown) onText(shown);
      }
      if (done) break;
    }
  } catch {
    // the text already received stands
  }
  const answer = streamedText(text).trim();
  return answer ? { answer } : null;
};

// Plain-text answer -> paragraphs, one per line, blank lines dropped. Rendered as text nodes, never as HTML.
export const paragraphs = (answer: string): string[] => answer.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// One turn of the thread. 'loading' with an answer = the text is still arriving. stock: the ticker it was asked about, for Try again.
export type AskEntry = { question: string; stock: string | null; status: 'loading' | 'ready' | 'error'; answer?: string; followUps?: string[]; sources?: string[]; error?: string };
