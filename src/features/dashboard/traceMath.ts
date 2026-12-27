// Pure helpers of the stats band: the plural of a count and the fees inside the invested figure.
import type { PortfolioRow } from '../../lib/portfolio';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// the fees inside the invested figure, in the display currency: the share of each lot's cost that is fees (stale lots are out, as in the total)
export const investedFees = (rows: PortfolioRow[]): number =>
  rows.reduce((sum, { position: p, valuation: v }) => (v.stale || !p.fees ? sum : sum + (v.cost * p.fees) / (p.quantity * p.buy_price + p.fees)), 0);
