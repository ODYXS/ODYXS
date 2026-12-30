// Client copies of the /api/quotes and /api/fx response shapes (server contract). Keep in sync with functions/.
import type { CurrencyCode } from './currency';

export type Quote = {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  currency: string;
  asOf: string; // ISO timestamp
  source: string;
  type?: 'ETF' | 'Stock'; // Yahoo's instrument type; left out when unknown or neither
};

export type QuoteError = { symbol: string; reason: string };

export type QuotesResponse = { quotes: Quote[]; errors: QuoteError[] };

// rates are units of that currency per 1 base
export type FxRates = { base: string; rates: Record<CurrencyCode, number>; asOf: string; source: string };

// /api/recommendations: a rule-based screen of a curated list. Descriptive facts only, never advice.
export type Volatility = 'low' | 'moderate' | 'high';

export type RecommendationNews = { headline: string; url: string; source: string; datetime: string }; // datetime is ISO

export type Recommendation = {
  symbol: string;
  name: string;
  kind: 'ETF' | 'Stock';
  region: 'US' | 'EU';
  price: number | null;
  currency: string;
  beta: number | null;
  volatility: Volatility | null;
  annualisedVolPct: number | null;
  week52Low: number | null;
  week52High: number | null;
  rangePosition: number | null; // 0 = at the 52-week low, 1 = at the high
  rationale: string;
  rules: string[];
  news: RecommendationNews[];
};

export type RecommendationsResponse = { items: Recommendation[]; asOf: string; disclaimer: string };

// /api/digest: headline cards from the configured sources. A source that is not configured comes back as 'skipped'.
export type DigestSourceId = string;
export type DigestSourceKind = 'institution' | 'news';
export type DigestCategory = 'Markets' | 'Economy' | 'Central banks' | 'Companies' | 'Regulation';

export type DigestCard = {
  id: string;
  sourceId: DigestSourceId;
  source: string; // display name
  category?: DigestCategory; // missing only in an answer cached before categories existed
  title: string;
  summary: string;
  url: string;
  publishedAt: string; // ISO
};

export type DigestSource = { id: string; name: string; kind: DigestSourceKind; status: 'ok' | 'skipped' | 'error'; count: number };

export type DigestResponse = { cards: DigestCard[]; sources: DigestSource[]; asOf: string };

// /api/brief: the last 24 h of news as short stories. mode 'rules' = no AI rewrite: headlines and summaries are the publishers' own and `why` is
// general context for that kind of news. On a quiet day stories can be empty and takeaways can be fewer than 3. All text is plain text.
// A bot brief can be up to 96 h old (holidays, when the RSS brief is empty too): generatedAt says so and the page must show that date.
export type BriefGroup = 'macro' | 'tech' | 'markets';

export type BriefStory = {
  id: string;
  group: BriefGroup;
  headline: string;
  what: string;
  why: string;
  tickers: string[]; // Yahoo style, may be empty
  sources: { name: string; url: string }[];
};

export type BriefRawItem = { title: string; url: string; source: string; publishedAt: string }; // publishedAt is ISO

export type Brief = {
  generatedAt: string; // ISO
  windowHours: 24;
  // 'editorial' = the ODYXS bot's brief, formatted by the AI; 'direct' = the bot's brief as it was written, because it could not be formatted;
  // 'ai' | 'rules' = the RSS fallback, used only when the bot wrote nothing in the last 24 h
  mode: 'editorial' | 'direct' | 'ai' | 'rules';
  formatter?: AskProvider; // the AI that wrote the stories, for 'editorial' and 'ai'
  direct?: string; // the bot's plain Markdown text, only in 'direct' (stories and takeaways are then empty)
  takeaways: string[]; // at most 5
  stories: BriefStory[]; // at most 10
  raw: BriefRawItem[]; // RSS fallback: every buffered item, newest first; empty for a bot brief
};

// /api/earnings: US-centric calendar. 'unconfigured' means the server has no market-data key yet.
// date is YYYY-MM-DD. hour: bmo before market open, amc after close, dmh during market hours. EPS and revenue are adjusted (non-GAAP);
// the optional fields are absent when Finnhub has no value. Revenue unit is unverified (see README).
export type EarningsHour = 'bmo' | 'amc' | 'dmh';
export type EarningsEvent = {
  symbol: string;
  date: string;
  epsEstimate: number | null;
  hour?: EarningsHour;
  quarter?: number;
  year?: number;
  epsActual?: number;
  revenueEstimate?: number;
  revenueActual?: number;
};

export type EarningsResponse = { status: 'ok' | 'unconfigured'; events: EarningsEvent[]; from: string; to: string; asOf: string };

// /api/ask (POST): a plain-text AI answer. Errors come back as { error } with 400, 403, 429, 502 or 503.
export type AskProvider = 'gemini' | 'groq';

// Optional in the request: holdings (signed in only, percent of the portfolio, never amounts), the dashboard's risk score, the last turns
// (kept in memory only) and stream: true for text/event-stream.
export const ASK_HOLDINGS_MAX = 10;
export const ASK_HISTORY_MAX = 3;
export const ASK_HISTORY_Q_MAX = 500;
export const ASK_HISTORY_A_MAX = 1200;
export type AskHolding = { ticker: string; weight: number }; // weight 0..100, one decimal
export type AskRisk = { score: number; level: 'low' | 'moderate' | 'elevated' | 'high' }; // score: integer 0..100
export type AskTurn = { q: string; a: string };

// followUps: at most 3, at most 80 characters each. sources: short labels such as "Yahoo, 29 Dec" or "Brief, 29 Dec".
export type AskResponse = { answer: string; provider: AskProvider; disclaimer: string; followUps?: string[]; sources?: string[] };
// One `data:` line of the stream. 'done' carries the final cleaned answer, which replaces the text shown from the deltas.
export type AskStreamEvent = { type: 'delta'; text: string } | ({ type: 'done' } & AskResponse);

// POST /api/brief (publish): body { text, title? }. Errors come back as { error } with 400, 401, 403, 429, 502 or 503.
export type PublishBriefResponse = { ok: true; mode: 'editorial' | 'direct'; brief: Brief };

// POST /api/stress-test: reasons for and against one idea of the Buy Next queue. Percentages and scores only, never an amount.
export type StressSide = { weight: number; score: number | null; topTicker: string | null; topWeight: number; us: number; eu: number }; // 0..100
export type StressTestRequest = {
  ticker: string;
  kind: 'ETF' | 'Stock' | null;
  before: StressSide;
  after: StressSide;
  corePct: number; // target share of broad funds in My Plan
  bufferPct: number | null; // how full the safety buffer is, 0..100; null = not sized
  comfort: 'cautious' | 'balanced' | 'growth';
  metrics: { changePct1y: number | null; from52High: number | null; pe: number | null; volatility: number | null; daysToEarnings: number | null };
  briefHeadlines: string[]; // at most 3 headlines of today's brief that mention the ticker
};
export type StressTestResponse = { good: string[]; bad: string[]; verdict: string; provider: AskProvider; disclaimer: string }; // 2 or 3 bullets each

// /api/history: closes per symbol. t is the exchange's local date (YYYY-MM-DD), ascending; c is the close in `currency`.
// Daily bars for 1m to 1y, weekly for 5y. A symbol that failed is in `errors`, not in `series`.
export type HistoryRange = '1m' | '3m' | '6m' | '1y' | '5y';

export type HistoryPoint = { t: string; c: number };

export type HistorySeries = { symbol: string; currency: string; points: HistoryPoint[] };

export type HistoryError = { symbol: string; reason: string };

export type HistoryResponse = { series: HistorySeries[]; errors: HistoryError[]; range: HistoryRange; asOf: string };

// /api/search (ticker suggestions) and /api/names (company names). Only US and euro-area stocks and ETFs; Yahoo's relevance order.
export type SearchResult = { symbol: string; name: string; exchange: string; type: 'Equity' | 'ETF'; region: 'US' | 'EU' };

export type SearchResponse = { results: SearchResult[]; asOf: string };

// POST /api/positions/parse-screenshot: the body is the image itself. What is not readable is null, never a guess; `check` names the fields to verify.
export type ScreenshotField = 'ticker' | 'quantity' | 'amount' | 'buyPrice' | 'currency' | 'buyDate' | 'fees';
export type ScreenshotPosition = {
  ticker: string | null;
  name: string | null;
  market: 'US' | 'EU' | null;
  quantity: number | null;
  amount: number | null; // total invested
  buyPrice: number | null; // per share: as printed, or worked out from the figures in `derived`
  currency: string | null; // of the amount, the fees and a printed price; a derived price has its own
  buyDate: string | null; // YYYY-MM-DD: as printed, or estimated when `inferred` is set
  fees: number | null;
  check: ScreenshotField[];
  derived: DerivedPrice | null; // set = the buy price is an estimate, not on the image
  inferred: InferredDate | null; // set = the buy date is an estimate from past prices, not on the image
};
// How an estimated buy date was found. traded: the last day the price was inside the day's range; crossed: no such day, the last night the price
// jumped over it; closest: not reached in 5 years, the nearest close. price is the buy price in the currency the ticker trades in.
export type InferredDate = { match: 'traded' | 'crossed' | 'closest'; price: number; currency: string; convertedFrom?: string };
// What an estimated buy price was worked out from, for the note under the field. With a live quote, currentPrice is that quote.
export type DerivedPrice = {
  source: 'derived_from_price_and_pct' | 'derived_from_value_and_pnl' | 'derived_from_value_and_pct' | 'derived_from_price_and_pnl' | 'derived_from_live_quote';
  currency: string; // of the buy price and of every amount here
  currentPrice?: number;
  currentValue?: number;
  pnlAmount?: number;
  pnlPercent?: number;
  accountCurrency?: string; // another currency on the screenshot: the percent then includes exchange-rate moves
};
export type ScreenshotResponse = { positions: ScreenshotPosition[] };

// /api/profiles: for each US symbol the headquarters country (two letters) and the currency of the company's filings (three letters, e.g. USD, CNY).
export type ProfilesResponse = { status: 'ok' | 'unconfigured'; countries: Record<string, string>; currencies: Record<string, string>; errors: { symbol: string; reason: string }[]; asOf: string };

export type NamesResponse = { names: Record<string, string>; sectors: Record<string, string>; errors: { symbol: string; reason: string }[]; asOf: string };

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

// /api/stock/:symbol/financials (second tab of the stock sheet). null = not available, never estimated.
// A multiple uses the price in the answer, unless it has asOf: then it is Yahoo's own figure at that quarter end.
export type Multiple = { value: number | null; asOf?: string };
// One quarter or year. eps = net income / shares outstanding at the period end, in the listing's currency only. The growth is on a year before, percent.
export type FinancialPeriod = { end: string; revenue: number; netIncome: number | null; eps: number | null; revenueGrowth: number | null; epsGrowth: number | null };
export type Analysts = { period: string; buy: number; hold: number; sell: number };
export type EpsSurprise = { quarter: number; year: number; actual: number; estimate: number };
export type CompanyFinancials = {
  kind: 'company'; symbol: string; asOf: string; // of the price
  currency: string | null; // the company reports in it: every amount below is in it
  multiples: Record<'pe' | 'forwardPe' | 'peg' | 'ps' | 'pb' | 'evEbitda', Multiple>;
  returns: Record<'gross' | 'operating' | 'net' | 'roe' | 'roa', number | null>; // percent, over the 12 months ending yearEnd
  yearEnd: string | null;
  quarters: FinancialPeriod[]; years: FinancialPeriod[]; // oldest first
  balance: { asOf: string | null; cash: number | null; debt: number | null; freeCashFlow: number | null; debtToEquity: number | null; currentRatio: number | null };
  dividendYield: number | null; payoutRatio: number | null; // percent
  surprises: EpsSurprise[]; // newest first, analysts' adjusted EPS
  analysts: Analysts | null;
};
// Figures copied from the issuer. asOf is the issuer's own date; without one, the fund's `read` date (when it was copied) applies.
export type FundWeights = { asOf: string; rows: [name: string, pct: number][] };
export type FundFacts = {
  name: string; issuer: string; page: string; read: string; ofIndex?: true; // ofIndex: the weights are the tracked index's
  ter: { pct: number; asOf?: string }; assets: { value: number; currency: string; asOf?: string };
  holdings: FundWeights; sectors: FundWeights | null;
  pe?: { value: number; asOf: string }; // on next year's forecast earnings (FY1), where the issuer publishes one
};
export type FundDetails = { kind: 'fund'; symbol: string; asOf: string; dividendYield: number | null; facts: FundFacts | null };
export type FinancialsResponse = CompanyFinancials | FundDetails;

// /api/stock/:symbol/deep-dive (third tab of the stock sheet). null = not available, never estimated. listing = the currency the price is in.
// position: where `current` sits between low and high, 0 to 100, under 0 or over 100 when it is outside them.
export type ValuationBand = { current: number; asOf?: string; low: number; high: number; position: number; readings: number; from: string; to: string };
export type GrowthRate = { y3: number | null; y5: number | null }; // percent a year; y3 from the accounts, y5 from Finnhub
// The yearly growth of free cash flow over `years` that makes its value today equal the market cap. null growth: `why` says what stopped it.
export type ImpliedGrowth = { growth: number | null; why?: 'negative' | 'missing' | 'range'; freeCashFlow: number | null; marketCap: number | null; years: number; discountPct: number; terminalPct: number };
export type CompanyDeepDive = {
  kind: 'company'; symbol: string; asOf: string; listing: string;
  currency: string | null; // the company reports in it
  yearEnd: string | null; sheetEnd: string | null; // of the 12 months, and of the balance sheet
  efficiency: Record<'roic' | 'fcfYield' | 'fcfConversion' | 'capex' | 'sbc' | 'shareChange', number | null>; // percent
  growth: { from: string | null; to: string | null; revenue: GrowthRate; eps: GrowthRate; fcf: GrowthRate }; // from, to: of y3
  margins: { end: string; gross: number | null; operating: number | null; fcf: number | null }[]; // percent, oldest first
  stress: { netDebtToEbitda: number | null; interestCoverage: Multiple; quickRatio: number | null };
  bands: { pe: ValuationBand | null; evEbitda: ValuationBand | null };
  implied: ImpliedGrowth;
};
export type FundSpan = { from: string; to: string; annualReturn: number; volatility: number; maxDrawdown: number; sharpe: number | null }; // percent, sharpe aside
export type FundDeepDive = {
  kind: 'fund'; symbol: string; asOf: string; listing: string;
  adjusted: boolean; // dividends are counted in the returns
  riskFreePct: number; y3: FundSpan | null; y5: FundSpan | null;
  holdings: Record<string, FundWeights>; // the ten largest of every fund in the table, so overlap is worked out in the browser
};
export type DeepDiveResponse = CompanyDeepDive | FundDeepDive;

// /api/portfolio/expected-growth: an indicative yearly rate per ticker, from past returns, company growth and sector benchmarks. Never a forecast.
export type GrowthEstimate = {
  symbol: string; price: number; currency: string;
  rate: number; // % a year, one decimal
  sigma: number | null; // annualised volatility, %
  basis: 'history' | 'cash' | 'blend' | 'benchmark'; label: string; // label: the basis in a few words
  years: number; // of price history used; a benchmark's own when it stands in
};
export type ExpectedGrowthResponse = { estimates: GrowthEstimate[]; errors: HistoryError[]; asOf: string };

// /api/markets/overview (the Markets tab of /brief). Percentages are price changes: day since the close before, month since a month back,
// ytd since the last close of the year before. change is day's difference in the figure's own unit (the 10-year yield is in percent, so
// change x 100 = basis points). value null = that symbol did not answer. open = its exchange is in session right now.
export type MarketFigure = {
  symbol: string; name: string; value: number | null; change: number | null; day: number | null; month: number | null; ytd: number | null;
  spark: number[]; // about three months of closes
  asOf: string | null; open: boolean;
};
export type MarketMover = { symbol: string; name: string | null; price: number; day: number };
// priced: how many of the total constituents the lists were computed over. listDate: when the constituent list was taken.
export type MarketMovers = { gainers: MarketMover[]; losers: MarketMover[]; priced: number; total: number; listDate: string; asOf: string; open: boolean };
export type MarketsResponse = { indices: MarketFigure[]; gauges: MarketFigure[]; sectors: MarketFigure[]; movers: MarketMovers | null; asOf: string };

// /api/markets/detail?symbol=^GSPC (the sheet behind a tile of the Markets tab). null = not available. Everything but the fund's weights is worked
// out from daily prices. volatility: percent a year, basis points a year for the 10-year yield. percentile: of the latest close in its last year.
export type MarketKind = 'index' | 'gauge' | 'sector';
export type MarketDetail = {
  kind: MarketKind; symbol: string; name: string; value: number; change: number | null; day: number | null; ytd: number | null; y1: number | null;
  previous: number | null; opened: number | null; dayLow: number | null; dayHigh: number | null; low52: number | null; high52: number | null;
  percentile: number | null; volatility: number | null;
  dividend: { pct: number; of: string } | null; // paid over the last 12 months by the ETF `of`
  fund: { symbol: string; name: string; ofIndex?: true; holdings: FundWeights; sectors: FundWeights | null; pe?: FundFacts['pe'] } | null; // stands in for an index; a sector's own
  inIndex: { pct: number; asOf: string } | null; // the sector's share of the S&P 500, as SPY publishes it
  weights: Record<string, FundWeights>; // the ten largest holdings of every known fund, for the overlap; empty but for an index
  asOf: string | null; open: boolean; // open: in session right now
};
// /api/markets/chart?symbol=^GSPC&range=1y: t is an ISO instant for 1d and 1w, else a calendar day (5y: the Monday of each week).
export type MarketRange = IntradayRange | '1m' | '3m' | '1y' | '5y';
export type MarketSeries = { range: MarketRange; currency: string; previousClose: number | null; timeZone: string; points: { t: string; c: number }[] };
