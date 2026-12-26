// Pure text builders for the "how is this number calculated" popovers: the holdings / lots label and the formulas with the live figures.
// `money` is the caller's formatter (display currency), so a formula reads exactly like the figures on the page.
import { formatPct } from '../../lib/currency';
import type { PortfolioRow } from '../../lib/portfolio';

export type Money = (amount: number) => string;

const MAX_TERMS = 6; // longer sums fold their tail into "N more" so the popover stays readable

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// holdings are distinct tickers, lots are rows
export const holdingsLabel = (rows: PortfolioRow[]): string => `${plural(new Set(rows.map((r) => r.position.ticker)).size, 'holding')} · ${plural(rows.length, 'lot')}`;

export const sumFormula = (terms: { name: string; amount: number }[], money: Money): string => {
  const head = terms.slice(0, MAX_TERMS).map((t) => `${t.name} ${money(t.amount)}`);
  const rest = terms.slice(MAX_TERMS);
  if (rest.length > 0) head.push(`${rest.length} more ${money(rest.reduce((s, t) => s + t.amount, 0))}`);
  return `${head.join(' + ')} = ${money(terms.reduce((s, t) => s + t.amount, 0))}`;
};

export const gapFormula = (aName: string, a: number, bName: string, b: number, money: Money): string => `${aName} ${money(a)} − ${bName} ${money(b)} = ${money(a - b)}`;

export const addFormula = (aName: string, a: number, bName: string, b: number, money: Money): string => `${aName} ${money(a)} + ${bName} ${money(b)} = ${money(a + b)}`;

// the fees inside the invested figure, in the display currency: the share of each lot's cost that is fees (stale lots are out, as in the total)
export const investedFees = (rows: PortfolioRow[]): number =>
  rows.reduce((sum, { position: p, valuation: v }) => (v.stale || !p.fees ? sum : sum + (v.cost * p.fees) / (p.quantity * p.buy_price + p.fees)), 0);

// null without a positive base: there is no percentage to show
export const ratioFormula = (part: number, base: number, money: Money, locale?: string): string | null =>
  base > 0 ? `${money(part)} ÷ ${money(base)} = ${formatPct((part / base) * 100, locale)}` : null;
