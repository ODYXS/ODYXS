// Two-layer cache: in-memory Map per isolate, plus KV (MARKET_CACHE) when bound and the TTL is long enough.
import type { Env } from './types';

export const TTL = { quotes: 60, fx: 21600, basicFinancials: 86400, news: 900, earnings: 21600, recommendations: 21600, digest: 1800, history: 21600, search: 3600, names: 604800, profiles: 2592000, stockPrice: 60, stockYear: 21600, intraday1d: 60, intraday1w: 600 } as const;

// KV free tier allows ~1000 writes a day, so short-lived entries (quotes) stay in memory only.
const KV_MIN_TTL = 900;
const MEM_MAX = 500;
const mem = new Map<string, { value: unknown; expires: number }>();

export const clearMemoryCache = () => mem.clear();

export const cached = async <T>(env: Env, key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> => {
  const hit = mem.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const kv = ttlSeconds >= KV_MIN_TTL ? env.MARKET_CACHE : undefined;
  let value: T | null = null;
  try {
    value = (await kv?.get<T>(key, 'json')) ?? null;
  } catch {
    // KV trouble must not break the request: fall through to the provider.
  }
  if (value === null) {
    value = await fn();
    try {
      await kv?.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
    } catch {
      // same: a failed write only costs a later cache miss.
    }
  }
  if (mem.size >= MEM_MAX) mem.delete(mem.keys().next().value as string);
  mem.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  return value;
};

// A value that is written and read separately (the news brief and its buffer): KV when bound, else the Cache API (per location, and only
// effective on a custom domain), and always this isolate's memory, so a storage failure never means rebuilding on every request.
type Stored<T> = { value: T; expires: number };
const cacheApi = (): Cache | undefined => (typeof caches === 'undefined' ? undefined : caches.default);
const cacheUrl = (key: string) => `https://shared-cache.invalid/${encodeURIComponent(key)}`;

export const loadShared = async <T>(env: Env, key: string): Promise<T | null> => {
  let hit: Stored<T> | null | undefined;
  try {
    hit = env.MARKET_CACHE ? await env.MARKET_CACHE.get<Stored<T>>(key, 'json') : await (await cacheApi()?.match(cacheUrl(key)))?.json<Stored<T>>();
  } catch {
    // storage trouble: memory below
  }
  if (!hit || hit.expires <= Date.now()) hit = mem.get(key) as Stored<T> | undefined;
  return hit && hit.expires > Date.now() ? hit.value : null;
};

export const saveShared = async <T>(env: Env, key: string, value: T, ttlSeconds: number): Promise<void> => {
  const stored: Stored<T> = { value, expires: Date.now() + ttlSeconds * 1000 };
  if (mem.size >= MEM_MAX) mem.delete(mem.keys().next().value as string);
  mem.set(key, stored);
  try {
    const body = JSON.stringify(stored);
    if (env.MARKET_CACHE) await env.MARKET_CACHE.put(key, body, { expirationTtl: ttlSeconds });
    else await cacheApi()?.put(cacheUrl(key), new Response(body, { headers: { 'Cache-Control': `max-age=${ttlSeconds}` } }));
  } catch {
    // the memory copy still serves this isolate
  }
};
