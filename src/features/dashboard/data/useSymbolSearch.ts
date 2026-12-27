// Ticker suggestions from /api/search while the user types. Waits 250 ms after the last keystroke, asks for 2 or more characters only,
// cancels the request of an older query, never shows an answer for a query that is no longer the one typed, and remembers answers
// (a small memory cache shared by every field). A network error, timeout or 5xx is tried once more. The rules live outside the hook so tests
// can reach them without a browser.
import { useEffect, useState } from 'react';
import type { SearchResponse, SearchResult } from '../../../lib/apiTypes';
import { apiFetch } from './apiFetch';

export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 40; // the server's limit
export const SEARCH_RETRY_MS = 500;
const TIMEOUT_MS = 6000;
const REMEMBER_MAX = 50;

// trimmed, control characters dropped (the server does the same)
export const normaliseQuery = (raw: string): string => raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();

export const isSearchable = (q: string): boolean => q.length >= SEARCH_MIN && q.length <= SEARCH_MAX;

export const searchPath = (q: string): string => `/api/search?q=${encodeURIComponent(q)}`;

// Map insertion order = age: when full, the oldest entry goes.
export const remember = <T,>(cache: Map<string, T>, key: string, value: T, max = REMEMBER_MAX): void => {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > max) cache.delete(cache.keys().next().value as string);
};

export type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SearchState = { key: string; status: SearchStatus; results: SearchResult[] };
const START: SearchState = { key: '', status: 'idle', results: [] };

// What to show for the query now: nothing when it is too short, "loading" while the state belongs to an older query (a stale answer is ignored).
export const viewOf = (state: SearchState, q: string, searchable: boolean): { status: SearchStatus; results: SearchResult[] } => {
  if (!searchable) return { status: 'idle', results: [] };
  return state.key === q.toLowerCase() ? state : { status: 'loading', results: [] };
};

// A network error (no status), a timeout or a 5xx may pass; a 4xx (429 included) or an unreadable body would only be said again.
const retryable = (err: unknown): boolean => {
  const status = (err as { status?: number } | null)?.status;
  return status === undefined ? !(err instanceof SyntaxError) : status >= 500;
};

// One lookup: a second try after a short wait, and not a word once the query is cancelled (an abort is not a failure).
export const lookup = async (q: string, signal: AbortSignal, done: (status: 'ready' | 'error', results: SearchResult[]) => void): Promise<void> => {
  const get = () => apiFetch<SearchResponse>(searchPath(q), { signal, timeoutMs: TIMEOUT_MS });
  try {
    const res = await get().catch(async (err: unknown) => {
      if (signal.aborted || !retryable(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, SEARCH_RETRY_MS));
      signal.throwIfAborted();
      return get();
    });
    done('ready', Array.isArray(res.results) ? res.results : []);
  } catch {
    if (!signal.aborted) done('error', []);
  }
};

const answers = new Map<string, SearchResult[]>();

// enabled=false (the list is closed) stops new requests and keeps what was found
export const useSymbolSearch = (query: string, enabled: boolean) => {
  const q = normaliseQuery(query);
  const key = q.toLowerCase();
  const searchable = isSearchable(q);
  const [state, setState] = useState<SearchState>(START);

  useEffect(() => {
    if (!enabled || !searchable) return;
    const hit = answers.get(key);
    if (hit) return setState({ key, status: 'ready', results: hit });
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      void lookup(q, ctrl.signal, (status, results) => {
        if (status === 'ready') remember(answers, key, results);
        setState({ key, status, results });
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [q, key, enabled, searchable]);

  return viewOf(state, q, searchable);
};
