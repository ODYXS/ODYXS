// Pure helpers for Ask AI: question cleaning, what goes in the POST body (the question, ticker symbols and the page, never a figure of the
// portfolio), the fixed error messages, the response check and answer paragraphs. No DOM and no network here; useAsk.ts does the fetch.
import type { AskProvider, AskResponse } from '../../lib/apiTypes';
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

export type AskPage = 'home' | 'dashboard' | 'brief' | 'savings' | 'legal';
const PAGES: Record<string, AskPage> = { '/': 'home', '/dashboard': 'dashboard', '/dev/dashboard': 'dashboard', '/brief': 'brief', '/dev/newsletter': 'brief', '/savings': 'savings', '/legal': 'legal' };

export type AskContext = { tickers: string[]; stock: string | null; page: AskPage | null };
type Listed = readonly { ticker: string }[];

// All that leaves the portfolio is the ticker of each row: quantities, prices and cash are never read here. The open stock goes first.
export const askContext = (positions: Listed, watchlist: Listed, stock: string | null, pathname: string): AskContext => ({
  tickers: [...new Set([...(stock ? [stock] : []), ...[...positions, ...watchlist].map((row) => row.ticker.toUpperCase())])],
  stock,
  page: PAGES[pageKey(pathname)] ?? null,
});

// JSON body for POST /api/ask. Symbols the server would refuse are left out, so one odd watchlist entry cannot block the question.
export const askBody = (question: string, { tickers, stock, page }: AskContext): string => {
  const symbols = tickers.filter((t) => TICKER.test(t)).slice(0, TICKERS_MAX);
  return JSON.stringify({ question, ...(symbols.length ? { tickers: symbols } : {}), ...(stock && TICKER.test(stock) ? { stock } : {}), ...(page ? { page } : {}) });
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

export const parseAskResponse = (raw: unknown): AskResponse | null => {
  const r = raw as Partial<AskResponse> | null;
  if (typeof r?.answer !== 'string' || !r.answer.trim() || typeof r.disclaimer !== 'string') return null;
  if (r.provider !== 'gemini' && r.provider !== 'groq') return null;
  return { answer: r.answer, provider: r.provider, disclaimer: r.disclaimer };
};

// Plain-text answer -> paragraphs, one per line, blank lines dropped. Rendered as text nodes, never as HTML.
export const paragraphs = (answer: string): string[] => answer.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

export type AskEntry = { question: string; status: 'loading' | 'ready' | 'error'; answer?: string; provider?: AskProvider; error?: string };
