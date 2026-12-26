// The guards on every line a model writes for the site: one plain line, no markup, link or trading order, and no figure that is not in the
// facts it was given.
import { cleanLine } from './ask';
import { truncate } from './providers/digestutil';

// One line of plain text: control characters and invisible format characters (zero-width, bidi, tag characters) are removed.
export const plain = (s: string): string => cleanLine(s.replace(/\p{Cf}/gu, ''));

// Markup, links and trading orders have no place on the page: they are what an injected instruction would try to get published.
const FORBIDDEN = [
  /[<>]|\]\(|:\/\/|\bwww\./i,
  /\b[a-z0-9-]+\.(?:com|net|org|io|co|app|xyz|info|finance|ru|cn|gg|ly|top|shop|site|online|biz|link|click)\b/i,
  /\b(?:buy|sell) now\b|(?:^|[.!?:;]\s+)["'“‘]?(?:buy|sell)\s/i,
  /\b(?:should|must|need to|have to|ought to|recommend(?:s|ed)?|urge[sd]?|rush to)\s+(?:\w+\s+){0,2}(?:buy|sell|buying|selling)\b/i,
  /\b(?:time|moment|opportunity|chance) to (?:buy|sell)\b/i,
];
const INDEX_NAMES = /\b(?:S&P|Nasdaq|FTSE|CAC|Stoxx|Russell|Nikkei|DAX)[ -]?\d+/gi;
export const figures = (s: string): string[] => (s.replace(INDEX_NAMES, ' ').match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ''));

// A clean, capped line, or null when it is not text, is empty, is forbidden or quotes a figure that is not known.
// ignore: fixed phrases whose number is not a figure ("52-week high").
export const readText = (v: unknown, max: number, known: Set<string>, ignore?: RegExp): string | null => {
  if (typeof v !== 'string') return null;
  const text = plain(v.replace(/\*\*|__|`/g, ''));
  if (!text || FORBIDDEN.some((re) => re.test(text))) return null;
  return figures(ignore ? text.replace(ignore, ' ') : text).every((n) => known.has(n)) ? truncate(text, max) : null;
};

// The JSON object in a model answer (a ```json fence around it is fine), or undefined.
export const readAnswer = (answer: string): unknown => {
  try {
    return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    return undefined;
  }
};
