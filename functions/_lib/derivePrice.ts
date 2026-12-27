// The buy price a broker screenshot implies when it is not printed: worked out here, never by the model, which only copies the figures as printed.
// Pure. Two amounts are combined only when both are in the same known currency; anything unclear gives no price rather than a wrong one.
import type { DerivedPrice } from '../../src/lib/apiTypes';
import { MAX_AMOUNT } from '../../src/lib/portfolio';
import { isFxCurrency } from './currencies';

type Mark = '.' | ',' | null;
export type Printed = { n: number; sign: -1 | 0 | 1 }; // n without its sign; sign 0 = none was printed
export type Money = { n: number; currency: string | null };
export type ShownField = 'currentPrice' | 'currentValue' | 'pnlAmount' | 'pnlPercent';
export type Shown = { price: Money | null; value: Money | null; pnl: Money | null; pct: number | null; quantity: number | null };
export type Estimate = { buyPrice: number; derived: DerivedPrice; from: (ShownField | 'quantity')[] };

// One sign alphabet (the unicode minus, dashes and arrows included) and no spaces or apostrophes between thousands.
const tidy = (raw: string): string =>
  raw.replace(/[\u2010-\u2015\u2212\uFE63\uFF0D▼▾↓↘]/g, '-').replace(/[\uFF0B▲▴↑↗]/g, '+').replace(/(\d)[\s'’](?=\d{3}(?!\d))/g, '$1');
const tokens = (s: string): string[] => (s.match(/\d[\d.,]*/g) ?? []).map((t) => t.replace(/[.,]+$/, ''));

// Which separator is the decimal one, when the token itself tells; null for "1.234", which can be read both ways.
const markOf = (token: string): Mark => {
  const seps = token.replace(/\d/g, '');
  if (seps === '') return null;
  const last = seps.at(-1) as '.' | ',';
  if (new Set(seps).size === 2) return last;
  if (seps.length > 1) return last === '.' ? ',' : '.';
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(token) ? null : last;
};

// The decimal separator of the screenshot, from the figures that show it; null when none does or they disagree.
export const decimalMark = (printed: unknown[]): Mark => {
  const marks = new Set(printed.flatMap((p) => (typeof p === 'string' ? tokens(tidy(p.slice(0, 40))).map(markOf) : [])).filter((m) => m !== null));
  return marks.size === 1 ? [...marks][0] : null;
};

// "−1.234,56 €" -> 1234.56, sign -1. null for no figure, more than one, a shortened one (1.2K) or one that can be read two ways.
export const readPrinted = (raw: unknown, mark: Mark, percent = false): Printed | null => {
  if (typeof raw === 'number') return Number.isFinite(raw) && Math.abs(raw) <= MAX_AMOUNT ? { n: Math.abs(raw), sign: raw < 0 ? -1 : 0 } : null;
  if (typeof raw !== 'string' || raw.length > 40 || (percent ? /[€$£]/ : /%/).test(raw)) return null;
  const s = tidy(raw);
  const found = tokens(s);
  if (found.length !== 1 || /\d\s*(?:k|m|b|bn|mio|mrd|mn)\b/i.test(s)) return null;
  const [token] = found;
  const single = token.replace(/\d/g, '');
  const decimal = markOf(token) ?? mark ?? (percent ? single : null);
  if (single !== '' && decimal === null) return null;
  const [whole, fraction = '', extra] = decimal ? token.split(decimal) : [token];
  if (extra !== undefined || !/^(?:\d+|\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*)$/.test(whole) || /\D/.test(fraction)) return null;
  const n = Number(`${whole.replace(/\D/g, '')}.${fraction || '0'}`);
  const [minus, plus] = [s.includes('-'), s.includes('+')];
  return n <= MAX_AMOUNT ? { n, sign: minus === plus ? 0 : minus ? -1 : 1 } : null;
};

// The currency of one printed amount: the model's code, unless the text itself says another (then null). Pence are not pounds.
export const moneyCurrency = (raw: unknown, code: unknown): string | null => {
  const said = typeof code === 'string' && code.trim() !== 'GBp' && isFxCurrency(code.trim().toUpperCase()) ? code.trim().toUpperCase() : null;
  const s = typeof raw === 'string' ? raw : '';
  if (/GBX|GBp|\d\s*p\b/.test(s)) return null;
  const seen = s.includes('€') ? 'EUR' : s.includes('£') ? 'GBP' : s.match(/[A-Z]{3}/g)?.find(isFxCurrency);
  if (seen) return said && said !== seen ? null : seen;
  return s.includes('$') && said && !['USD', 'CAD', 'AUD', 'SGD', 'HKD'].includes(said) ? null : said;
};

// 4 decimals, or 4 significant digits below 1; null when it cannot be a price
const settle = (n: number): number | null => {
  const price = Number(n >= 1 ? n.toFixed(4) : n.toPrecision(4));
  return Number.isFinite(price) && price >= 1e-8 && price <= MAX_AMOUNT ? price : null;
};

// The formulas, first one that applies. currency: only a price in this currency is wanted (what the ticker trades in); null = any.
// account: a currency of the account other than the price's, for the note: the percent then holds exchange-rate moves as well.
export const estimate = ({ price, value, pnl, pct, quantity }: Shown, currency: string | null, account: (string | null)[] = []): Estimate | null => {
  const wanted = (m: Money | null) => (m && m.n > 0 && m.currency && (!currency || m.currency === currency) ? { n: m.n, currency: m.currency } : null);
  const [p, v] = [wanted(price), wanted(value)];
  const q = quantity !== null && quantity > 0 ? quantity : null;
  const growth = pct !== null && pct > -100 ? 1 + pct / 100 : null;
  const make = (n: number, source: DerivedPrice['source'], cur: string, used: Partial<DerivedPrice>, from: Estimate['from']): Estimate | null => {
    const buyPrice = settle(n);
    const other = used.pnlPercent === undefined ? undefined : [value?.currency, pnl?.currency, ...account].find((c) => c && c !== cur);
    return buyPrice === null ? null : { buyPrice, derived: { source, currency: cur, ...used, ...(other && { accountCurrency: other }) }, from };
  };
  return (
    (p && growth && make(p.n / growth, 'derived_from_price_and_pct', p.currency, { currentPrice: p.n, pnlPercent: pct! }, ['currentPrice', 'pnlPercent'])) ||
    (v && q && pnl?.currency === v.currency && make((v.n - pnl.n) / q, 'derived_from_value_and_pnl', v.currency, { currentValue: v.n, pnlAmount: pnl.n }, ['currentValue', 'pnlAmount', 'quantity'])) ||
    (v && q && growth && make(v.n / growth / q, 'derived_from_value_and_pct', v.currency, { currentValue: v.n, pnlPercent: pct! }, ['currentValue', 'pnlPercent', 'quantity'])) ||
    (p && q && pnl?.currency === p.currency && make(p.n - pnl.n / q, 'derived_from_price_and_pnl', p.currency, { currentPrice: p.n, pnlAmount: pnl.n }, ['currentPrice', 'pnlAmount', 'quantity'])) ||
    null
  );
};
