// The "expected growth" model of the Portfolio evolution card, as pure functions: past total return, what the company's sales grow by, and the
// growth its price implies. Indicative only: no analyst figure and no forward estimate goes in, because no free source has them.
import type { GrowthEstimate } from '../../src/lib/apiTypes';
import { annualisedVolatility } from '../../src/features/dashboard/riskMath';
import type { PriceHistory } from './providers/yahoo';

export const RATE_MIN = -5; // % a year: every signal and every result stays between the two
export const RATE_MAX = 25;
export const ANCHOR_RATE = 7; // the long-run stock market return a past return is pulled towards
export const ANCHOR_YEARS = 10; // how many years of history the anchor counts for
const FULL_YEAR = 0.99; // weekly closes can fall a day short of 365
export const CASH_LIKE_SIGMA = 6; // % a year: a fund that moves less is cash or short bonds, whose rate is today's, not the past's
export const WEIGHTS = { history: 40, business: 40, implied: 20 } as const;
export const MIN_DAILY_CLOSES = 60; // fewer say nothing about how much a new listing moves
const WEEKS = 52;
const TRADING_DAYS = 252;
const YEAR_MS = 365.25 * 86_400_000;

export const SPY = 'SPY';
const SECTOR_FUND: Record<string, string> = {
  Technology: 'XLK', 'Financial Services': 'XLF', Healthcare: 'XLV', Energy: 'XLE', Industrials: 'XLI', 'Consumer Cyclical': 'XLY',
  'Consumer Defensive': 'XLP', Utilities: 'XLU', 'Real Estate': 'XLRE', 'Basic Materials': 'XLB', 'Communication Services': 'XLC',
};
const INDUSTRY_FUND: Record<string, string> = { 'Aerospace & Defense': 'ITA' };
// null or an unknown name: the whole market
export const benchmarkFor = (info: { sector?: string; industry?: string } | null): string =>
  INDUSTRY_FUND[info?.industry ?? ''] ?? SECTOR_FUND[info?.sector ?? ''] ?? SPY;

export const clampRate = (rate: number): number => Math.min(RATE_MAX, Math.max(RATE_MIN, rate));
const round1 = (n: number) => Math.round(n * 10) / 10;

export const volatilityOf = (closes: { c: number }[], perYear: number): number | null =>
  closes.length > 2 ? annualisedVolatility(closes.slice(1).map((p, i) => p.c / closes[i].c - 1), perYear) : null;
export const dailySigma = ({ points }: PriceHistory): number | null => (points.length >= MIN_DAILY_CLOSES ? volatilityOf(points.slice(-TRADING_DAYS), TRADING_DAYS) : null);

// cagr and lastYear: total return, % a year; null under a year of history
export type Past = { years: number; cagr: number | null; lastYear: number | null; sigma: number | null };
export const pastOf = ({ points }: PriceHistory): Past => {
  const last = points[points.length - 1];
  const yearsTo = (p: { t: string }) => (Date.parse(last.t) - Date.parse(p.t)) / YEAR_MS;
  const years = yearsTo(points[0]);
  const sigma = volatilityOf(points, WEEKS);
  if (years < FULL_YEAR) return { years, cagr: null, lastYear: null, sigma };
  const yearly = (from: { t: string; c: number }) => ((last.c / from.c) ** (1 / yearsTo(from)) - 1) * 100;
  return { years, cagr: yearly(points[0]), lastYear: yearly(points.filter((p) => yearsTo(p) >= FULL_YEAR).at(-1) ?? points[0]), sigma };
};

export const historySignal = (years: number, cagr: number): number => clampRate((years * cagr + ANCHOR_YEARS * ANCHOR_RATE) / (years + ANCHOR_YEARS));

type Model = Pick<GrowthEstimate, 'rate' | 'sigma' | 'basis' | 'label' | 'years'>;
const yearsText = (years: number) => (Math.round(years) === 1 ? '1 year' : `${Math.round(years)} years`);
const model = (rate: number, { sigma, years }: Past, basis: Model['basis'], label: string): Model => ({ rate: round1(clampRate(rate)), sigma: sigma === null ? null : round1(sigma), basis, label, years: round1(years) });

// null: under a year of history, a benchmark stands in
export const fundEstimate = (past: Past): Model | null => {
  if (past.cagr === null || past.lastYear === null) return null;
  return past.sigma !== null && past.sigma < CASH_LIKE_SIGMA
    ? model(past.lastYear, past, 'cash', "Low-risk fund: last 12 months' return")
    : model(historySignal(past.years, past.cagr), past, 'history', `Past return, ${yearsText(past.years)}`);
};

// % a year. revenue: the company's multi-year sales growth; implied: the growth its price implies (reverse DCF); null = not known
export type Business = { revenue: number | null; implied: number | null; dividendYield: number | null };
export const companyEstimate = (past: Past, business: Business | null): Model | null => {
  if (past.cagr === null) return null;
  const paid = business?.dividendYield ?? 0;
  const { revenue = null, implied = null } = business ?? {};
  const signals = [
    { weight: WEIGHTS.history, value: historySignal(past.years, past.cagr), name: `past return, ${yearsText(past.years)}` },
    ...(revenue === null ? [] : [{ weight: WEIGHTS.business, value: clampRate(revenue + paid), name: 'sales growth' }]),
    ...(implied === null ? [] : [{ weight: WEIGHTS.implied, value: clampRate(implied + paid), name: 'growth implied by the price' }]),
  ];
  const total = signals.reduce((sum, s) => sum + s.weight, 0);
  const text = signals.map((s) => s.name).join('; ');
  return model(signals.reduce((sum, s) => sum + s.value * s.weight, 0) / total, past, signals.length > 1 ? 'blend' : 'history', text[0].toUpperCase() + text.slice(1));
};

// The stand-in for a listing under a year old. Its years are the benchmark's: that is the history used.
export const benchmarkEstimate = (fund: string, estimate: Model, ownSigma: number | null): Model => ({
  ...estimate,
  sigma: ownSigma === null ? estimate.sigma : round1(ownSigma),
  basis: 'benchmark',
  label: `${fund === SPY ? 'Market' : 'Sector'} benchmark ${fund} (limited history)`,
});
