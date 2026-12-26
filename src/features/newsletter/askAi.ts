// Pure helpers for Ask AI on the Daily Brief page: question cleaning, the POST body (question and ticker symbols only), the fixed error
// messages, the response check, answer paragraphs and the three answer cards. No DOM and no network here; useAsk.ts does the fetch.
import type { AskProvider, AskResponse } from '../../lib/apiTypes';

// Same limits as functions/_lib/ask.ts: the server refuses anything outside them.
export const QUESTION_MIN = 3;
export const QUESTION_MAX = 500;
export const TICKERS_MAX = 20;
const TICKER = /^[A-Z0-9]{1,8}(?:[.-][A-Z]{1,3})?$/;
export const ASK_SLOTS = 3; // the answer row is laid out for three cards

export const PROVIDER_LABEL: Record<AskProvider, string> = { gemini: 'Google Gemini', groq: 'Groq' };

const cleanLine = (s: string): string => s.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

// Cleaned question, or null when it is too short or too long to send.
export const cleanQuestion = (raw: string): string | null => {
  const q = cleanLine(raw);
  return q.length >= QUESTION_MIN && q.length <= QUESTION_MAX ? q : null;
};

// JSON body for POST /api/ask. Symbols the server would refuse are left out, so one odd watchlist entry cannot block the question.
export const askBody = (question: string, tickers: readonly string[]): string => {
  const symbols = tickers.filter((t) => TICKER.test(t)).slice(0, TICKERS_MAX);
  return JSON.stringify(symbols.length ? { question, tickers: symbols } : { question });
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

export type AskStatus = 'idle' | 'loading' | 'ready' | 'error';
export type AskEntry = {
  id: string;
  title: string; // card heading (the question itself for typed questions)
  question: string; // what is sent
  status: AskStatus;
  answer?: string;
  provider?: AskProvider;
  disclaimer?: string;
  error?: string;
};

// Starter topics: questions only, answered by the AI when a card is opened.
export const STARTERS: readonly AskEntry[] = [
  { id: 'mood', title: 'Market mood today', question: 'In plain words, what is the overall market mood in today\u2019s brief?', status: 'idle' },
  { id: 'oecd', title: 'What the OECD does', question: 'What does the OECD do, and why do its economic reports matter to markets?', status: 'idle' },
  { id: 'earnings', title: 'Earnings, explained', question: 'What are company earnings, and why can an earnings report move a share price?', status: 'idle' },
];

export const describeEntry = (e: AskEntry): string =>
  e.status === 'loading' ? 'Thinking' : e.status === 'ready' && e.provider ? `Answered by ${PROVIDER_LABEL[e.provider]}` : e.status === 'error' ? 'No answer yet' : 'Open for an AI answer';

// Card for a question: the existing one when the same question is already listed (case-insensitive), else a new card in front,
// keeping at most ASK_SLOTS cards.
export const placeQuestion = (entries: readonly AskEntry[], question: string, newId: string): { entries: AskEntry[]; id: string } => {
  const same = entries.find((e) => e.question.toLowerCase() === question.toLowerCase());
  if (same) return { entries: [...entries], id: same.id };
  return { entries: [{ id: newId, title: question, question, status: 'idle' } as AskEntry, ...entries].slice(0, ASK_SLOTS), id: newId };
};
