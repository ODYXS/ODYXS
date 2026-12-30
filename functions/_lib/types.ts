// Shared types for the server-side market layer. Providers hide behind these, so the UI never knows who answered.

export type Region = 'US' | 'EU';

// One ticker suggestion from /api/search. name is the company or fund name, exchange its display name (NASDAQ, Paris).
export type SearchResult = { symbol: string; name: string; exchange: string; type: 'Equity' | 'ETF'; region: Region };

export type Quote = {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  currency: string;
  asOf: string; // ISO
  source: string;
  type?: 'ETF' | 'Stock'; // Yahoo's instrumentType; left out when unknown or neither
};

export type BasicFinancials = {
  beta: number | null;
  week52High: number | null;
  week52Low: number | null;
};

export type NewsItem = {
  headline: string;
  url: string;
  source: string;
  datetime: string; // ISO
  summary?: string;
};

// Finnhub's `hour`: bmo before market open, amc after market close, dmh during market hours. Anything else is left out.
export type EarningsHour = 'bmo' | 'amc' | 'dmh';

// EPS and revenue are Finnhub's adjusted (non-GAAP) figures. Optional fields are absent, never null, when Finnhub has no value.
export type EarningsEvent = {
  symbol: string;
  date: string;
  epsEstimate: number | null;
  hour?: EarningsHour;
  quarter?: number; // 1 to 4
  year?: number;
  epsActual?: number; // only once the company has reported
  revenueEstimate?: number; // unit not stated by Finnhub, see README
  revenueActual?: number;
};

export type FxRates = {
  base: string;
  rates: Record<string, number>;
  asOf: string;
  source: string;
};

export type DigestSourceId = string; // table id from digest.ts (fed, ecb, ...), or grok / x
export type DigestSourceKind = 'institution' | 'news';
export type DigestCategory = 'Markets' | 'Economy' | 'Central banks' | 'Companies' | 'Regulation'; // one per card, see categories.ts

export type DigestCard = {
  id: string;
  sourceId: DigestSourceId;
  source: string; // display name, e.g. "IMF"
  category: DigestCategory;
  title: string;
  summary: string;
  url: string;
  publishedAt: string; // ISO
};

export type Env = {
  FINNHUB_API_KEY?: string;
  TWELVE_DATA_API_KEY?: string;
  X_BEARER_TOKEN?: string;
  GROK_DIGEST_URL?: string;
  X_RSS_URLS?: string;
  X_CASHTAGS?: string;
  IMF_RSS_URL?: string;
  OECD_RSS_URL?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_MODEL?: string;
  // the daily AI risk check: the same public Supabase URL and anon key the browser uses, read at runtime (never a service key)
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  BRIEF_INGEST_TOKEN?: string; // lets the ODYXS bot publish a brief itself; a shorter one than 32 characters is ignored
  MARKET_CACHE?: KVNamespace;
};

// getQuotes returns only the symbols it answered; it throws when the whole call failed.
// What /stock/profile2 tells us: the headquarters country (ISO 3166 two letters) and the currency of the company's filings (three letters); null = unknown.
export type CompanyProfile = { country: string | null; currency: string | null };

export type MarketDataProvider = {
  id: string;
  supports: (region: Region) => boolean;
  getQuotes: (symbols: string[]) => Promise<Quote[]>;
  getBasicFinancials?: (symbol: string) => Promise<BasicFinancials>;
  getCompanyNews?: (symbol: string, from: string, to: string) => Promise<NewsItem[]>;
  getEarnings?: (from: string, to: string, symbols?: string[]) => Promise<EarningsEvent[]>;
  getProfile?: (symbol: string) => Promise<CompanyProfile>;
};

export type FxProvider = {
  id: string;
  getRates: (base: string, symbols: string[]) => Promise<FxRates>;
};

// configured=false means the operator did not set it up: reported as 'skipped', never fetched.
export type NewsDigestProvider = {
  id: DigestSourceId;
  name: string;
  kind: DigestSourceKind;
  configured: boolean;
  fetchCards: () => Promise<DigestCard[]>;
};

// Ask AI: one model behind a fixed interface. answer() returns plain text or throws a ProviderError; the signal carries the timeout.
// maxTokens replaces the provider's own small output cap (the news brief needs a long answer).
export type AiProviderId = 'gemini' | 'groq';
export type AiProvider = {
  id: AiProviderId;
  configured: boolean; // false = no key: skipped, never fetched
  answer: (system: string, user: string, signal: AbortSignal, maxTokens?: number) => Promise<string>;
  stream: (system: string, user: string, signal: AbortSignal) => AsyncGenerator<string>; // the same answer in pieces; throws like answer()
};

// Daily (or weekly, for 5y) closes of one symbol: t is the exchange's local date, ascending.
export type HistoryRange = '1m' | '3m' | '6m' | '1y' | '5y';
export type HistorySeries = { symbol: string; currency: string; points: { t: string; c: number }[] };

// /api/stock?symbol=NVDA: everything the Stock Deep-Dive needs besides the chart. avgVolume = mean daily volume over about 3 months, today left out.
// marketCap and pe are for stocks only; dividendYield is percent (trailing 12 months paid / price). null = not available.
export type StockDetail = {
  symbol: string; name: string | null; exchange: string | null; type: 'ETF' | 'Stock' | null; currency: string;
  price: number; change: number; changePct: number; asOf: string;
  volume: number | null; avgVolume: number | null;
  dayLow: number | null; dayHigh: number | null; week52Low: number | null; week52High: number | null;
  marketCap: number | null; pe: number | null;
  dividendYield: number | null;
  nextEarnings: { date: string; hour?: EarningsHour; epsEstimate: number | null } | null;
};

// /api/intraday?symbol=NVDA&range=1d|1w: t is an ISO instant.
export type IntradayRange = '1d' | '1w';
export type IntradayResponse = { symbol: string; currency: string; range: IntradayRange; previousClose: number | null; timeZone: string; points: { t: string; c: number }[] };
