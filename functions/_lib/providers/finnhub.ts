// Finnhub (US). UNTESTED against the live API: no key was available, shapes follow its documentation.
// The key goes in the X-Finnhub-Token header, never in the URL. Free tier is documented as 60 calls/min, US stocks (unverified).
import { ProviderError, fetchJson } from '../backoff';
import type { Analysts, EpsSurprise } from '../../../src/lib/apiTypes';
import type { BasicFinancials, EarningsEvent, EarningsHour, Env, MarketDataProvider, NewsItem, Quote } from '../types';
import { isoFromUnix, num, perSymbol } from './util';

const BASE = 'https://finnhub.io/api/v1';

// Finnhub writes class shares with a dot (BRK.B), the canonical form uses a dash.
const toFinnhub = (symbol: string) => symbol.replaceAll('-', '.');

export const parseFinnhubQuote = (symbol: string, body: unknown): Quote => {
  const q = body as Record<string, unknown>;
  const price = num(q?.c);
  const prev = num(q?.pc);
  const t = num(q?.t);
  // Unknown symbols come back as all zeros.
  if (price === null || !price || t === null || !t) throw new ProviderError('no data');
  const change = num(q.d) ?? (prev === null ? 0 : price - prev);
  const changePct = num(q.dp) ?? (prev ? (change / prev) * 100 : 0);
  return { symbol, price, change, changePct, currency: 'USD', asOf: isoFromUnix(t), source: 'finnhub' };
};

// Finnhub documents `country` as the headquarters country without stating the format; in practice an ISO 3166 two-letter code. Anything else is ignored.
export const parseFinnhubCountry = (body: unknown): string | null => {
  const country = (body as { country?: unknown } | null)?.country;
  const code = typeof country === 'string' ? country.trim().toUpperCase() : '';
  return /^[A-Z]{2}$/.test(code) ? code : null;
};

// `currency` is documented as "Currency used in company filings", format not guaranteed. Exactly three ASCII letters (upper-cased) or ignored.
export const parseFinnhubCurrency = (body: unknown): string | null => {
  const currency = (body as { currency?: unknown } | null)?.currency;
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : null;
};

const HOURS: readonly string[] = ['bmo', 'amc', 'dmh'];
const intIn = (v: unknown, min: number, max: number): number | undefined => {
  const n = num(v);
  return n !== null && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

// One row of the calendar. A missing symbol or date drops the row; every other field is optional and a null, NaN or odd value is left out.
export const parseEarningsRow = (e: Record<string, unknown>): EarningsEvent[] => {
  if (typeof e?.symbol !== 'string' || typeof e.date !== 'string') return [];
  const hour = typeof e.hour === 'string' ? e.hour.trim().toLowerCase() : '';
  const [epsActual, revenueEstimate, revenueActual] = [num(e.epsActual), num(e.revenueEstimate), num(e.revenueActual)];
  const [quarter, year] = [intIn(e.quarter, 1, 4), intIn(e.year, 1900, 2200)];
  return [{
    symbol: e.symbol, date: e.date, epsEstimate: num(e.epsEstimate),
    ...(HOURS.includes(hour) ? { hour: hour as EarningsHour } : {}),
    ...(quarter !== undefined ? { quarter } : {}),
    ...(year !== undefined ? { year } : {}),
    ...(epsActual !== null ? { epsActual } : {}),
    ...(revenueEstimate !== null ? { revenueEstimate } : {}),
    ...(revenueActual !== null ? { revenueActual } : {}),
  }];
};

export const finnhubProvider = (env: Env): MarketDataProvider => {
  const headers = { 'X-Finnhub-Token': env.FINNHUB_API_KEY ?? '' };
  const get = (path: string, params: Record<string, string>) => fetchJson(`${BASE}${path}?${new URLSearchParams(params)}`, { headers });

  return {
    id: 'finnhub',
    supports: (region) => region === 'US' && !!env.FINNHUB_API_KEY,
    getQuotes: (symbols) => perSymbol(symbols, async (symbol) => parseFinnhubQuote(symbol, await get('/quote', { symbol: toFinnhub(symbol) }))),
    getBasicFinancials: async (symbol): Promise<BasicFinancials> => {
      const m = ((await get('/stock/metric', { symbol: toFinnhub(symbol), metric: 'all' })) as { metric?: Record<string, unknown> })?.metric ?? {};
      return { beta: num(m.beta), week52High: num(m['52WeekHigh']), week52Low: num(m['52WeekLow']) };
    },
    getCompanyNews: async (symbol, from, to): Promise<NewsItem[]> => {
      const items = (await get('/company-news', { symbol: toFinnhub(symbol), from, to })) as Record<string, unknown>[];
      if (!Array.isArray(items)) throw new ProviderError('unexpected response');
      return items.flatMap((n) => {
        const ts = num(n.datetime);
        if (typeof n.headline !== 'string' || typeof n.url !== 'string' || ts === null) return [];
        return [{ headline: n.headline, url: n.url, source: typeof n.source === 'string' ? n.source : 'finnhub', datetime: isoFromUnix(ts), summary: typeof n.summary === 'string' && n.summary ? n.summary : undefined }];
      });
    },
    getProfile: async (symbol) => {
      const body = await get('/stock/profile2', { symbol: toFinnhub(symbol) });
      return { country: parseFinnhubCountry(body), currency: parseFinnhubCurrency(body) };
    },
    getEarnings: async (from, to, symbols): Promise<EarningsEvent[]> => {
      const calls = symbols?.length ? symbols.map((s) => ({ from, to, symbol: toFinnhub(s) })) : [{ from, to }];
      const pages = await Promise.all(calls.map((p) => get('/calendar/earnings', p)));
      return pages.flatMap((page) =>
        ((page as { earningsCalendar?: Record<string, unknown>[] })?.earningsCalendar ?? []).flatMap(parseEarningsRow),
      );
    },
  };
};

// Market cap and P/E for the stock detail, only used when Yahoo has none. marketCapitalization is documented in millions.
export const parseFinnhubValuation = (body: unknown): { marketCap: number | null; pe: number | null } => {
  const m = (body as { metric?: Record<string, unknown> } | null)?.metric ?? {};
  const [cap, pe] = [num(m.marketCapitalization), num(m.peTTM)];
  return { marketCap: cap !== null && cap > 0 ? cap * 1e6 : null, pe: pe !== null && pe > 0 ? pe : null };
};

export const getFinnhubValuation = async (env: Env, symbol: string) =>
  parseFinnhubValuation(await fetchJson(`${BASE}/stock/metric?${new URLSearchParams({ symbol: toFinnhub(symbol), metric: 'all' })}`, { headers: { 'X-Finnhub-Token': env.FINNHUB_API_KEY ?? '' } }));

// The Financials tab. Three free endpoints (price targets are premium). Metric names are not in Finnhub's published schema and no key was
// available to check them: a name that is wrong or missing only leaves its figure empty.
export type FinnhubMetrics = Record<'pe' | 'forwardPe' | 'peg' | 'ps' | 'pb' | 'evEbitda', number | null>;
export const parseFinnhubMetrics = (body: unknown): FinnhubMetrics => {
  const m = (body as { metric?: Record<string, unknown> } | null)?.metric ?? {};
  const over0 = (name: string) => {
    const n = num(m[name]);
    return n !== null && n > 0 ? n : null; // a multiple of a loss means nothing
  };
  return { pe: over0('peTTM'), forwardPe: over0('forwardPE'), peg: over0('pegTTM'), ps: over0('psTTM'), pb: over0('pbQuarterly'), evEbitda: over0('evEbitdaTTM') };
};

// The Deep Dive tab: the same answer, read for the multiples and for five-year growth (percent a year), which Yahoo's four years cannot give.
// The names are unchecked for the reason above.
export type FinnhubGrowth = Record<'revenue' | 'eps' | 'fcf', number | null>;
export const parseFinnhubDeep = (body: unknown): { multiples: FinnhubMetrics; growth5: FinnhubGrowth } => {
  const m = (body as { metric?: Record<string, unknown> } | null)?.metric ?? {};
  return { multiples: parseFinnhubMetrics(body), growth5: { revenue: num(m.revenueGrowth5Y), eps: num(m.epsGrowth5Y), fcf: num(m.focfCagr5Y) } };
};

// Counts of analysts, the latest month. strongBuy and strongSell are joined to buy and sell.
export const parseFinnhubAnalysts = (body: unknown): Analysts | null => {
  const rows = (Array.isArray(body) ? (body as (Record<string, unknown> | null)[]) : []).flatMap((r) => (typeof r?.period === 'string' ? [{ r, period: r.period }] : []));
  const last = rows.sort((a, b) => b.period.localeCompare(a.period))[0];
  if (!last) return null;
  const count = (name: string) => Math.max(0, num(last.r[name]) ?? 0);
  const out = { period: last.period, buy: count('strongBuy') + count('buy'), hold: count('hold'), sell: count('sell') + count('strongSell') };
  return out.buy + out.hold + out.sell > 0 ? out : null;
};

// Reported against expected EPS, newest first; a quarter without both figures is left out.
export const parseFinnhubSurprises = (body: unknown): EpsSurprise[] =>
  (Array.isArray(body) ? (body as (Record<string, unknown> | null)[]) : []).flatMap((r) => {
    const [actual, estimate, quarter, year] = [num(r?.actual), num(r?.estimate), intIn(r?.quarter, 1, 4), intIn(r?.year, 1900, 2200)];
    return actual === null || estimate === null || quarter === undefined || year === undefined ? [] : [{ quarter, year, actual, estimate }];
  }).sort((a, b) => b.year - a.year || b.quarter - a.quarter).slice(0, 4);

const getFor = <T>(path: string, parse: (body: unknown) => T) => async (env: Env, symbol: string): Promise<T> =>
  parse(await fetchJson(`${BASE}${path}?${new URLSearchParams({ symbol: toFinnhub(symbol), ...(path === '/stock/metric' && { metric: 'all' }) })}`, { headers: { 'X-Finnhub-Token': env.FINNHUB_API_KEY ?? '' } }));
export const getFinnhubMetrics = getFor('/stock/metric', parseFinnhubMetrics);
export const getFinnhubDeep = getFor('/stock/metric', parseFinnhubDeep);
export const getFinnhubAnalysts = getFor('/stock/recommendation', parseFinnhubAnalysts);
export const getFinnhubSurprises = getFor('/stock/earnings', parseFinnhubSurprises);
