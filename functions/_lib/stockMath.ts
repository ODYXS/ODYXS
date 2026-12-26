// Pure figures of the Stock Deep-Dive: average volume, dividend yield, market cap and P/E. No fetch here. A figure that cannot be trusted is null.
import type { Reported } from './providers/yahoo';

const AVG_SESSIONS = 63; // about 3 months
const YEAR_SECONDS = 365 * 86400;
const STALE_DAYS = 500; // an older filing says nothing about today

// Mean daily volume of the sessions before `today` (the price's local date).
export const avgVolume = (volumes: [string, number][], today: string): number | null => {
  const past = volumes.filter(([day]) => day < today).slice(-AVG_SESSIONS);
  return past.length === 0 ? null : Math.round(past.reduce((sum, [, v]) => sum + v, 0) / past.length);
};

// Percent of the price paid out over the last 12 months; null when nothing was paid.
export const dividendYield = (dividends: { t: number; amount: number }[], price: number, now = Date.now()): number | null => {
  const paid = dividends.reduce((sum, d) => (d.t > now / 1000 - YEAR_SECONDS ? sum + d.amount : sum), 0);
  return paid > 0 && price > 0 ? (paid / price) * 100 : null;
};

// Market cap = latest share count x price, P/E = market cap / trailing net income.
// foreign: the company reports in another currency than the listing, so this is likely an ADR whose share ratio is unknown.
// shortcut: an ADR of a company reporting in the listing currency is not detected; use a profile source for the home country if it shows up.
export const valuation = (
  price: number, currency: string, sharesPerDay: number | null, f: { shares: Reported; netIncome: Reported }, now = Date.now(),
): { marketCap: number | null; pe: number | null; foreign: boolean } => {
  const fresh = (r: Reported) => (r && now - Date.parse(r.date) < STALE_DAYS * 86_400_000 ? r : null);
  const shares = fresh(f.shares);
  const income = fresh(f.netIncome);
  const foreign = [shares, income].some((r) => r !== null && r.currency !== currency);
  // Fewer shares than trade in a day means the count is in another share class (BRK-B is reported in A-share units).
  const marketCap = !foreign && shares && shares.value > (sharesPerDay ?? 0) ? shares.value * price : null;
  return { marketCap, pe: marketCap !== null && income && income.value > 0 ? marketCap / income.value : null, foreign };
};
