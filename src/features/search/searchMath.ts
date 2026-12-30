// What the Ask AI and search bar lists and in which order, what counts as a question, and its keys. Pure.
import type { SearchResult } from '../../lib/apiTypes';
import { regionOfTicker } from '../../lib/portfolio';
import { comboKey } from '../dashboard/comboKeys';
import { cleanQuestion } from '../newsletter/askAi';
import { filterSuggestions, SUGGESTIONS } from '../newsletter/askSuggestions';
import type { Suggestion } from '../newsletter/askSuggestions';
import { askQuestion } from '../stock/stockMath';

export type SectionId = 'overview' | 'holdings' | 'plan' | 'watchlist' | 'brief' | 'earnings';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'plan', label: 'My Plan' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'brief', label: 'Daily Brief' },
  { id: 'earnings', label: 'Earnings' },
];

// signed out these dashboard tabs only lead to the sign-in wall
const MEMBER_ONLY: readonly SectionId[] = ['holdings', 'plan', 'watchlist'];
const SUGGESTED = 3; // starter questions shown before anything is typed

export type JumpGroup = 'Pages' | 'Your tickers' | 'Search results' | 'Ask AI';

// a row does one thing: `ask` sends that question, `act` acts on the ticker, a bare ticker opens its Deep-Dive, a section goes there
export type JumpItem = { key: string; title: string; name: string; meta: string; group: JumpGroup; ticker?: string; section?: SectionId; act?: 'queue' | 'add'; ask?: string };

// a sentence to answer rather than a ticker, company or page to find; such text is never sent to the stock search
export const isQuestion = (raw: string): boolean => {
  const q = raw.trim();
  return q.endsWith('?') || /^(what|why|how|when|which|who|where|is|are|was|should|can|could|does|do|did|will|would|explain|compare|tell|summari[sz]e|pourquoi|comment|quel|quelle|combien|est-ce)\s/i.test(q) || q.split(/\s+/).length >= 6;
};

// what reads like a symbol the app follows (NVDA, BRK-B, MC.PA), in capitals, or null
export const typedTicker = (raw: string): string | null => {
  const t = raw.trim().toUpperCase();
  return /^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(t) && regionOfTicker(t) ? t : null;
};

// a ticker and nothing else, meant as one: written in capitals or already held or watched. Under a thread it brings the list back.
export const bareTicker = (raw: string, mine: readonly string[]): boolean => {
  const t = typedTicker(raw);
  return !!t && t.length > 1 && (raw.trim() === t || mine.includes(t));
};

// the dev pages keep their own dashboard and brief
export const sectionPath = (id: SectionId, pathname: string): string => {
  const dev = pathname.startsWith('/dev/');
  if (id === 'brief' || id === 'earnings') return dev ? '/dev/newsletter' : '/brief';
  return `${dev ? '/dev/dashboard' : '/dashboard'}?tab=${id}`;
};

// 0 exact, 1 starts with, 2 a word starts with, 3 contains; null = no match
const score = (item: JumpItem, q: string): number | null => {
  const title = item.title.toLowerCase();
  const name = item.name.toLowerCase();
  if (title === q) return 0;
  if (title.startsWith(q)) return 1;
  if (`${title} ${name}`.split(/[\s.-]+/).some((w) => w.startsWith(q))) return 2;
  return title.includes(q) || name.includes(q) ? 3 : null;
};

export type JumpInput = {
  query: string; held: string[]; watched: string[]; names: Record<string, string>; found: SearchResult[];
  member: boolean; // signed in: the member tabs, Add position and Buy Next
  canQueue: boolean; // the Buy Next list has loaded
  searching: boolean; // the stock search has not answered this query yet
  failed?: boolean; // the stock search gave up on this query
};

const suggested = (s: Suggestion): JumpItem => ({ key: `q-${s.id}`, title: s.title, name: '', meta: 'Ask AI', group: 'Ask AI', ask: s.title });

// the four things to do with the best ticker; signed out, only the two that need no account
const actions = (item: JumpItem & { ticker: string }, member: boolean, canQueue: boolean): JumpItem[] => {
  const { ticker } = item;
  const row = (id: string, title: string, rest: Partial<JumpItem> = {}): JumpItem => ({ key: `${id}-${ticker}`, title, name: '', meta: '', group: item.group, ticker, ...rest });
  return [
    { ...item, title: `Open ${ticker} Deep-Dive` },
    ...(member && canQueue ? [row('queue', `Queue ${ticker} in Buy Next`, { act: 'queue' })] : []),
    ...(member ? [row('add', `+ Add ${ticker} position`, { act: 'add' })] : []),
    row('ask', `Ask AI about ${ticker}`, { ask: askQuestion(ticker) }),
  ];
};

// At rest: holdings, watchlist, sections, starter questions. Typing: the best local match first (holdings before watchlist before sections),
// then the stock search; the first ticker gets its actions. A failed stock search still offers what was typed as a ticker. A question puts "Ask AI" first, so Enter asks it; anything else keeps it last.
export const jumpItems = ({ query, held, watched, names, found, member, canQueue, searching, failed }: JumpInput): JumpItem[] => {
  const q = query.trim().toLowerCase();
  const tickers = [...new Set(held)];
  const mine = new Set([...held, ...watched]);
  const groupOf = (ticker: string): JumpGroup => (mine.has(ticker) ? 'Your tickers' : 'Search results');
  const stock = (ticker: string, meta: string): JumpItem => ({ key: `t-${ticker}`, title: ticker, name: names[ticker] ?? '', meta, group: groupOf(ticker), ticker });
  // questions about "my holdings" need an account with some
  const offered = SUGGESTIONS.filter((s) => !s.mine || (member && tickers.length > 0));
  const local: JumpItem[] = [
    ...tickers.map((t) => stock(t, 'Holding')),
    ...[...new Set(watched)].filter((t) => !tickers.includes(t)).map((t) => stock(t, 'Watchlist')),
    ...SECTIONS.filter((s) => member || !MEMBER_ONLY.includes(s.id)).map((s) => ({ key: `s-${s.id}`, title: s.label, name: '', meta: 'Section', group: 'Pages' as const, section: s.id })),
  ];
  if (q === '') return [...local, ...offered.slice(0, SUGGESTED).map(suggested)];
  const matches = local.flatMap((item) => {
    const n = score(item, q);
    return n === null ? [] : [{ item, n }];
  }).sort((a, b) => a.n - b.n).map((m) => m.item);
  const listed = new Set(matches.map((m) => m.ticker));
  const extra: JumpItem[] = found.filter((r) => !listed.has(r.symbol)).map((r) => ({ key: `t-${r.symbol}`, title: r.symbol, name: r.name, meta: `${r.exchange} · ${r.type}`, group: groupOf(r.symbol), ticker: r.symbol }));
  const exact = (item: JumpItem) => item.title.toLowerCase() === q; // the symbol typed in full beats a page that only contains it
  // no answer from the search: the typed symbol is still offered, after what is known here
  const typed = failed ? typedTicker(query) : null;
  const asTyped = typed && !listed.has(typed) ? [stock(typed, 'As typed')] : [];
  const rows = [...extra.filter(exact), ...matches, ...extra.filter((item) => !exact(item)), ...asTyped];
  const at = rows.findIndex((r) => r.ticker);
  if (at >= 0) rows.splice(at, 1, ...actions(rows[at] as JumpItem & { ticker: string }, member, canQueue));
  if (q.length >= 3) rows.push(...filterSuggestions(offered, q).map(suggested));
  const question = cleanQuestion(query);
  if (!question) return rows;
  const free: JumpItem = { key: 'ask', title: 'Ask AI', name: question, meta: 'Enter', group: 'Ask AI', ask: question };
  if (isQuestion(query)) return [free, ...rows];
  // while the search is still out, a lone "Ask AI" row would take the Enter meant for a ticker
  return searching && rows.length === 0 ? rows : [...rows, free];
};

// the headings: neighbouring rows of one group share one. The order is left alone, so a group can come back further up the ranking.
export const jumpRuns = (items: JumpItem[]): { group: JumpGroup; start: number; items: JumpItem[] }[] =>
  items.reduce<{ group: JumpGroup; start: number; items: JumpItem[] }[]>((runs, item, i) => {
    const run = runs[runs.length - 1];
    if (run?.group === item.group) run.items.push(item);
    else runs.push({ group: item.group, start: i, items: [item] });
    return runs;
  }, []);

// arrows move and wrap, Enter picks; the first row is highlighted to begin with. Escape and Tab belong to the dialog.
// The list is drawn bottom up (first row next to the input), so the arrow that points up goes to the next row.
export const jumpKey = (active: number, key: string, count: number): { active: number; pick: number | null; consume: boolean } => {
  if (key === 'Escape' || key === 'Tab') return { active, pick: null, consume: false };
  const seen = key === 'ArrowUp' ? 'ArrowDown' : key === 'ArrowDown' ? 'ArrowUp' : key;
  const out = comboKey({ open: true, active }, seen, count);
  return { active: out.pick !== null || !out.consume ? active : out.state.active, pick: out.pick, consume: out.consume };
};

export const isJumpKey = (e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
