// Pure portfolio maths and input validation: position valuation in a display currency, totals, stale handling, form rules.
import type { Quote } from './apiTypes';
import { convert, isCurrencyCode } from './currency';
import type { CurrencyCode, Rates } from './currency';

export type Region = 'US' | 'EU';
export type AssetType = 'ETF' | 'Stock';

// matches the portfolio_positions table
export type Position = {
  id: string;
  ticker: string;
  region: Region;
  currency: string;
  quantity: number;
  buy_price: number; // in the position's own currency
  buy_date: string; // YYYY-MM-DD
  created_at: string;
  // both absent until migration 0007_plan_cash has run
  fees?: number; // paid on this lot, in the position's currency; part of the cost basis
  asset_type?: AssetType | null; // the user's own ETF / Stock choice
  note?: string | null; // the one-line "why I bought this"; absent until migration 0008_buy_next has run
};
export type NewPosition = Omit<Position, 'id' | 'created_at'>;

// matches the watchlist_items table
export type WatchlistItem = {
  id: string;
  ticker: string;
  region: Region;
  created_at: string;
  target_price?: number | null; // in the ticker's own currency; absent until migration 0008_buy_next has run
};
export type NewWatchlistItem = Pick<WatchlistItem, 'ticker' | 'region'>;

// matches the buy_next table; amount and currency are both set or both null
export type BuyNextItem = {
  id: string;
  ticker: string;
  region: Region;
  amount: number | null;
  currency: string | null;
  created_at: string;
  position?: number | null; // place in the queue; the key is absent until migration 0009_buy_next_position has run
};
export type BuyNextInput = { ticker: string; amount: number | null; currency: string | null };

// raw form values: numbers may arrive as strings
export type PositionInput = {
  ticker: string;
  region?: string;
  currency?: string;
  quantity: number | string;
  buy_price: number | string;
  buy_date: string;
  // left out = not sent to the database (see entryMath.ts)
  fees?: number | string;
  asset_type?: AssetType | null;
  note?: string | null; // blank clears it
};

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

const TICKER_RE = /^[A-Za-z0-9.\-]{1,12}$/;
const EU_SUFFIXES = ['PA', 'DE', 'AS', 'MI', 'MC', 'BR', 'LS', 'HE', 'VI', 'IR'];
const REGION_CURRENCY: Record<Region, CurrencyCode> = { US: 'USD', EU: 'EUR' };

// US = no dot; EU = one euro-area exchange suffix; anything else is unsupported (null)
export const regionOfTicker = (ticker: string): Region | null => {
  const parts = ticker.toUpperCase().split('.');
  if (parts.length === 1) return 'US';
  return parts.length === 2 && parts[0] !== '' && EU_SUFFIXES.includes(parts[1]) ? 'EU' : null;
};

const checkTicker = (raw: string): { ticker: string; region: Region } | string => {
  const ticker = raw.trim().toUpperCase();
  if (!TICKER_RE.test(ticker)) return 'Use 1 to 12 letters, digits, dots or dashes.';
  const region = regionOfTicker(ticker);
  return region ? { ticker, region } : 'Only US tickers (no dot) and euro-area suffixes (.PA, .DE, .AS, .MI, .MC, .BR, .LS, .HE, .VI, .IR) are supported.';
};

const toNumber = (v: number | string): number => (typeof v === 'string' ? (v.trim() === '' ? NaN : Number(v)) : v);

export const NOTE_MAX = 280;
export const MAX_AMOUNT = 1e9;

// one line: line breaks and control characters become spaces
export const cleanNote = (raw: string): string => raw.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

const localDate = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// real calendar date (rejects 2024-02-30) and not after today (local)
const checkDate = (s: string, now: Date): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return 'Enter a date as YYYY-MM-DD.';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return 'That date does not exist.';
  return s > localDate(now) ? 'The buy date cannot be in the future.' : null;
};

export const validatePosition = (input: PositionInput, now: Date = new Date()): Validation<NewPosition> => {
  const errors: Record<string, string> = {};
  const checked = checkTicker(input.ticker);
  let ticker = '';
  let region: Region = 'US';
  if (typeof checked === 'string') errors.ticker = checked;
  else {
    ticker = checked.ticker;
    region = checked.region;
    if (input.region !== undefined && input.region !== region) errors.region = input.region === 'US' || input.region === 'EU' ? 'Region does not match the ticker.' : 'Region must be US or EU.';
  }
  const quantity = toNumber(input.quantity);
  if (!(Number.isFinite(quantity) && quantity > 0)) errors.quantity = 'Quantity must be greater than 0.';
  const buyPrice = toNumber(input.buy_price);
  if (!(Number.isFinite(buyPrice) && buyPrice >= 0)) errors.buy_price = 'Buy price must be 0 or more.';
  const dateError = checkDate(input.buy_date, now);
  if (dateError) errors.buy_date = dateError;
  if (input.currency !== undefined && !isCurrencyCode(input.currency)) errors.currency = `This ticker trades in ${input.currency.slice(0, 8)}, which is not supported yet.`;
  const fees = input.fees === undefined || String(input.fees).trim() === '' ? 0 : toNumber(input.fees); // blank means none
  if (!(Number.isFinite(fees) && fees >= 0)) errors.fees = 'Fees must be 0 or more.';
  if (input.asset_type != null && input.asset_type !== 'ETF' && input.asset_type !== 'Stock') errors.asset_type = 'Type must be ETF or Stock.';
  const note = cleanNote(input.note ?? '');
  if (note.length > NOTE_MAX) errors.note = `Keep the note to ${NOTE_MAX} characters.`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ticker, region, currency: input.currency ?? REGION_CURRENCY[region], quantity, buy_price: buyPrice, buy_date: input.buy_date,
      ...(input.fees !== undefined && { fees }),
      ...(input.asset_type !== undefined && { asset_type: input.asset_type }),
      ...(input.note !== undefined && { note: note || null }),
    },
  };
};

export const validateWatchlistTicker = (raw: string): Validation<NewWatchlistItem> => {
  const checked = checkTicker(raw);
  return typeof checked === 'string' ? { ok: false, errors: { ticker: checked } } : { ok: true, value: checked };
};

// the text to show, or null when the price can be saved; null clears the target
export const targetPriceError = (price: number | null): string | null =>
  price === null || (Number.isFinite(price) && price > 0 && price <= MAX_AMOUNT) ? null : 'Enter a target price above 0.';

export const validateBuyNext = (input: BuyNextInput): Validation<Omit<BuyNextItem, 'id' | 'created_at'>> => {
  const errors: Record<string, string> = {};
  const checked = checkTicker(input.ticker);
  if (typeof checked === 'string') errors.ticker = checked;
  const { amount, currency } = input;
  if (amount !== null && !(Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT)) errors.amount = 'Enter an amount above 0, or leave it empty.';
  if (amount !== null && !isCurrencyCode(currency)) errors.currency = 'Choose the currency of the amount.';
  if (typeof checked === 'string' || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { ...checked, amount, currency: amount === null ? null : currency } };
};

type Placed = { id: string; position?: number | null };

// the queue as the user placed it; a row with no place (or a database without the column) comes after, in the order it was loaded (oldest first)
export const byPosition = <T extends { position?: number | null }>(rows: T[]): T[] => {
  const at = (r: T) => r.position ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => at(a) - at(b));
};

// the rows in the order of `ids`, numbered from 1; a row that is not named goes to the end
export const placed = <T extends Placed>(rows: T[], ids: string[]): T[] => {
  const at = (r: T) => (ids.includes(r.id) ? ids.indexOf(r.id) : ids.length);
  return [...rows].sort((a, b) => at(a) - at(b)).map((r, i) => ({ ...r, position: i + 1 }));
};

export type StaleReason = 'no-quote' | 'no-rate' | 'currency-mismatch';

// all money fields in the display currency; cost is converted at today's rate, not the rate on the buy date
export type Valuation =
  | { stale: false; marketValue: number; cost: number; gain: number; gainPct: number | null; dayChange: number }
  | { stale: true; reason: StaleReason };

export const valuePosition = (position: Position, quote: Quote | undefined, rates: Rates, displayCurrency: string): Valuation => {
  if (!quote) return { stale: true, reason: 'no-quote' };
  // a quote in another currency (or a wrong-case one such as pence) is flagged, never converted silently
  if (quote.currency !== position.currency) return { stale: true, reason: 'currency-mismatch' };
  const fx = convert(1, position.currency, displayCurrency, rates);
  if (fx === null) return { stale: true, reason: 'no-rate' };
  const cost = (position.buy_price * position.quantity + (position.fees ?? 0)) * fx;
  const marketValue = quote.price * position.quantity * fx;
  const gain = marketValue - cost;
  return { stale: false, marketValue, cost, gain, gainPct: cost > 0 ? (gain / cost) * 100 : null, dayChange: quote.change * position.quantity * fx };
};

export type PortfolioRow = { position: Position; valuation: Valuation };

export type PortfolioSummary = {
  netWorth: number;
  totalCost: number;
  totalGain: number;
  totalGainPct: number | null;
  dayChange: number;
  staleCount: number; // positions excluded from the totals
  rows: PortfolioRow[];
};

export const summarise = (positions: Position[], quotes: Record<string, Quote>, rates: Rates, displayCurrency: string): PortfolioSummary => {
  const rows = positions.map((position) => ({ position, valuation: valuePosition(position, quotes[position.ticker], rates, displayCurrency) }));
  const sum = { netWorth: 0, totalCost: 0, totalGain: 0, dayChange: 0, staleCount: 0 };
  for (const { valuation: v } of rows) {
    if (v.stale) {
      sum.staleCount += 1;
      continue;
    }
    sum.netWorth += v.marketValue;
    sum.totalCost += v.cost;
    sum.totalGain += v.gain;
    sum.dayChange += v.dayChange;
  }
  return { ...sum, totalGainPct: sum.totalCost > 0 ? (sum.totalGain / sum.totalCost) * 100 : null, rows };
};
