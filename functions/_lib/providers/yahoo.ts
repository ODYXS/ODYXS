// Yahoo Finance chart endpoint. UNOFFICIAL and undocumented: secondary fallback only, may break or block at any time.
import { ProviderError, fetchJson } from '../backoff';
import { currencyOf, regionOf } from '../symbols';
import type { HistoryRange, HistorySeries, IntradayRange, IntradayResponse, MarketDataProvider, Quote } from '../types';
import { currencyIn, isoFromUnix, num, perSymbol } from './util';

// Verified live 2026-11-24: without a User-Agent Yahoo answers 429.
export const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };

// range=1d makes meta.chartPreviousClose the previous session close (range=5d gives the close before the window).
export const parseYahooChart = (symbol: string, body: unknown): Quote => {
  const meta = (body as { chart?: { result?: { meta?: Record<string, unknown> }[] | null } })?.chart?.result?.[0]?.meta;
  const price = num(meta?.regularMarketPrice);
  const prev = num(meta?.chartPreviousClose);
  const time = num(meta?.regularMarketTime);
  const region = regionOf(symbol);
  if (!region || price === null || prev === null || prev === 0 || time === null) throw new ProviderError('no data');
  const change = price - prev;
  const type = meta?.instrumentType === 'ETF' ? 'ETF' : meta?.instrumentType === 'EQUITY' ? 'Stock' : undefined;
  return { symbol, price, change, changePct: (change / prev) * 100, currency: currencyIn(meta?.currency, currencyOf(region)), asOf: isoFromUnix(time), source: 'yahoo', ...(type && { type }) };
};

export const yahooProvider: MarketDataProvider = {
  id: 'yahoo',
  supports: () => true,
  getQuotes: (symbols) =>
    perSymbol(symbols, async (symbol) =>
      parseYahooChart(symbol, await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`, { headers: HEADERS })),
    ),
};

// History: one chart request per symbol (the free plan allows 50 subrequests per invocation, so 25 symbols
// with one retry each is the ceiling). Verified live 2026-11-24: weekly bars keep 5y near 260 points.
export const HISTORY_PARAMS: Record<HistoryRange, { range: string; interval: string }> = {
  '1m': { range: '1mo', interval: '1d' },
  '3m': { range: '3mo', interval: '1d' },
  '6m': { range: '6mo', interval: '1d' },
  '1y': { range: '1y', interval: '1d' },
  '5y': { range: '5y', interval: '1wk' },
};

const dayFormats = new Map<string, Intl.DateTimeFormat>();

// The exchange's local calendar date for a bar, DST-correct (meta.gmtoffset is only today's offset).
export const localDay = (seconds: number, timeZone: unknown, gmtoffset: number | null): string => {
  try {
    if (typeof timeZone === 'string' && timeZone) {
      let fmt = dayFormats.get(timeZone);
      if (!fmt) dayFormats.set(timeZone, (fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })));
      return fmt.format(new Date(seconds * 1000));
    }
  } catch {
    // unknown zone name: fall back to the fixed offset
  }
  return new Date((seconds + (gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
};

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

// Drops null / NaN / non-positive closes, keeps one point per date (the later bar wins), ascending.
export const parseYahooHistory = (symbol: string, body: unknown): HistorySeries => {
  const result = (body as { chart?: { result?: { meta?: Record<string, unknown>; timestamp?: unknown; indicators?: { quote?: { close?: unknown }[] } }[] | null } })?.chart?.result?.[0];
  const closes = result?.indicators?.quote?.[0]?.close;
  const stamps = result?.timestamp;
  const region = regionOf(symbol);
  // an index has no region; only Ask AI asks for one (/api/history refuses the symbol before it gets here)
  if (!result || (!region && !symbol.startsWith('^')) || !Array.isArray(stamps) || !Array.isArray(closes)) throw new ProviderError('no data');
  const gmtoffset = num(result.meta?.gmtoffset);
  const byDay = new Map<string, number>();
  stamps.forEach((ts, i) => {
    const seconds = num(ts);
    const close = num(closes[i]);
    if (seconds !== null && close !== null && close > 0) byDay.set(localDay(seconds, result.meta?.exchangeTimezoneName, gmtoffset), round4(close));
  });
  if (byDay.size === 0) throw new ProviderError('no data');
  const points = [...byDay].map(([t, c]) => ({ t, c })).sort((a, b) => (a.t < b.t ? -1 : 1));
  return { symbol, currency: currencyIn(result.meta?.currency, region ? currencyOf(region) : 'USD'), points };
};

export const getYahooHistory = async (symbol: string, range: HistoryRange): Promise<HistorySeries> => {
  const { range: r, interval } = HISTORY_PARAMS[range];
  return parseYahooHistory(symbol, await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${r}`, { headers: HEADERS }));
};

// Stock detail and intraday. Verified live 2026-12-26: all keyless with HEADERS; v7 quote and v10 quoteSummary answer 401 and are not used.
type ChartResult = { meta?: Record<string, unknown>; timestamp?: unknown; indicators?: { quote?: { close?: unknown; volume?: unknown }[]; adjclose?: { adjclose?: unknown }[] }; events?: { dividends?: Record<string, { amount?: unknown; date?: unknown }> } };
const chartResult = (body: unknown): ChartResult | undefined => (body as { chart?: { result?: ChartResult[] | null } })?.chart?.result?.[0];
const fetchChart = (symbol: string, query: string) => fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`, { headers: HEADERS });

const positive = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

// The quote plus what meta says about the listing. day = the exchange's local date of the price.
export const parseYahooDetail = (symbol: string, body: unknown) => {
  const { source: _source, type, ...quote } = parseYahooChart(symbol, body);
  const meta = chartResult(body)?.meta ?? {};
  const exchange = text(meta.fullExchangeName);
  return {
    ...quote,
    type: type ?? null,
    name: text(meta.longName) ?? text(meta.shortName),
    exchange: exchange?.startsWith('Nasdaq') ? 'NASDAQ' : exchange,
    day: localDay(Date.parse(quote.asOf) / 1000, meta.exchangeTimezoneName, num(meta.gmtoffset)),
    volume: num(meta.regularMarketVolume),
    dayLow: positive(meta.regularMarketDayLow),
    dayHigh: positive(meta.regularMarketDayHigh),
    week52Low: positive(meta.fiftyTwoWeekLow),
    week52High: positive(meta.fiftyTwoWeekHigh),
  };
};
export const getYahooDetail = async (symbol: string) => parseYahooDetail(symbol, await fetchChart(symbol, 'interval=1d&range=1d'));

// One year of daily bars: the latest session volumes (current one included, the caller leaves it out) and the dividends paid.
export const parseYahooYear = (body: unknown): { volumes: [string, number][]; dividends: { t: number; amount: number }[] } => {
  const result = chartResult(body);
  const stamps = result?.timestamp;
  if (!result || !Array.isArray(stamps)) throw new ProviderError('no data');
  const raw = result.indicators?.quote?.[0]?.volume;
  const volumes = stamps.flatMap((ts, i): [string, number][] => {
    const seconds = num(ts);
    const volume = positive(Array.isArray(raw) ? raw[i] : null);
    return seconds === null || volume === null ? [] : [[localDay(seconds, result.meta?.exchangeTimezoneName, num(result.meta?.gmtoffset)), volume]];
  });
  const dividends = Object.values(result.events?.dividends ?? {}).flatMap((d) => {
    const [t, amount] = [num(d?.date), positive(d?.amount)];
    return t === null || amount === null ? [] : [{ t, amount }];
  });
  return { volumes: volumes.slice(-64), dividends };
};
export const getYahooYear = async (symbol: string) => parseYahooYear(await fetchChart(symbol, 'interval=1d&range=1y&events=div'));

// Latest share count and trailing 12-month net income, each with the currency the company reports in. No EPS series answers
// (probed 2026-12-26: trailing, annual and quarterly EPS all came back empty), so P/E is derived from these two.
export type Reported = { value: number; currency: string; date: string } | null;
export const parseYahooFundamentals = (body: unknown): { shares: Reported; netIncome: Reported } => {
  const results = (body as { timeseries?: { result?: Record<string, unknown>[] | null } })?.timeseries?.result;
  if (!Array.isArray(results)) throw new ProviderError('no data');
  const latest = (names: string[]): Reported =>
    results
      .flatMap((r) => names.flatMap((n) => (Array.isArray(r?.[n]) ? (r[n] as ({ asOfDate?: unknown; currencyCode?: unknown; reportedValue?: { raw?: unknown } } | null)[]) : [])))
      .reduce<Reported>((best, e) => {
        const value = num(e?.reportedValue?.raw);
        if (value === null || typeof e?.asOfDate !== 'string' || typeof e.currencyCode !== 'string' || (best && best.date >= e.asOfDate)) return best;
        return { value, currency: e.currencyCode, date: e.asOfDate };
      }, null);
  return { shares: latest(['quarterlyOrdinarySharesNumber', 'annualOrdinarySharesNumber']), netIncome: latest(['trailingNetIncomeCommonStockholders']) };
};
export const getYahooFundamentals = async (symbol: string, now = Date.now()) => {
  const end = Math.floor(now / 1000);
  const types = 'quarterlyOrdinarySharesNumber,annualOrdinarySharesNumber,trailingNetIncomeCommonStockholders';
  return parseYahooFundamentals(
    await fetchJson(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=${types}&period1=${end - 700 * 86400}&period2=${end}`, { headers: HEADERS }),
  );
};

// The published accounts behind the Financials tab, each figure with its period end and the currency the company reports in, oldest first.
// Probed 2026-12-28 on ten listings: these answer, TotalRevenue, every EPS, average share count, forward P/E and PEG series come back empty.
// The Pe, Ps and Pb ratios are Yahoo's own at the last quarter end. Holds a type only when it has figures.
export type SeriesPoint = { date: string; currency: string | null; value: number };
export type YahooSeries = Partial<Record<string, SeriesPoint[]>>;
const FLOWS = ['OperatingRevenue', 'NetIncomeCommonStockholders', 'GrossProfit', 'OperatingIncome', 'NormalizedEBITDA', 'FreeCashFlow', 'CashDividendsPaid'];
const BALANCES = ['OrdinarySharesNumber', 'CashCashEquivalentsAndShortTermInvestments', 'TotalDebt', 'CommonStockEquity', 'TotalAssets', 'CurrentAssets', 'CurrentLiabilities'];
const SERIES = [
  ...FLOWS.flatMap((t) => [`trailing${t}`, `annual${t}`]), ...FLOWS.slice(0, 2).map((t) => `quarterly${t}`),
  ...BALANCES.flatMap((t) => [`quarterly${t}`, `annual${t}`]), 'quarterlyPeRatio', 'quarterlyPsRatio', 'quarterlyPbRatio',
];
// What the Deep Dive tab adds. Probed 2026-12-28 on ten listings: annual figures go back four years, never more. The trailing EV / EBITDA series
// is not asked for: it holds single days far from the readings around them.
const DEEP_SERIES = [
  ...['CapitalExpenditure', 'StockBasedCompensation', 'InterestExpense', 'TaxRateForCalcs'].flatMap((t) => [`trailing${t}`, `annual${t}`]),
  ...['InvestedCapital', 'Receivables', 'AccountsReceivable', 'EnterprisesValueEBITDARatio'].flatMap((t) => [`quarterly${t}`, `annual${t}`]), 'annualPeRatio',
];
export const parseYahooSeries = (body: unknown): YahooSeries => {
  const results = (body as { timeseries?: { result?: Record<string, unknown>[] | null } })?.timeseries?.result;
  if (!Array.isArray(results)) throw new ProviderError('no data');
  const out: YahooSeries = {};
  for (const type of [...SERIES, ...DEEP_SERIES]) {
    const raw = results.find((r) => Array.isArray(r?.[type]))?.[type] as ({ asOfDate?: unknown; currencyCode?: unknown; reportedValue?: { raw?: unknown } } | null)[] | undefined;
    const points = (raw ?? []).flatMap((e): SeriesPoint[] => {
      const value = num(e?.reportedValue?.raw);
      return value === null || typeof e?.asOfDate !== 'string' ? [] : [{ date: e.asOfDate, currency: text(e.currencyCode), value }];
    });
    if (points.length > 0) out[type] = points.sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
};
const fetchSeries = async (symbol: string, types: string[], now = Date.now()) => {
  const end = Math.floor(now / 1000);
  return parseYahooSeries(
    await fetchJson(`https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=${types.join(',')}&period1=${end - 1900 * 86400}&period2=${end}`, { headers: HEADERS }),
  );
};
export const getYahooSeries = (symbol: string) => fetchSeries(symbol, SERIES);
export const getYahooDeepSeries = (symbol: string) => fetchSeries(symbol, [...SERIES, ...DEEP_SERIES]);

// Five years of daily closes, oldest first. adjusted: Yahoo's closes with dividends put back in; false when it sent none (splits are in both).
export type PriceHistory = { adjusted: boolean; points: { t: string; c: number }[] };
export const parseYahooTotalReturn = (body: unknown): PriceHistory => {
  const result = chartResult(body);
  const stamps = result?.timestamp;
  const own = result?.indicators?.adjclose?.[0]?.adjclose;
  const adjusted = Array.isArray(own) && own.some((c) => positive(c) !== null);
  const closes = adjusted ? own : result?.indicators?.quote?.[0]?.close;
  if (!result || !Array.isArray(stamps) || !Array.isArray(closes)) throw new ProviderError('no data');
  const byDay = new Map<string, number>();
  stamps.forEach((ts, i) => {
    const [seconds, close] = [num(ts), positive(closes[i])];
    if (seconds !== null && close !== null) byDay.set(localDay(seconds, result.meta?.exchangeTimezoneName, num(result.meta?.gmtoffset)), close);
  });
  if (byDay.size === 0) throw new ProviderError('no data');
  return { adjusted, points: [...byDay].map(([t, c]) => ({ t, c })).sort((a, b) => a.t.localeCompare(b.t)) };
};
export const getYahooTotalReturn = async (symbol: string) => parseYahooTotalReturn(await fetchChart(symbol, 'interval=1d&range=5y'));

// Up to ten years of weekly closes with dividends put back in, the dividends themselves and what meta says about the listing, all in one call.
// Weekly because 2,500 daily bars per symbol are too much to parse eight times in one request; verified live 2026-12-28 on seven listings:
// the yearly return is within 0.4 points of the daily one.
export const parseYahooDecade = (symbol: string, body: unknown) => {
  const { price, currency, type, volume } = parseYahooDetail(symbol, body);
  return { price, currency, type, volume, dividends: parseYahooYear(body).dividends, history: parseYahooTotalReturn(body) };
};
export const getYahooDecade = async (symbol: string) => parseYahooDecade(symbol, await fetchChart(symbol, 'interval=1wk&range=10y&events=div'));

const INTRADAY_PARAMS: Record<IntradayRange, string> = { '1d': 'interval=5m&range=1d', '1w': 'interval=30m&range=5d' };

// Null and non-positive closes are dropped. previousClose is the close before the window.
export const parseYahooIntraday = (symbol: string, range: IntradayRange, body: unknown): IntradayResponse => {
  const result = chartResult(body);
  const stamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  const region = regionOf(symbol); // null for an index, a rate or a future, which only /api/markets/chart asks for
  if (!result || !Array.isArray(stamps) || !Array.isArray(closes)) throw new ProviderError('no data');
  const points = stamps.flatMap((ts, i) => {
    const seconds = num(ts);
    const close = positive(closes[i]);
    return seconds === null || close === null ? [] : [{ t: isoFromUnix(seconds), c: round4(close) }];
  });
  if (points.length === 0) throw new ProviderError('no data');
  return { symbol, currency: currencyIn(result.meta?.currency, region ? currencyOf(region) : 'USD'), range, previousClose: positive(result.meta?.chartPreviousClose), timeZone: text(result.meta?.exchangeTimezoneName) ?? 'UTC', points };
};
export const getYahooIntraday = async (symbol: string, range: IntradayRange) => parseYahooIntraday(symbol, range, await fetchChart(symbol, INTRADAY_PARAMS[range]));
