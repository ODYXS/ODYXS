// Pure rules of the position form: Amount <-> Shares, the currency label, and the input handed to validatePosition.
import { CURRENCIES } from '../../lib/currency';
import type { PositionInput, Region } from '../../lib/portfolio';

export type EntryMode = 'shares' | 'amount';

const positive = (raw: string): number | null => {
  const n = raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// '' when it cannot be worked out. 8 decimals is what the positions list shows.
export const sharesFromAmount = (amount: string, price: string): string => {
  const [a, p] = [positive(amount), positive(price)];
  const shares = a === null || p === null ? 0 : Number((a / p).toFixed(8));
  return shares > 0 ? String(shares) : '';
};

export const amountFromShares = (quantity: string, price: string): string => {
  const [q, p] = [positive(quantity), positive(price)];
  return q === null || p === null ? '' : String(Number((q * p).toFixed(2)));
};

// "USD ($)"; a currency the app does not know is shown by its code alone
export const currencyLabel = (code: string): string => {
  const symbol = CURRENCIES.find((c) => c.code === code)?.symbol;
  return symbol ? `${code} (${symbol})` : code;
};

export type EntryForm = { ticker: string; region: Region; mode: EntryMode; quantity: string; amount: string; price: string; fees: string; date: string };

// currency: the one the ticker really trades in, when known (else validatePosition takes the region's).
// extras: migration 0007 is there. Without it `fees` and `asset_type` are left out entirely, so the request is the same as before them.
// clearType: the ticker changed, so the user's ETF / Stock choice no longer applies.
export const entryInput = (f: EntryForm, { currency, extras, clearType = false }: { currency?: string; extras: boolean; clearType?: boolean }): PositionInput => ({
  ticker: f.ticker,
  region: f.region,
  quantity: f.mode === 'amount' ? sharesFromAmount(f.amount, f.price) : f.quantity,
  buy_price: f.price,
  buy_date: f.date,
  ...(currency && { currency }),
  ...(extras && { fees: f.fees }),
  ...(extras && clearType && { asset_type: null }),
});
