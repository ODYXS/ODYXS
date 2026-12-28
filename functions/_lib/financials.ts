// Pure figures of the Financials tab, from Yahoo's published accounts, with Finnhub filling gaps in the multiples. No fetch here.
// Two currencies are never mixed: price and accounts are combined only when they share one. A figure that cannot be trusted is null.
import type { CompanyFinancials, FinancialPeriod, Multiple } from '../../src/lib/apiTypes';
import type { FinnhubMetrics } from './providers/finnhub';
import type { SeriesPoint, YahooSeries } from './providers/yahoo';
import { valuation } from './stockMath';

const DAY_MS = 86_400_000;
const STALE_DAYS = 500; // same limit as stockMath
const RATIO_DAYS = 200; // a multiple from an older quarter end says little about today
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

const over = (a: number | null | undefined, b: number | null | undefined): number | null => (a != null && b != null && b > 0 ? a / b : null);
const pct = (a: number | null | undefined, b: number | null | undefined): number | null => {
  const share = over(a, b);
  return share === null ? null : share * 100;
};

type Input = { price: number; currency: string; sharesPerDay: number | null; series: YahooSeries; metrics: FinnhubMetrics | null; now?: number };

export const buildFinancials = ({ price, currency, sharesPerDay, series, metrics, now = Date.now() }: Input): Omit<CompanyFinancials, 'kind' | 'symbol' | 'asOf' | 'dividendYield' | 'analysts' | 'surprises'> => {
  const today = new Date(now).toISOString().slice(0, 10);
  const last = (types: string[], maxDays = STALE_DAYS): SeriesPoint | null =>
    types.flatMap((t) => series[t] ?? []).reduce<SeriesPoint | null>((best, p) => (days(p.date, today) < maxDays && (!best || p.date > best.date) ? p : best), null);

  // the last 12 months, or the last full year: every flow is taken at the same period end, so no ratio mixes two periods
  const span = last(['trailingOperatingRevenue', 'trailingNetIncomeCommonStockholders']) ? 'trailing' : 'annual';
  const yearEnd = (last([`${span}OperatingRevenue`]) ?? last([`${span}NetIncomeCommonStockholders`]))?.date ?? null;
  const flow = (type: string): number | null => series[`${span}${type}`]?.find((p) => p.date === yearEnd)?.value ?? null;
  const revenue = flow('OperatingRevenue');
  const income = flow('NetIncomeCommonStockholders');

  // one balance sheet, at one date
  const sheetEnd = last(['quarterlyTotalAssets', 'annualTotalAssets', 'quarterlyCommonStockEquity', 'annualCommonStockEquity'])?.date ?? null;
  const held = (type: string): number | null => [...(series[`quarterly${type}`] ?? []), ...(series[`annual${type}`] ?? [])].find((p) => p.date === sheetEnd)?.value ?? null;
  const [cash, debt, equity] = [held('CashCashEquivalentsAndShortTermInvestments'), held('TotalDebt'), held('CommonStockEquity')];

  // reported: figures with a currency (shares carry the company's too)
  const shares = last(['quarterlyOrdinarySharesNumber', 'annualOrdinarySharesNumber']);
  const incomePoint = last(['trailingNetIncomeCommonStockholders']) ?? last(['annualNetIncomeCommonStockholders']);
  const reported = (p: SeriesPoint | null) => (p?.currency ? { value: p.value, currency: p.currency, date: p.date } : null);
  const { marketCap, pe, foreign } = valuation(price, currency, sharesPerDay, { shares: reported(shares), netIncome: reported(incomePoint) }, now);
  const loss = (incomePoint?.value ?? 0) < 0;

  // ours at today's price, then Finnhub (not for a likely ADR, as in /api/stock), then Yahoo's own at the last quarter end, with its date
  const multiple = (own: number | null, other: keyof FinnhubMetrics, quarterEnd?: string): Multiple => {
    const value = own ?? (foreign ? null : metrics?.[other] ?? null);
    const past = value === null && quarterEnd ? last([quarterEnd], RATIO_DAYS) : null;
    return past && past.value > 0 ? { value: past.value, asOf: past.date } : { value };
  };
  const ebitda = flow('NormalizedEBITDA');
  const worth = marketCap !== null && cash !== null && debt !== null ? marketCap + debt - cash : null;
  const evEbitda = over(worth, ebitda);

  // Shares are in the listing's own class and currency only when a market cap came out; without one there is no honest EPS.
  const periods = (span: 'quarterly' | 'annual'): FinancialPeriod[] => {
    const at = (type: string, date: string) => series[`${span}${type}`]?.find((p) => p.date === date)?.value ?? null;
    const rows = (series[`${span}OperatingRevenue`] ?? []).map(({ date, value }) => {
      const netIncome = at('NetIncomeCommonStockholders', date);
      const eps = marketCap === null || netIncome === null ? null : over(netIncome, at('OrdinarySharesNumber', date));
      return { end: date, revenue: value, netIncome, eps };
    });
    return rows.map((r) => {
      const before = rows.find((b) => Math.abs(days(b.end, r.end) - 365) < 16);
      const growth = (a: number | null, b: number | null | undefined) => (a !== null && b != null && b > 0 ? (a / b - 1) * 100 : null); // from a loss: no percentage
      return { ...r, revenueGrowth: growth(r.revenue, before?.revenue), epsGrowth: growth(r.eps, before?.eps) };
    });
  };

  // Only a run of consecutive quarters. Some European listings have holes, or half-years filed as quarters: those do not add up to the 12 months.
  const run = periods('quarterly').reduce<FinancialPeriod[]>((kept, q) => (kept.length > 0 && days(kept[kept.length - 1].end, q.end) > 100 ? [q] : [...kept, q]), []);
  const four = run.slice(-4);
  const total = four.reduce((sum, q) => sum + q.revenue, 0);
  const addsUp = four.length < 4 || span !== 'trailing' || revenue === null || four[3].end !== yearEnd || Math.abs(total / revenue - 1) < 0.02;
  const quarters = four.length >= 2 && addsUp && days(four[four.length - 1].end, today) < STALE_DAYS ? four : [];

  const paid = flow('CashDividendsPaid');
  const freeCashFlow = cash === null ? null : flow('FreeCashFlow'); // a bank files no cash position, and its cash flow is mostly its lending
  return {
    currency: (incomePoint ?? shares)?.currency ?? null,
    multiples: {
      pe: loss ? { value: null } : multiple(pe, 'pe', 'quarterlyPeRatio'),
      forwardPe: multiple(null, 'forwardPe'),
      peg: multiple(null, 'peg'),
      ps: multiple(over(marketCap, revenue), 'ps', 'quarterlyPsRatio'),
      pb: multiple(over(marketCap, equity), 'pb', 'quarterlyPbRatio'),
      evEbitda: multiple(evEbitda !== null && evEbitda > 0 ? evEbitda : null, 'evEbitda'),
    },
    returns: { gross: pct(flow('GrossProfit'), revenue), operating: pct(flow('OperatingIncome'), revenue), net: pct(income, revenue), roe: pct(income, equity), roa: pct(income, held('TotalAssets')) },
    yearEnd,
    quarters,
    years: periods('annual').slice(-4),
    balance: { asOf: sheetEnd, cash, debt, freeCashFlow, debtToEquity: over(debt, equity), currentRatio: over(held('CurrentAssets'), held('CurrentLiabilities')) },
    payoutRatio: paid === null || paid === 0 ? null : pct(Math.abs(paid), income),
  };
};
