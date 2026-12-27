// The growth factor behind the plan's projections, and the tolerant number parser for typed amounts. Pure, no React, no network.
export type Frequency = 'monthly' | 'quarterly' | 'annually';

const PERIODS: Record<Frequency, number> = { monthly: 12, quarterly: 4, annually: 1 };

// Monthly growth factor 1 + i. n periods a year (monthly 12, quarterly 4, annually 1): i = (1 + r / n)^(n / 12) - 1 with r = annualReturnPct / 100.
export const monthlyGrowthFactor = (annualReturnPct: number, frequency: Frequency): number => {
  const n = PERIODS[frequency];
  return (1 + annualReturnPct / 100 / n) ** (n / 12);
};

// Tolerant number parser: "1 234,5", "1,234.5", "1.234,5", "1234.5" and plain numbers. When both separators appear the last one is the
// decimal mark; a single separator is the decimal mark ("1,5" is 1.5); a repeated one is a thousands mark ("1,234,567"). NaN when unreadable.
export const parseNumber = (raw: string | number): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  let s = raw.replace(/[\s  ]/g, '').replace('−', '-');
  const count = (c: string) => s.split(c).length - 1;
  const decimal = s.includes('.') && s.includes(',') ? (s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',') : count(',') === 1 ? ',' : count('.') === 1 ? '.' : '';
  if (decimal && count(decimal) > 1) return NaN;
  s = decimal ? s.replace(decimal === '.' ? /,/g : /\./g, '').replace(',', '.') : s.replace(/[.,]/g, '');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
};
