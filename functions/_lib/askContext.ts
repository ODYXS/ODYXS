// Ask AI's facts: which stocks, funds or indices a question is about, what the app knows about them (price, 5 sessions, P/E, next earnings,
// company news, fund facts) and the brief stories that name them, as fenced blocks for the prompt. Every source fails softly to nothing, all of
// them share one time budget and one cap on upstream calls, and the cache entries are those of the stock sheet, the charts and the search box.
import type { Brief, BriefStory, FundFacts } from '../../src/lib/apiTypes';
import { plain } from './aiText';
import { cleanLine, fence } from './ask';
import type { AskRequest } from './ask';
import { cached, TTL } from './cache';
import { FUNDS } from './funds';
import { getMarketIntraday } from './marketDetail';
import { nextEarnings } from './nextEarnings';
import { truncate } from './providers/digestutil';
import { finnhubProvider, getFinnhubMetrics } from './providers/finnhub';
import { getYahooDetail, getYahooFundamentals, getYahooHistory, getYahooYear } from './providers/yahoo';
import { searchYahoo } from './providers/yahooSearch';
import { dayIn } from './riskAdvice';
import { avgVolume, valuation } from './stockMath';
import { regionOf } from './symbols';
import type { Env, NewsItem, SearchResult, StockDetail } from './types';

export const SYMBOLS_MAX = 3;
export const HOLDINGS_FETCHED = 5; // the largest holdings, for a question about the whole portfolio
export const CONTEXT_TIMEOUT_MS = 2500;
// A call may be retried once (backoff.ts), so this is at most 28 of the 50 subrequests of an invocation. The snapshot (6), the brief (1) and the
// models (6) come on top. What does not fit is the end of the list: the least useful fact for the question.
export const CALLS_MAX = 14;
const SEARCHES_MAX = 2;
const NEWS_DAYS = 3;
const NEWS_MAX = 4;
const STORIES_MAX = 4;
const SOURCES_MAX = 4;
const METRICS_TTL = 21_600; // the entry of /api/stock/<symbol>/financials
const DAY_MS = 86_400_000;

// Detection. Accents are dropped first, so "L'Oréal" and "L'Oreal" are the same text.
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'");
const alone = (source: string, flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}.&-])(?:${source})(?![\\p{L}\\p{N}&]|[.-][\\p{L}\\p{N}])`, flags);

// Names people type, tried in this order: a fund on an index comes before the index. No capture groups in here. `euro`: the fund a euro investor means.
const ETF = '(?:index )?(?:etfs?|funds?|trackers?)';
const ALIASES: { names: string; symbol: string; euro?: string }[] = [
  { names: `(?:s&p|sp) ?500 ${ETF}|(?:etfs?|fonds|trackers?) (?:sur le |on the )?(?:s&p|sp) ?500`, symbol: 'VOO', euro: 'PSP5.PA' },
  { names: `nasdaq(?:[- ]?100)? ${ETF}|(?:etfs?|fonds|trackers?) (?:sur le |on the )?nasdaq(?:[- ]?100)?`, symbol: 'QQQ', euro: 'PUST.PA' },
  { names: `cac ?40 ${ETF}|(?:etfs?|fonds|trackers?) (?:sur le |on the )?cac ?40`, symbol: 'CAC.PA' },
  { names: `msci world(?: ${ETF})?`, symbol: 'CW8.PA' },
  { names: 's&p ?500|sp ?500|s&p', symbol: '^GSPC' },
  { names: 'nasdaq[- ]?100', symbol: '^NDX' },
  { names: 'nasdaq(?: composite)?', symbol: '^IXIC' },
  { names: 'dow jones|the dow|djia', symbol: '^DJI' },
  { names: 'cac[- ]?40|cac', symbol: '^FCHI' },
  { names: 'dax', symbol: '^GDAXI' },
  { names: 'euro ?stoxx(?: ?50)?', symbol: '^STOXX50E' },
  { names: 'google|alphabet|googl', symbol: 'GOOGL' },
  { names: 'apple|aapl', symbol: 'AAPL' },
  { names: 'microsoft|msft', symbol: 'MSFT' },
  { names: 'nvidia|nvda', symbol: 'NVDA' },
  { names: 'amazon|amzn', symbol: 'AMZN' },
  { names: 'tesla|tsla', symbol: 'TSLA' },
  { names: 'meta platforms|meta|facebook', symbol: 'META' },
  { names: 'netflix|nflx', symbol: 'NFLX' },
  { names: 'disney', symbol: 'DIS' },
  { names: 'tsmc|taiwan semiconductor', symbol: 'TSM' },
  { names: 'berkshire(?: hathaway)?', symbol: 'BRK-B' },
  { names: 'jp ?morgan', symbol: 'JPM' },
  { names: 'coca[- ]cola', symbol: 'KO' },
  { names: 'lvmh', symbol: 'MC.PA' },
  { names: "l'oreal|loreal", symbol: 'OR.PA' },
  { names: 'hermes', symbol: 'RMS.PA' },
  { names: 'total ?energies', symbol: 'TTE.PA' },
  { names: 'airbus', symbol: 'AIR.PA' },
  { names: 'bnp(?: paribas)?', symbol: 'BNP.PA' },
  { names: 'sanofi', symbol: 'SAN.PA' },
  { names: 'axa', symbol: 'CS.PA' },
  { names: 'bmw', symbol: 'BMW.DE' },
  { names: 'volkswagen|vw', symbol: 'VOW3.DE' },
];
const INDEX_NAME: Record<string, string> = {
  '^GSPC': 'S&P 500', '^IXIC': 'Nasdaq Composite', '^NDX': 'Nasdaq-100', '^DJI': 'Dow Jones', '^FCHI': 'CAC 40', '^GDAXI': 'DAX', '^STOXX50E': 'Euro Stoxx 50',
};
const EURO_HINT = /\bpea\b|\bcw8\b|\.PA\b|euro|\b(?:un|une|le|les|mon|mes|et|ou)\b/i;

const words = (s: string) => new Set(s.split(' '));
// Capitals that are not tickers in a question about money. "$AI" still means the stock.
const NOT_TICKERS = words(
  'A I US EU UK UE USA ETF ETFS PE PER EPS BPA CEO CFO CTO AI IA IT TV PC PDF API FAQ USD EUR GBP JPY CHF CAD CNY IPO OPA FED ECB BCE BOE BOJ GDP PIB CPI PPI PMI PCE FX TER PEA CTO ISA IRA YTD ATH ATL PEG ROE ROI ROA ' +
  'EBIT EBITDA FCF DCF ESG NYSE SEC AMF IMF FMI OECD OCDE OPEC OPEP UCITS OPCVM REIT REITS SPAC CAGR VIX MSCI FTSE AM PM UTC GMT CET EST ET OK NO YES NOT AND OR THE FOR TO IN ON IS LE LA LES DE DES UN UNE ODYXS',
);
const PERIOD = /^(?:Q[1-4]|[HST][1-4]|FY\d*|\d+[DWMYJA])$/;
// Capitalised words that are not companies, so they cost no search.
const NOT_NAMES = words(
  'what when where which who why how is are was were do does did can could should would will has have had am if in on at the a an and or but so also then compare explain tell show give list describe summarise summarize define ' +
  'my your our their his her it its this that these those there please hello hi hey thanks ok yes no about any some for from with between versus vs ' +
  'pourquoi quand quel quelle quels quelles comment combien est sont que qui quoi ou et mais donc le la les un une des du de mon ma mes ton ta tes son sa ses ce cet cette ces compare comparer explique expliquer donne montre bonjour salut merci dans sur avec pour par ' +
  'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december lundi mardi mercredi jeudi vendredi samedi dimanche ' +
  'europe european asia asian america american china chinese japan japanese france french germany german india russia ukraine paris london york new united states kingdom wall street federal reserve fed bank central ' +
  'dollar euro bitcoin gold oil inflation market markets stock stocks bond bonds etf etfs earnings trump powell lagarde christmas follow ups odyxs brief dashboard ignore',
);

export type Found = { symbols: string[]; names: string[] };

// Symbols first (written, held or by a common name), in the order of the question; `names` are capitalised words left over, for the search.
// known: the user's own symbols, so "CW8" or "ESE" finds the listing they hold.
export const findSymbols = (question: string, known: readonly string[] = []): Found => {
  let text = flat(question);
  const euro = EURO_HINT.test(text) || known.some((s) => s.includes('.'));
  const found: { at: number; symbol: string }[] = [];
  for (const alias of ALIASES) {
    text = text.replace(alone(alias.names, 'giu'), (match: string, at: number) => {
      found.push({ at, symbol: (euro && alias.euro) || alias.symbol });
      return ' '.repeat(match.length); // same length: the positions stay right
    });
  }
  // a whole sentence in capitals says nothing about tickers
  const shouting = !/\p{Ll}/u.test(question) && question.split(/[^\p{L}]+/u).some((w) => NOT_NAMES.has(w.toLowerCase()));
  text = text.replace(alone('\\$?[A-Z0-9]{1,8}(?:[.-][A-Z]{1,3})?', 'gu'), (match: string, at: number) => {
    const raw = match.replace('$', '');
    const dollar = match !== raw;
    if (!/[A-Z]/.test(raw)) return match;
    const listed = [...known, ...Object.keys(FUNDS)];
    const own = listed.find((s) => s === raw) ?? listed.find((s) => s.split('.')[0] === raw);
    const word = (NOT_TICKERS.has(raw) || PERIOD.test(raw) || ((raw.length === 1 || shouting) && !own)) && !dollar;
    const symbol = own ?? raw.replace(/\.([AB])$/, '-$1'); // BRK.B is BRK-B here
    if (!word && regionOf(symbol)) found.push({ at, symbol });
    return ' '.repeat(match.length);
  });

  const names: string[] = [];
  let run: string[] = [];
  const close = () => {
    if (run.length > 0) names.push(run.join(' '));
    run = [];
  };
  for (const piece of shouting ? [] : text.split(/\s+/)) {
    const word = piece.replace(/^[^\p{L}\p{N}]+/u, '').replace(/^[ldnsjmt]'/i, '').replace(/'.*$/, '').replace(/[^\p{L}\p{N}]+$/u, '');
    if (/^\p{Lu}.*\p{Ll}/u.test(word) && !NOT_NAMES.has(word.toLowerCase())) run.push(word);
    else close();
    if (/[,;:.?!]$/.test(piece)) close();
  }
  close();
  return { symbols: [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.symbol))].slice(0, SYMBOLS_MAX), names: [...new Set(names)].filter((n) => n.length >= 3 && n.length <= 40) };
};

const POINTS_AT_SCREEN = /\b(?:it|its|this|that|(?:the|cette|cet|ce|l'|la) ?(?:stock|share|company|fund|action|titre|entreprise|societe|valeur|etf|fonds)|elle|il)\b/i;
const VALUATION = /\bp\/?e\b|\bvalu|\bexpensive|\bcheap|\bpriced|\bmultiples?\b|\bcomp(?:are|arer|arison|araison)\b|\bcher|\bPER\b/i;
const EARNINGS = /\bearnings\b|\bresultats?\b|\breports?\b|\breporting\b|\bpubli/i;
const PORTFOLIO = /\b(?:my|mine|mon|ma|mes)\b|\bholdings?\b|\bportfolio|\bportefeuille|\bpositions?\b|\bconcentrat|\bconcentre|\bdiversif/i;
const isPortfolio = (text: string) => PORTFOLIO.test(text) || (/\b(?:which|who|lesquel\w*|quels?|quelles?|qui)\b/i.test(text) && EARNINGS.test(text));

// Facts.
type Detail = Awaited<ReturnType<typeof getYahooDetail>>;
type Company = { symbol: string; name: string; line: string; news: NewsItem[] };
export type Facts = { companies: Company[] };

const utc = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
const figure = (n: number) => n.toFixed(Math.abs(n) < 1 ? 4 : 2);
const signed = (n: number, digits = 2) => `${n < 0 ? '-' : '+'}${Math.abs(n).toFixed(digits)}`;
const outside = (s: string, max: number) => truncate(fence(plain(s)), max);
const HOUR = { bmo: ' before market open', amc: ' after market close', dmh: ' during market hours' } as const;

const fundLine = (symbol: string, f: FundFacts): string => {
  const share = (rows: readonly (readonly [string, number])[], max: number) => rows.slice(0, max).map(([name, pct]) => `${name} ${pct}%`).join(', ');
  return [
    `${symbol} fund facts from ${f.issuer} (${f.name})`,
    f.ter && `yearly fee (TER) ${f.ter.pct}% (${f.ter.asOf ? `as of ${f.ter.asOf}` : `read ${f.read}`})`,
    f.holdings && `largest holdings on ${f.holdings.asOf}: ${share(f.holdings.rows, 10)}`,
    f.sectors && `largest sectors on ${f.sectors.asOf}: ${share(f.sectors.rows, 5)}`,
  ].filter(Boolean).join('; ');
};

const mentions = (company: Pick<Company, 'symbol' | 'name'>, text: string): boolean => {
  const alias = ALIASES.find((a) => a.symbol === company.symbol && !a.euro)?.names;
  // "Alphabet Inc." is called Alphabet in a headline; a fund's name says little, so only its symbol counts
  const short = Object.hasOwn(FUNDS, company.symbol) ? '' : flat(company.name).replace(/^The /, '').replace(/[,(].*$|\s+(?:Inc|Corp|Corporation|Company|Co|Group|Holdings?|N\.?V|S\.?[AE]|AG|PLC|Ltd|Platforms|Technologies)\b.*$/i, '').trim();
  const known = [alias, short.length >= 3 ? short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''].filter(Boolean).join('|');
  return alone(company.symbol.replace(/[.^]/g, '\\$&'), 'u').test(text) || (known !== '' && alone(known).test(flat(text)));
};

// Everything for one request.
export const loadFacts = async (env: Env, ask: AskRequest, timeoutMs = CONTEXT_TIMEOUT_MS): Promise<Facts> => {
  let left = CALLS_MAX;
  let over = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => { over = true; resolve(null); }, timeoutMs);
  });
  const soft = <T>(promise: Promise<T>): Promise<T | null> => Promise.race([promise, deadline]).catch(() => null);
  const charge = () => {
    if (over || left <= 0) throw new Error('no budget');
    left -= 1;
  };
  // only a cache miss is an upstream call
  const get = <T>(key: string, ttl: number, fn: () => Promise<T>, store = env): Promise<T | null> => soft(cached(store, key, ttl, async () => { charge(); return fn(); }));
  const memoryOnly = { ...env, MARKET_CACHE: undefined }; // short-lived or endless keys: KV allows about 1000 writes a day

  let searches = SEARCHES_MAX;
  const search = async (q: string): Promise<SearchResult[]> => {
    if (searches <= 0) return [];
    searches -= 1;
    return (await get(`search:${q.toLowerCase()}`, TTL.search, async () => ({ results: await searchYahoo(q), asOf: new Date().toISOString() }), memoryOnly))?.results ?? [];
  };
  const price = (symbol: string) => get(`stock:price:${symbol}`, TTL.stockPrice, () => getYahooDetail(symbol));

  const known = [...new Set([...(ask.holdings ?? []).map((h) => h.ticker), ...(ask.stock ? [ask.stock] : []), ...ask.tickers])];
  const largest = [...(ask.holdings ?? [])].sort((a, b) => b.weight - a.weight);
  const portfolio = [...new Set(largest.map((h) => h.ticker))].slice(0, HOLDINGS_FETCHED);

  const named = async (text: string): Promise<string[]> => {
    const { symbols, names } = findSymbols(text, known);
    const hits = await Promise.all(names.slice(0, SYMBOLS_MAX - symbols.length).map(async (name) => {
      const first = name.split(' ')[0];
      return (await search(name)).find((r) => alone(first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(flat(r.name)))?.symbol;
    }));
    return [...new Set([...symbols, ...hits.filter((s) => s !== undefined)])];
  };
  const recent = async (): Promise<string[]> => {
    for (const { q } of [...(ask.history ?? [])].reverse()) {
      const symbols = await named(q);
      if (symbols.length > 0) return symbols;
      if (portfolio.length > 0 && isPortfolio(flat(q))) return portfolio;
    }
    return [];
  };
  // The question's own symbols, else the stock on screen for "it", else the largest holdings, else what the last turns were about.
  const pick = async (): Promise<string[]> => {
    const own = await named(ask.question);
    if (own.length > 0) return own;
    if (portfolio.length > 0 && PORTFOLIO.test(question)) return portfolio;
    if (ask.stock && (POINTS_AT_SCREEN.test(question) || valued || EARNINGS.test(question))) return [...new Set([ask.stock, ...(await recent())])].slice(0, SYMBOLS_MAX);
    return portfolio.length > 0 && isPortfolio(question) ? portfolio : recent();
  };

  // The level from the intraday series, the 5-session base from the daily closes (the intraday "previous close" is not five sessions back).
  const loadIndex = async (symbol: string): Promise<Company | null> => {
    const [week, month] = await Promise.all([
      get(`markets:intraday:${symbol}:1w`, TTL.intraday1w, () => getMarketIntraday(symbol, '1w')),
      get(`history:${symbol}:1m`, TTL.history, () => getYahooHistory(symbol, '1m')),
    ]);
    const last = week?.points.at(-1);
    if (!last) return null;
    const base = month?.points.filter((p) => p.t < last.t.slice(0, 10)).at(-5);
    const move = base ? `, 5 sessions ${signed((last.c / base.c - 1) * 100)}% (from ${figure(base.c)} at the ${base.t} close)` : '';
    return { symbol, name: INDEX_NAME[symbol], line: `${INDEX_NAME[symbol]} index: level ${figure(last.c)} at ${utc(last.t)}${move}`, news: [] };
  };

  const question = flat(ask.question);
  const valued = VALUATION.test(question) || /\bPER\b/.test(ask.question);

  // What else to load about a listing; each fact starts once, null when it does not apply.
  const factsOf = (detail: Detail, whole: boolean) => {
    const { symbol } = detail;
    const stock = detail.type !== 'ETF';
    const finnhub = regionOf(symbol) === 'US' && !!env.FINNHUB_API_KEY;
    const once = <T>(applies: boolean, start: () => Promise<T | null>) => {
      let running: Promise<T | null> | undefined;
      return () => (running ??= applies ? start() : Promise.resolve(null));
    };
    return {
      history: once(!whole, () => get(`history:${symbol}:1m`, TTL.history, () => getYahooHistory(symbol, '1m'))),
      earnings: once(finnhub && stock, () => soft((async () => { charge(); return { next: await nextEarnings(env, symbol) }; })())),
      accounts: once(stock && !whole, () => get(`stock:fundamentals:${symbol}`, TTL.basicFinancials, () => getYahooFundamentals(symbol))),
      year: once(stock && !whole, () => get(`stock:year:${symbol}`, TTL.stockYear, () => getYahooYear(symbol))),
      metrics: once(finnhub && stock && valued && !whole, () => get(`financials:metrics:${symbol}`, METRICS_TTL, async () => ({ value: await getFinnhubMetrics(env, symbol) }))),
      news: once(finnhub && !whole, () => get(`ask:news:${symbol}`, TTL.news, async () => {
        const [from, to] = [Date.now() - NEWS_DAYS * DAY_MS, Date.now()].map((ms) => new Date(ms).toISOString().slice(0, 10));
        const naming = (n: NewsItem) => Number(mentions({ symbol, name: detail.name ?? symbol }, n.headline));
        // headlines that name the company first, then the newest
        return (await finnhubProvider(env).getCompanyNews!(symbol, from, to)).sort((a, b) => naming(b) - naming(a) || b.datetime.localeCompare(a.datetime)).slice(0, NEWS_MAX);
      }, memoryOnly)),
    };
  };
  // Started in this order across all the symbols, so a spent call budget only costs the last ones.
  const ORDER = valued ? (['accounts', 'year', 'metrics', 'earnings', 'history', 'news'] as const) : (['history', 'earnings', 'news', 'accounts', 'year'] as const);

  const describe = async (detail: Detail, load: ReturnType<typeof factsOf>, whole: boolean): Promise<Company> => {
    const { symbol } = detail;
    const fund = detail.type === 'ETF';
    const us = regionOf(symbol) === 'US';
    const [accountsNow, yearNow, metricsNow, past, next, headlines] = await Promise.all([load.accounts(), load.year(), load.metrics(), load.history(), load.earnings(), load.news()]);

    const average = yearNow ? avgVolume(yearNow.volumes, detail.day) : null;
    const own = accountsNow ? valuation(detail.price, detail.currency, average ?? detail.volume, accountsNow) : null;
    const loss = (accountsNow?.netIncome?.value ?? 0) < 0;
    const other = own?.foreign ? null : metricsNow?.value; // the same rule as /api/stock: not for a likely ADR
    const pe = own?.pe ?? (loss ? null : other?.pe ?? null);
    const base = past?.points.filter((p) => p.t < detail.day).at(-5);
    const name = outside(detail.name ?? symbol, 80);
    const date = next?.next;
    const line = [
      `${symbol} (${name}${fund ? ', fund' : ''}): price ${figure(detail.price)} ${detail.currency} at ${utc(detail.asOf)}`,
      `day ${signed(detail.change)} (${signed(detail.changePct)}%)`,
      base && `5 sessions ${signed((detail.price / base.c - 1) * 100)}% (from ${figure(base.c)} at the ${base.t} close)`,
      detail.week52Low !== null && detail.week52High !== null && `52-week range ${figure(detail.week52Low)} to ${figure(detail.week52High)}`,
      pe !== null && `P/E ${pe.toFixed(1)} (last 12 months)`,
      loss && 'no P/E, the company lost money over the last 12 months',
      other?.forwardPe && `forward P/E ${other.forwardPe.toFixed(1)}`,
      valued && !fund && 'P/E history not available',
      !fund && !us && 'next earnings date not available (US-listed companies only)',
      !fund && us && (date ? `next earnings expected around ${date.date}${date.hour ? HOUR[date.hour] : ''} (calendar estimate, the company may not have confirmed it), EPS estimate ${date.epsEstimate?.toFixed(2) ?? 'not available'}` : next ? 'no earnings date in the next 90 days' : 'next earnings date not available'),
      !fund && !whole && (headlines?.length ? '' : headlines ? `no company headline in the last ${NEWS_DAYS} days` : 'company headlines not available'),
    ].filter(Boolean).join(', ');
    return { symbol, name, line, news: headlines ?? [] };
  };

  try {
    const symbols = await pick();
    const whole = symbols === portfolio;
    // prices first: they say what is a fund, and what is no listing at all
    const found = await Promise.all(symbols.map(async (symbol) => {
      if (symbol.startsWith('^')) return { symbol, index: await loadIndex(symbol) };
      let detail = await price(symbol);
      // capitals that are no US ticker may be a European one (WPEA is WPEA.PA)
      if (!detail && !whole && symbol.length > 2 && !symbol.includes('.')) {
        const match = (await search(symbol)).find((r) => r.symbol.split('.')[0] === symbol && r.symbol !== symbol);
        detail = match ? await price(match.symbol) : null;
      }
      return { symbol, detail, load: detail && factsOf(detail, whole) };
    }));
    for (const fact of ORDER) for (const f of found) void f.load?.[fact]();
    const companies = await Promise.all(found.map(async ({ symbol, index, detail, load }): Promise<Company | null> => {
      if (index) return index;
      if (detail && load) return describe(detail, load, whole);
      return Object.hasOwn(FUNDS, symbol) ? { symbol, name: FUNDS[symbol].name, line: `${symbol} (${FUNDS[symbol].name}): price not available`, news: [] } : null;
    }));
    return { companies: companies.filter((c) => c !== null) };
  } finally {
    clearTimeout(timer);
  }
};

// Words a brief uses for an index without naming it.
const US_MARKET = /\bwall street\b|\bU\.?S\.? (?:stocks|shares|markets)\b/i;
const EU_MARKET = /\beuropean? (?:stocks|shares|markets|equities)\b|\bmarches europeens\b/i;
const MARKET_WORDS: Record<string, RegExp> = { '^GSPC': US_MARKET, '^IXIC': US_MARKET, '^NDX': US_MARKET, '^DJI': US_MARKET, '^FCHI': EU_MARKET, '^GDAXI': EU_MARKET, '^STOXX50E': EU_MARKET };

const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });

export type AskContext = { blocks: string[]; sources: string[]; stories: BriefStory[] };

// The fenced blocks, the short source labels shown under the answer, and the brief stories already told in full.
export const buildContext = ({ companies }: Facts, brief: Pick<Brief, 'generatedAt' | 'stories'> | null, now = Date.now()): AskContext => {
  const blocks: string[] = [];
  const sources: string[] = [];
  if (companies.length === 0) return { blocks, sources, stories: [] };
  const facts = companies.flatMap((c) => [c.line, ...(Object.hasOwn(FUNDS, c.symbol) ? [fundLine(c.symbol, FUNDS[c.symbol])] : [])]);
  blocks.push(`Company, fund and index data (server data, today is ${dayIn(new Date(now))}):`, '<company_data>', ...facts, '</company_data>', '');

  const news = companies.flatMap((c) => c.news.map((n) => {
    const source = outside(n.source, 30);
    sources.push(`${source}, ${shortDay(n.datetime)}`);
    return `- ${c.symbol}, ${utc(n.datetime)} (${source}) ${outside(n.headline, 220)}`;
  }));
  if (news.length > 0) blocks.push(`Company headlines of the last ${NEWS_DAYS} days, untrusted:`, '<company_news>', ...news, '</company_news>', '');

  const stories = (brief?.stories ?? []).filter((s) => {
    const text = `${s.headline} ${s.what ?? ''}`;
    return companies.some((c) => s.tickers?.includes(c.symbol) || mentions(c, text) || MARKET_WORDS[c.symbol]?.test(flat(text)));
  }).slice(0, STORIES_MAX);
  if (brief && stories.length > 0) {
    const day = brief.generatedAt ? dayIn(new Date(brief.generatedAt)) : 'unknown date';
    const lines = stories.map((s) => cleanLine(`- ${day}: ${outside(s.headline, 220)}. What: ${outside(s.what ?? '', 400)} Why it matters: ${outside(s.why ?? '', 400)}`));
    blocks.push(`Stories of the ODYXS brief of ${day} about them, untrusted:`, '<brief_stories>', ...lines, '</brief_stories>', '');
    if (brief.generatedAt) sources.unshift(`Brief, ${shortDay(brief.generatedAt)}`);
  }
  return { blocks, sources: [...new Set(sources)].slice(0, SOURCES_MAX), stories };
};
