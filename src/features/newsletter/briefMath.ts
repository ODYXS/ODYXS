// Pure helpers for the Daily Brief: the tolerant read of /api/brief, the 30-second recap and the match of stories to the user's tickers and company names.
// Nothing here touches the DOM or the network.
import type { Brief, BriefGroup, BriefStory } from '../../lib/apiTypes';

export const GROUPS: readonly (readonly [BriefGroup, string])[] = [['macro', 'Macro'], ['tech', 'Tech'], ['markets', 'Markets']]; // a story's topic pill
export const topic = (group: BriefGroup): string => GROUPS.find(([g]) => g === group)![1];

const MODES: readonly Brief['mode'][] = ['editorial', 'direct', 'ai', 'rules'];

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x): x is Obj => typeof x === 'object' && x !== null) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

// The 30-second recap: the first three stories, each under its ticker or topic. The line is a whole headline, or the whole summary when the
// bot's headline was cut to length ("…"): nothing is shortened or rewritten here.
export const recap = (stories: readonly BriefStory[], mode: Brief['mode']) =>
  stories.slice(0, 3).map((s) => ({ id: s.id, lead: s.tickers[0] ?? topic(s.group), text: mode === 'editorial' && s.headline.endsWith('\u2026') && s.what ? s.what : s.headline }));

// The one attribution pill over the brief: who wrote it and who formatted it, said honestly for each of the four modes.
export const attribution = ({ mode, formatter }: Pick<Brief, 'mode' | 'formatter'>): string => {
  const by = formatter === 'gemini' ? 'Gemini' : formatter === 'groq' ? 'Groq' : 'AI';
  if (mode === 'editorial') return `ODYXS Brief \u00b7 Formatted by ${by}`;
  if (mode === 'direct') return 'Direct brief';
  return mode === 'ai' ? `News feed \u00b7 Rewritten by ${by}` : 'News feed \u00b7 No AI rewrite';
};

// The one short line at the bottom of the page. cards: a direct brief that was sorted into story cards, so no longer shown as written.
export const bottomLine = (mode: Brief['mode'] | undefined, cards = false): string => {
  if (mode === 'editorial') return 'AI can get things wrong, so check the sources. Not financial advice.';
  if (mode === 'direct') return cards ? 'Cards built from the brief\u2019s own text, without AI. Not financial advice.' : 'Shown as written, without AI formatting. Not financial advice.';
  if (mode === 'ai') return 'No ODYXS brief in the last 24 hours: public news rewritten by AI, which can be wrong. Not financial advice.';
  if (mode === 'rules') return 'No ODYXS brief in the last 24 hours: the publishers\u2019 own words, without AI. Not financial advice.';
  return 'Not financial advice.';
};

// What is malformed is dropped rather than rendered; a body that is not a brief at all is null.
export const cleanBrief = (raw: unknown): Brief | null => {
  const b = raw as Obj | null;
  if (!b || !Array.isArray(b.takeaways) || !Array.isArray(b.stories) || !Array.isArray(b.raw)) return null;
  const mode = MODES.find((m) => m === b.mode);
  const direct = str(b.direct);
  if (!mode || (mode === 'direct' && !direct)) return null;
  const formatter = (mode === 'editorial' || mode === 'ai') && (b.formatter === 'gemini' || b.formatter === 'groq') ? b.formatter : undefined;
  return {
    generatedAt: str(b.generatedAt),
    windowHours: 24,
    mode,
    ...(formatter ? { formatter } : {}),
    ...(mode === 'direct' ? { direct } : {}),
    takeaways: strings(b.takeaways),
    stories: list(b.stories).flatMap((s): BriefStory[] => {
      const [id, headline, what, why] = [str(s.id), str(s.headline), str(s.what), str(s.why)];
      if (!id || !headline || !GROUPS.some(([g]) => g === s.group)) return [];
      const sources = list(s.sources).flatMap((x) => (str(x.name) ? [{ name: str(x.name), url: str(x.url) }] : []));
      return [{ id, group: s.group as BriefGroup, headline, what, why, tickers: strings(s.tickers), sources }];
    }),
    raw: list(b.raw).flatMap((r) => (str(r.title) ? [{ title: str(r.title), url: str(r.url), source: str(r.source), publishedAt: str(r.publishedAt) }] : [])),
  };
};

export type Holding = { ticker: string; name?: string };
export type Match = { story: BriefStory; index: number; tickers: string[] }; // index: the story's place in the brief

// Upper-case words that headlines use and that are also tickers: a bare mention of one of these says nothing about the company.
const WORDS = new Set(['AI', 'ALL', 'AIR', 'ANY', 'API', 'ARE', 'BIG', 'BIS', 'CAN', 'CAR', 'CEO', 'CFO', 'CPI', 'ECB', 'EPS', 'ESG', 'ETF', 'EUR', 'FED', 'FOR', 'GAS', 'GBP', 'GDP', 'HAS', 'IMF', 'IPO', 'KEY', 'LNG', 'LOW', 'NEW', 'NOW', 'NYSE', 'OIL', 'ONE', 'OUT', 'SEC', 'SEE', 'THE', 'USA', 'USD']);
const SUFFIX = /(?:[\s,&]+|\s+and\s+)(?:inc|incorporated|corp|corporation|co|company|ltd|limited|plc|se|sa|s\.a|ag|nv|n\.v|holdings?|group|platforms|class [a-c])\.?$/i;

// "The Coca-Cola Company" -> "Coca-Cola", "Amazon.com, Inc." -> "Amazon": the way a headline writes it
export const shortName = (name: string): string => {
  let n = name.trim().replace(/^the\s+/i, '');
  for (let before = ''; before !== n; ) {
    before = n;
    n = n.replace(SUFFIX, '').replace(/\.com$/i, '').replace(/[\s,&]+$/, '');
  }
  return n;
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (alternatives: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, 'u');

// Tests a text for one holding. Both forms are case-sensitive, so "target" or "all" in a sentence never stand for a company:
// a ticker needs 3 capitals or a $ sign, a name must be written as given, Title-cased or in capitals.
// shortcut: a company named like a word ("Block") can still match a Title Case headline; add an alias list if that shows up.
const mentions = ({ ticker, name }: Holding): ((text: string) => boolean) => {
  const [base = '', suffix] = ticker.split('.');
  const symbol = suffix ? base : ticker;
  const patterns = [new RegExp(`\\$${escape(symbol)}(?![\\p{L}\\p{N}])`, 'u')];
  if (symbol.length >= 3 && !WORDS.has(symbol)) patterns.push(word(escape(symbol)));
  const short = name ? shortName(name) : '';
  if (short.length >= 3) {
    const title = short.toLowerCase().replace(/(?<![\p{L}\p{N}])\p{L}/gu, (c) => c.toUpperCase());
    patterns.push(word([...new Set([short, title, short.toUpperCase()])].map(escape).join('|')));
  }
  return (text) => patterns.some((re) => re.test(text));
};

const dashed = (t: string) => t.toUpperCase().replace(/-/g, '.'); // BRK-B and BRK.B are one company

// Stories that concern the user's tickers, in the brief's order. `why` is not searched: it is general talk, not about one company.
export const matchStories = (stories: readonly BriefStory[], holdings: readonly Holding[]): Match[] => {
  const tests = holdings.map((h) => ({ ticker: h.ticker.toUpperCase(), test: mentions({ ...h, ticker: h.ticker.toUpperCase() }) }));
  return stories.flatMap((story, index) => {
    const tagged = new Set(story.tickers.map(dashed));
    const text = `${story.headline} ${story.what}`;
    const tickers = [...new Set(tests.filter((t) => tagged.has(dashed(t.ticker)) || t.test(text)).map((t) => t.ticker))];
    return tickers.length ? [{ story, index, tickers }] : [];
  });
};

// "14:05" in the reader's time zone, or '' for an unreadable time
export const clockTime = (iso: string): string => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(t) : '';
};
