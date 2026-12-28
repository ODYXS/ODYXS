// Yahoo Finance search endpoint (ticker and company-name lookup). UNOFFICIAL and undocumented: it may block or change at any time,
// so callers treat a failure as "no suggestions", never as a broken page. Verified live 2026-11-25 with the User-Agent below.
import { fetchJson } from '../backoff';
import { lookupSymbol, parseYahooSearch } from '../search';
import type { SymbolInfo } from '../search';
import type { SearchResult } from '../types';
import { HEADERS } from './yahoo';

// Yahoo is asked for 8 quotes and no news or lists; the filter then keeps at most 8 of them. The raw answer feeds /api/names (it needs the sector).
export const fetchYahooSearch = (q: string): Promise<unknown> =>
  fetchJson(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&listsCount=0`, { headers: HEADERS });

export const searchYahoo = async (q: string): Promise<SearchResult[]> => parseYahooSearch(await fetchYahooSearch(q));

// Name, sector and industry of exactly this symbol. Yahoo not knowing it throws NoMatch, so it is not cached: a miss may be a ranking glitch.
export class NoMatch extends Error {}
export const lookupInfo = async (symbol: string): Promise<SymbolInfo> => {
  const hit = lookupSymbol(await fetchYahooSearch(symbol), symbol);
  if (!hit) throw new NoMatch();
  return hit;
};
