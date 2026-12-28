// Pure figures of the Deep Dive tab. A company: cash returns, multi-year growth, debt stress, today's multiples against their own past, and the
// growth its price implies. A fund: return, largest fall and Sharpe ratio from its price history. No fetch here. Everything comes from a source
// or is worked out from sourced figures of one currency and one period; the rest is null.
import type { CompanyDeepDive, FundSpan, GrowthRate, ImpliedGrowth, Multiple, ValuationBand } from '../../src/lib/apiTypes';
import { annualisedVolatility, maxDrawdown } from '../../src/features/dashboard/riskMath';
import { buildFinancials } from './financials';
import type { FinnhubGrowth, FinnhubMetrics } from './providers/finnhub';
import type { PriceHistory, SeriesPoint, YahooSeries } from './providers/yahoo';
import { valuation } from './stockMath';

const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.25;
const STALE_DAYS = 500; // same limits as financials.ts
const RATIO_DAYS = 200;
const PERIOD_SLACK = 16; // fiscal years do not end on the same day
const SPLIT_LIKE = 45; // percent: a larger yearly move in the share count looks like a split not yet applied to the older figure

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const over = (a: number | null | undefined, b: number | null | undefined): number | null => (a != null && b != null && b > 0 ? a / b : null);
const pct = (a: number | null | undefined, b: number | null | undefined): number | null => {
  const share = over(a, b);
  return share === null ? null : share * 100;
};

// ---- reverse DCF ----

export const DCF = { years: 10, discountPct: 10, terminalPct: 2.5 } as const;
const GROWTH_RANGE = [-0.5, 1] as const; // outside -50% to +100% a year the answer says nothing

// today's value of free cash flow growing by g for ten years, then at the terminal rate for ever
const presentValue = (cash: number, g: number): number => {
  const [r, end] = [DCF.discountPct / 100, DCF.terminalPct / 100];
  let value = 0;
  let flow = cash;
  for (let year = 1; year <= DCF.years; year += 1) {
    flow *= 1 + g;
    value += flow / (1 + r) ** year;
  }
  return value + (flow * (1 + end)) / (r - end) / (1 + r) ** DCF.years;
};

// The free cash flow is what is left after interest, so it is set against the market cap, not the enterprise value.
export const impliedGrowth = (freeCashFlow: number | null, marketCap: number | null): ImpliedGrowth => {
  const base = { freeCashFlow, marketCap, ...DCF };
  if (freeCashFlow !== null && freeCashFlow <= 0) return { ...base, growth: null, why: 'negative' };
  if (freeCashFlow === null || marketCap === null || !(marketCap > 0)) return { ...base, growth: null, why: 'missing' };
  let [low, high]: number[] = [...GROWTH_RANGE];
  if (presentValue(freeCashFlow, low) > marketCap || presentValue(freeCashFlow, high) < marketCap) return { ...base, growth: null, why: 'range' };
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (presentValue(freeCashFlow, mid) < marketCap) low = mid;
    else high = mid;
  }
  return { ...base, growth: ((low + high) / 2) * 100 };
};

// ---- multiples against their own past ----

const MIN_READINGS = 4;
const MIN_BAND_DAYS = 700;

// Yahoo's own readings at quarter and year ends. A reading of a loss is not a multiple and is left out. asOf: `now` is itself such a reading.
export const valuationBand = (now: Multiple, readings: SeriesPoint[]): ValuationBand | null => {
  const past = [...new Map(readings.filter((p) => p.value > 0).map((p) => [p.date, p])).values()].sort((a, b) => a.date.localeCompare(b.date));
  if (now.value === null || past.length < MIN_READINGS || days(past[0].date, past[past.length - 1].date) < MIN_BAND_DAYS) return null;
  const values = past.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  if (!(high > low)) return null;
  return { current: now.value, ...(now.asOf && { asOf: now.asOf }), low, high, position: ((now.value - low) / (high - low)) * 100, readings: past.length, from: past[0].date, to: past[past.length - 1].date };
};

// ---- the company ----

type Input = { price: number; currency: string; sharesPerDay: number | null; series: YahooSeries; metrics: FinnhubMetrics | null; growth5: FinnhubGrowth | null; now?: number };

export const buildDeepDive = ({ price, currency, sharesPerDay, series, metrics, growth5, now = Date.now() }: Input): Omit<CompanyDeepDive, 'kind' | 'symbol' | 'asOf' | 'listing'> => {
  // the same periods, multiples and rules as the Financials tab, so the two never disagree
  const base = buildFinancials({ price, currency, sharesPerDay, series, metrics, now });
  const { yearEnd, balance } = base;
  const today = new Date(now).toISOString().slice(0, 10);
  const at = (type: string, date: string | null): SeriesPoint | null => series[type]?.find((p) => p.date === date) ?? null;
  const flow = (type: string) => (at(`trailing${type}`, yearEnd) ?? at(`annual${type}`, yearEnd))?.value ?? null;
  const held = (type: string) => (at(`quarterly${type}`, balance.asOf) ?? at(`annual${type}`, balance.asOf))?.value ?? null;
  const both = (type: string) => [...(series[`annual${type}`] ?? []), ...(series[`quarterly${type}`] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const bank = balance.cash === null; // a bank files no cash position: its cash flow is mostly its lending
  const { freeCashFlow } = balance;

  const revenue = flow('OperatingRevenue');
  const income = flow('NetIncomeCommonStockholders');
  const operating = flow('OperatingIncome');
  const ebitda = flow('NormalizedEBITDA');
  const spent = flow('CapitalExpenditure');
  const tax = flow('TaxRateForCalcs');
  // a loss is not made smaller by a tax rate
  const afterTax = operating === null ? null : operating <= 0 ? operating : tax === null || tax < 0 || tax > 0.6 ? null : operating * (1 - tax);

  const counts = both('OrdinarySharesNumber');
  const latest = counts[counts.length - 1];
  const reported = (p: SeriesPoint | null | undefined) => (p?.currency ? { value: p.value, currency: p.currency, date: p.date } : null);
  const { marketCap } = valuation(price, currency, sharesPerDay, { shares: reported(latest), netIncome: reported(at('trailingNetIncomeCommonStockholders', yearEnd) ?? at('annualNetIncomeCommonStockholders', yearEnd)) }, now);
  const yearBefore = latest && days(latest.date, today) < STALE_DAYS ? counts.find((p) => Math.abs(days(p.date, latest.date) - 365) < PERIOD_SLACK) : undefined;
  const moved = yearBefore ? pct(latest.value - yearBefore.value, yearBefore.value) : null;

  // three years back from the last full year
  const annual = (type: string, date: string | null) => at(`annual${type}`, date)?.value ?? null;
  const years = series.annualOperatingRevenue ?? series.annualNetIncomeCommonStockholders ?? [];
  const to = years.filter((p) => days(p.date, today) < STALE_DAYS).at(-1)?.date ?? null;
  const from = (to && years.find((p) => Math.abs(days(p.date, to) - 3 * YEAR_DAYS) < PERIOD_SLACK)?.date) || null;
  const rate = (get: (date: string) => number | null, y5: number | null | undefined): GrowthRate => {
    const [start, end] = from && to ? [get(from), get(to)] : [null, null];
    // from or to a loss there is no yearly rate
    return { y3: start !== null && end !== null && start > 0 && end > 0 ? ((end / start) ** (1 / 3) - 1) * 100 : null, y5: y5 ?? null };
  };

  // the last 12 months, else the last full year that gives both figures, with its date
  const coverage = (): Multiple => {
    const value = over(operating, flow('InterestExpense'));
    if (value !== null) return { value };
    const year = (series.annualInterestExpense ?? []).filter((p) => days(p.date, today) < STALE_DAYS && annual('OperatingIncome', p.date) !== null).at(-1);
    const past = year ? over(annual('OperatingIncome', year.date), year.value) : null;
    return past !== null && year ? { value: past, asOf: year.date } : { value: null };
  };

  // not worked out here (two currencies, no share count): Yahoo's own last reading, but never for a loss
  const lastEv = both('EnterprisesValueEBITDARatio').at(-1);
  const evNow: Multiple = base.multiples.evEbitda.value !== null ? base.multiples.evEbitda
    : ebitda !== null && ebitda > 0 && lastEv && lastEv.value > 0 && days(lastEv.date, today) < RATIO_DAYS ? { value: lastEv.value, asOf: lastEv.date } : { value: null };

  const quick = balance.cash === null ? null : held('Receivables') ?? held('AccountsReceivable');
  return {
    currency: base.currency,
    yearEnd,
    sheetEnd: balance.asOf,
    efficiency: {
      roic: pct(afterTax, held('InvestedCapital')),
      fcfYield: pct(freeCashFlow, marketCap),
      fcfConversion: pct(freeCashFlow, income),
      capex: spent === null ? null : pct(Math.abs(spent), revenue),
      sbc: pct(flow('StockBasedCompensation'), revenue),
      shareChange: moved !== null && Math.abs(moved) < SPLIT_LIKE ? moved : null,
    },
    growth: {
      from, to,
      revenue: rate((d) => annual('OperatingRevenue', d), growth5?.revenue),
      eps: rate((d) => over(annual('NetIncomeCommonStockholders', d), annual('OrdinarySharesNumber', d)), growth5?.eps),
      fcf: rate((d) => (bank ? null : annual('FreeCashFlow', d)), bank ? null : growth5?.fcf),
    },
    margins: (series.annualOperatingRevenue ?? []).slice(-4).map(({ date, value }) => ({
      end: date, gross: pct(annual('GrossProfit', date), value), operating: pct(annual('OperatingIncome', date), value), fcf: bank ? null : pct(annual('FreeCashFlow', date), value),
    })).filter((m) => m.gross !== null || m.operating !== null || m.fcf !== null),
    stress: {
      netDebtToEbitda: balance.debt === null || balance.cash === null ? null : over(balance.debt - balance.cash, ebitda),
      interestCoverage: coverage(),
      quickRatio: quick === null || balance.cash === null ? null : over(balance.cash + quick, held('CurrentLiabilities')),
    },
    bands: { pe: valuationBand(base.multiples.pe, both('PeRatio')), evEbitda: valuationBand(evNow, both('EnterprisesValueEBITDARatio')) },
    implied: impliedGrowth(freeCashFlow, marketCap),
  };
};

// ---- the fund ----

export const RISK_FREE_PCT = 3; // a round figure between recent euro and dollar cash rates, printed next to every Sharpe ratio

// The last `years` years of a price history; null when it does not reach back that far.
export const fundSpan = ({ points }: PriceHistory, years: number): FundSpan | null => {
  const last = points[points.length - 1];
  if (!last) return null;
  const start = new Date(Date.parse(last.t));
  start.setUTCFullYear(start.getUTCFullYear() - years);
  const from = start.toISOString().slice(0, 10);
  const first = points.findIndex((p) => p.t >= from);
  if (days(from, points[first].t) > 7) return null;
  const held = points.slice(first);
  const returns = held.slice(1).map((p, i) => p.c / held[i].c - 1);
  const annualReturn = ((last.c / held[0].c) ** (YEAR_DAYS / days(held[0].t, last.t)) - 1) * 100;
  const volatility = annualisedVolatility(returns, 252);
  return { from: held[0].t, to: last.t, annualReturn, volatility, maxDrawdown: maxDrawdown(returns), sharpe: volatility > 0 ? (annualReturn - RISK_FREE_PCT) / volatility : null };
};
