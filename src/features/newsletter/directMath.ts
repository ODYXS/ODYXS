// Reads a 'direct' brief (the bot's text as written) into the same story cards as a formatted one, with no AI. Pure and deterministic.
// The summary and the Watch or Impact line are sentences of the text; only the headline is shortened, or built from a quote line
// ("Nikkei 225: 60,245.04 (-0.61%)" reads "Nikkei 225 down 0.61%"). The text is untrusted: plain strings and safeHttpUrl links come out.
// Fewer than 3 sound stories gives none, and the page keeps the Markdown.
import type { BriefGroup, BriefStory } from '../../lib/apiTypes';
import { parseInline, UNSEEN } from './markdownMath';
import type { Inline } from './markdownMath';

export type DirectStory = BriefStory & { strip: 'Watch' | 'Impact'; section: number };

const MIN_STORIES = 3;
const MIN_WORDS = 10; // a shorter bullet has nothing to add to its own headline
const HEADLINE_WORDS = 12; // with the recap's lead word, under 15
const MAX_CHARS = 20_000;

const BULLET = /^\s?(?:[-*+•·▪‣◦–]|\d{1,2}[.)])\s+(.*)$/;
const MARKED_HEADING = /^\s{0,3}#{1,6}\s+|^\s*(\*\*|__)[^*_]+\1\s*:?\s*$/;

// "## Rates", "**Rates**", "RATES & CENTRAL BANKS (DEC 24)", or a short unpunctuated line right over a list
const isHeading = (line: string, next: string): boolean => {
  if (MARKED_HEADING.test(line)) return true;
  const bare = line.replace(/\([^()]*\)/g, '').trim();
  if (bare.length > 80 || /https?:/.test(bare)) return false;
  if (/\p{Lu}{2}/u.test(bare) && !/\p{Ll}/u.test(bare)) return true;
  // an indented line, a "Label: text" line or a source in brackets belongs to the bullet over it
  return BULLET.test(next) && !/^\s|: /.test(line) && /\p{L}/u.test(bare) && !/[.!?]$/.test(bare) && bare.split(/\s+/).length <= 8;
};

const groupOf = (heading: string): BriefGroup => {
  const h = heading.replace(/\([^()]*\)/g, '').toLowerCase();
  if (/\b(?:rates?|central banks?|macro|econom\w*|inflation|fed|ecb|policy|yields?)\b/.test(h)) return 'macro';
  return /\b(?:tech\w*|ai|semiconductors?|chips?|earnings|compan\w*|corporate)\b/.test(h) ? 'tech' : 'markets';
};

type Block = { group: BriefGroup; section: number; lines: string[] };

// Each top-level bullet, with its wrapped and nested lines, under the heading above it. Other paragraphs stay in the full text only.
const bulletsOf = (text: string): Block[] => {
  const lines = text.slice(0, MAX_CHARS).replace(/\r\n?/g, '\n').replace(UNSEEN, '').split('\n');
  const blocks: Block[] = [];
  let group: BriefGroup = 'markets';
  let section = 0;
  let open: Block | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trimEnd();
    if (!line.trim()) { open = null; continue; }
    const item = BULLET.exec(line);
    if (item) {
      blocks.push((open = { group, section, lines: [item[1]!] }));
    } else if (isHeading(line, lines.slice(i + 1).find((l) => l.trim()) ?? '')) {
      group = groupOf(line);
      section += 1;
      open = null;
    } else open?.lines.push(line.trim().replace(/^[-*+•·▪‣◦–]\s+/, ''));
  }
  return blocks;
};

const flatten = (parts: Inline[], links: Set<string>): string =>
  parts
    .map((p) => {
      if (typeof p === 'string') return p;
      if ('bold' in p) return flatten(p.bold, links);
      links.add(p.href);
      const words = p.chip ? '' : flatten(p.label, links);
      return /^(?:sources?\b.*|links?|read more|more|here)$/i.test(words.trim()) ? '' : words;
    })
    .join('');

// the words of one bullet without its links, and the empty brackets or "Source:" label they leave behind
const readLine = (line: string, links: Set<string>): string =>
  flatten(parseInline(line), links)
    .replace(/\s+/g, ' ')
    .replace(/ ?[([](?:sources?|links?|via|read more)?:?[;,| ]*[)\]]/gi, '')
    .replace(/ ?\b(?:sources?|links?):[;,| ]*$/i, '')
    .replace(/\bwhat happened[.:] ?/gi, '')
    .replace(/\bwhy it matters[.:] ?/gi, 'Why it matters: ')
    .trim();

// "U.S. AI" and "Dec. 9" do not end a sentence. shortcut: a sentence that really ends in "U.S." stays joined to the next one.
const ABBREVIATION = /(?:^|[\s(])(?:(?:\p{Lu}\.)+|(?:Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|vs|approx|No|St|Mr|Mrs|Dr|Inc|Corp|Co|Ltd|est)\.)$/u;
const sentences = (text: string): string[] =>
  text.split(/(?<=[.!?]["”’)]?) (?=["“‘'(]?[\p{Lu}\d$€£¥~])/u).reduce<string[]>((out, s) => {
    if (out.length && ABBREVIATION.test(out[out.length - 1]!)) out[out.length - 1] += ` ${s}`;
    else if (s) out.push(s);
    return out;
  }, []);

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const count = (s: string): number => s.split(' ').filter(Boolean).length;

// ---- the quote line that opens many bullets ----

const LABEL = /^[^:|()]{2,30}: (?=[^:|()]{2,32}:)/; // "Yields: U.S. 10Y Treasury: ..."
const QUOTE = /^([^:()|]{2,32}): ?([$€£¥]?\d[\d.,]*%?) ?\(([+\-−]\d[\d.,]* ?(?:%|bps?)|flat|unch(?:anged)?)(?![a-z])[^)]*\)/;
const isQuoteLine = (s: string): boolean => s.includes(' | ') || QUOTE.test(s.replace(LABEL, ''));

const quoteWords = ([, name, value, move]: RegExpExecArray): string => {
  if (/^[fu]/i.test(move!)) return `${name} flat at ${value}`;
  const way = move!.startsWith('+') ? 'up' : 'down';
  const size = move!.slice(1);
  return /bps?$/.test(size) ? `${name} at ${value}, ${way} ${size}` : `${name} ${way} ${size}`;
};

const quoteHeadline = (line: string): string => {
  const parts = line.split(' | ').map((p) => p.replace(LABEL, ''));
  if (parts.every((p) => /\bclosed\b/i.test(p))) {
    const names = parts.map((p) => p.split(/[(:]/)[0]!.trim()).filter((n) => n && count(n) <= 4);
    if (names.length === parts.length) return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${names[names.length - 1]} closed`;
  }
  const [first, second] = parts.flatMap((p) => { const m = QUOTE.exec(p); return m ? [quoteWords(m)] : []; });
  if (!first) return '';
  return second && count(`${first}, ${second}`) <= HEADLINE_WORDS ? `${first}, ${second}` : first;
};

// A sentence as a headline: whole when short, else its first clause, else its first words. A number is never cut in two.
const shorten = (sentence: string): string => {
  const s = sentence.replace(/ ?\([^()]*\)/g, '').replace(/[.!?:;]+$/, '').trim();
  const words = s.split(' ');
  if (words.length <= HEADLINE_WORDS) return s;
  for (const m of s.matchAll(/[,;:] | [–—-] | (?=(?:as|after|while|but|amid|despite|because) )/g)) {
    const head = s.slice(0, m.index).trim();
    if (count(head) >= 4 && count(head) <= HEADLINE_WORDS) return head;
  }
  const kept = words.slice(0, HEADLINE_WORDS);
  while (kept.length > 1 && /\d|^(?:a|an|the|of|to|in|on|and|or|for|by|at|with)$/i.test(kept[kept.length - 1]!)) kept.pop();
  return `${kept.join(' ')}\u2026`;
};

// ---- the Watch or Impact line: only a sentence the text has ----

type Strip = { at: number; strip: 'Watch' | 'Impact'; why: string };

// in order of certainty: a labelled sentence, "Watch ...", a test ahead, a stated risk or possibility
const CUES: readonly ((s: string) => Omit<Strip, 'at'> | null)[] = [
  (s) => {
    const m = /^(what to watch|watch|why it matters|impact|takeaway): /i.exec(s);
    return m ? { strip: /watch/i.test(m[1]!) ? 'Watch' : 'Impact', why: capital(s.slice(m[0].length)) } : null;
  },
  (s) => {
    const m = /^(?:watch(?: for)?|keep an eye on) /i.exec(s);
    return m ? { strip: 'Watch', why: capital(s.slice(m[0].length)) } : null;
  },
  (s) => (/\bwill test\b|\bto watch\b/i.test(s) ? { strip: 'Watch', why: s } : null),
  // case matters for "may": "May" is the month
  (s) => (/\b(?:[Ff]aces?|[Pp]oses?|[Rr]aises?|[Aa]dds?)\b[^.]{0,40}\brisks?\b|\brisks? (?:to|of|for)\b|\b(?:could|might) |\bmay [a-z]/.test(s) ? { strip: 'Impact', why: s } : null),
];

const stripOf = (prose: string[]): Strip | null => {
  for (const cue of CUES) {
    for (let at = 0; at < prose.length; at += 1) {
      const found = cue(prose[at]!);
      if (found) return { at, ...found };
    }
  }
  return null;
};

// ---- one story ----

const BOLD_TITLE = /^(\*\*|__)([^*_]{3,120}?)\1 ?[:\-–—]? +(.+)$/; // "**Fed holds rates**: ..." (a bot that sends JSON)
const CLOSURE = /\b(?:closed|closure|shut|holiday|reopens?)\b/i;

const storyOf = ({ group, section, lines }: Block, n: number): DirectStory | null => {
  const links = new Set<string>();
  const joined = lines.reduce((all, l) => (/^(?:what to watch|watch|why it matters|impact|takeaway)\b/i.test(l) && !/[.!?]$/.test(all) ? `${all}. ${l}` : `${all} ${l}`));
  const titled = BOLD_TITLE.exec(joined.trim());
  const title = titled && count(titled[2]!.trim()) >= 3 ? readLine(titled[2]!, links).replace(/:$/, '') : '';
  const text = readLine(title ? titled![3]! : joined, links);
  if (count(`${title} ${text}`) < MIN_WORDS) return null;

  const all = sentences(text);
  const lead = all.findIndex((s) => !isQuoteLine(s));
  const data = all.slice(0, lead < 0 ? all.length : lead).join(' ');
  const prose = lead < 0 ? [] : all.slice(lead);
  const found = stripOf(prose);
  const rest = prose.filter((_, i) => i !== found?.at);

  const headline = title ? shorten(title) : quoteHeadline(data) || shorten(rest[0] ?? data);
  if (count(headline) < 2 || !/\p{L}/u.test(headline)) return null;
  const fresh = rest.filter((s) => s.replace(/[.!?]+$/, '') !== headline);
  const what = fresh.find((s) => !CLOSURE.test(s) && /\d/.test(s)) ?? fresh.find((s) => !CLOSURE.test(s)) ?? fresh[0] ?? (data.replace(/[.!?]+$/, '') === headline ? '' : data);

  return {
    id: `direct-${n}`,
    group,
    section,
    headline,
    what,
    why: found?.why ?? '',
    strip: found?.strip ?? 'Impact',
    tickers: [],
    sources: [...links].map((url) => ({ name: new URL(url).hostname.replace(/^www\./, ''), url })),
  };
};

export const directStories = (text: string): DirectStory[] => {
  const stories = bulletsOf(text).flatMap((b, n) => storyOf(b, n) ?? []);
  return stories.length >= MIN_STORIES ? stories : [];
};

// the recap takes the first three: the first story of each section goes first, so one busy section does not fill it
export const recapOrder = (stories: readonly DirectStory[]): DirectStory[] => {
  const first = stories.filter((s, i) => stories.findIndex((x) => x.section === s.section) === i);
  return [...first, ...stories.filter((s) => !first.includes(s))];
};
