// What the quick jump lists and in which order, and its keys. Pure.
import type { SearchResult } from '../../lib/apiTypes';
import { comboKey } from '../dashboard/comboKeys';

export type SectionId = 'overview' | 'holdings' | 'plan' | 'watchlist' | 'brief' | 'earnings' | 'savings';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'holdings', label: 'Holdings' },
  { id: 'plan', label: 'My Plan' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'brief', label: 'Daily Brief' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'savings', label: 'Savings' },
];

export type JumpItem = { key: string; title: string; name: string; meta: string; ticker?: string; section?: SectionId };

// the dev pages keep their own dashboard and brief
export const sectionPath = (id: SectionId, pathname: string): string => {
  const dev = pathname.startsWith('/dev/');
  if (id === 'savings') return '/savings';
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

export type JumpInput = { query: string; held: string[]; watched: string[]; names: Record<string, string>; found: SearchResult[] };

// at rest: holdings, watchlist, sections. Typing: the best local match first (holdings before watchlist before sections), then the stock search.
export const jumpItems = ({ query, held, watched, names, found }: JumpInput): JumpItem[] => {
  const q = query.trim().toLowerCase();
  const tickers = [...new Set(held)];
  const stock = (ticker: string, meta: string): JumpItem => ({ key: `t-${ticker}`, title: ticker, name: names[ticker] ?? '', meta, ticker });
  const local: JumpItem[] = [
    ...tickers.map((t) => stock(t, 'Holding')),
    ...[...new Set(watched)].filter((t) => !tickers.includes(t)).map((t) => stock(t, 'Watchlist')),
    ...SECTIONS.map((s) => ({ key: `s-${s.id}`, title: s.label, name: '', meta: 'Section', section: s.id })),
  ];
  if (q === '') return local;
  const matches = local.flatMap((item) => {
    const n = score(item, q);
    return n === null ? [] : [{ item, n }];
  }).sort((a, b) => a.n - b.n).map((m) => m.item);
  const listed = new Set(matches.map((m) => m.ticker));
  const extra = found.filter((r) => !listed.has(r.symbol)).map((r) => ({ key: `t-${r.symbol}`, title: r.symbol, name: r.name, meta: `${r.exchange} · ${r.type}`, ticker: r.symbol }));
  return [...matches, ...extra];
};

// arrows move and wrap, Enter picks; the first row is highlighted to begin with. Escape and Tab belong to the dialog.
export const jumpKey = (active: number, key: string, count: number): { active: number; pick: number | null; consume: boolean } => {
  if (key === 'Escape' || key === 'Tab') return { active, pick: null, consume: false };
  const out = comboKey({ open: true, active }, key, count);
  return { active: out.pick !== null || !out.consume ? active : out.state.active, pick: out.pick, consume: out.consume };
};

export const isJumpKey = (e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): boolean =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
