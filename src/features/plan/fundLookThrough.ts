// Index-level look-through (not fund level): how much of the portfolio is in US companies and in tech, through its funds and direct stocks.
// Only the funds listed here are known. Anything else is "not covered", never assumed. Figures checked 2026-12-26:
// S&P 500: investor.vanguard.com VOO. MSCI World: msci.com msci-world-index.pdf. FTSE Global All Cap: investor.vanguard.com VT.
// Nasdaq-100: indexes.nasdaqomx.com FS_NDX (ICB Technology, a wider definition than GICS).
import type { Region } from '../../lib/portfolio';
import type { Kind } from '../dashboard/riskMath';

export type IndexInfo = { name: string; us: number | null; tech: number | null; asOf: string; tickers: readonly string[] };

export const INDEXES: readonly IndexInfo[] = [
  { name: 'S&P 500', us: 100, tech: 34.9, asOf: '2026-11-30', tickers: ['VOO', 'SPY', 'IVV', 'ESE.PA', 'PSP5.PA'] },
  { name: 'MSCI World', us: 72.85, tech: 27.78, asOf: '2026-11-30', tickers: ['CW8.PA', 'EUNL.DE'] },
  { name: 'FTSE Global All Cap', us: 62.9, tech: null, asOf: '2026-11-30', tickers: ['VT'] },
  { name: 'Nasdaq-100', us: null, tech: 68.01, asOf: '2026-09-30', tickers: ['QQQ', 'PUST.PA'] },
];

export type ExposureHolding = {
  ticker: string;
  value: number | null; // in one currency; null = no price, left out
  kind: Kind | null;
  region?: Region | null; // direct stocks only
  sector?: string | null; // direct stocks only, as /api/names gives it
};

// share: percent of the COVERED value (null when nothing is covered); covered: percent of the priced portfolio behind that share
export type ExposureFigure = { share: number | null; covered: number; asOf: string[] };

export const indexOf = (ticker: string): IndexInfo | null => INDEXES.find((i) => i.tickers.includes(ticker.toUpperCase())) ?? null;

const TECH_SECTORS = ['technology', 'information technology'];

// the percent of one holding that counts, or null when unknown
const partOf = (h: ExposureHolding, what: 'us' | 'tech'): number | null => {
  const index = indexOf(h.ticker);
  if (index) return index[what];
  if (h.kind !== 'Stock') return null;
  if (what === 'us') return h.region ? (h.region === 'US' ? 100 : 0) : null;
  return h.sector ? (TECH_SECTORS.includes(h.sector.trim().toLowerCase()) ? 100 : 0) : null;
};

const figure = (holdings: { h: ExposureHolding; value: number }[], total: number, what: 'us' | 'tech'): ExposureFigure => {
  let covered = 0;
  let part = 0;
  const dates = new Set<string>();
  for (const { h, value } of holdings) {
    const pct = partOf(h, what);
    if (pct === null) continue;
    covered += value;
    part += (value * pct) / 100;
    const index = indexOf(h.ticker);
    if (index) dates.add(index.asOf);
  }
  return { share: covered > 0 ? (part / covered) * 100 : null, covered: total > 0 ? (covered / total) * 100 : 0, asOf: [...dates].sort() };
};

export const lookThrough = (holdings: ExposureHolding[]): { us: ExposureFigure; tech: ExposureFigure } => {
  const priced = holdings.flatMap((h) => (h.value !== null && Number.isFinite(h.value) && h.value > 0 ? [{ h, value: h.value }] : []));
  const total = priced.reduce((s, p) => s + p.value, 0);
  return { us: figure(priced, total, 'us'), tech: figure(priced, total, 'tech') };
};

const month = (day: string, year: boolean) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
// never "100%" while something is left out, never "0%" while something is in
const coveredText = (n: number) => (n > 0 && n < 1 ? 'under 1%' : `${n < 100 ? Math.min(99, Math.round(n)) : 100}%`);

// One sentence, or null when no known fund is held (nothing was looked through). Each share says how much of the portfolio is behind it; when
// both rest on the same part it is said once.
export const exposureText = ({ us, tech }: { us: ExposureFigure; tech: ExposureFigure }): string | null => {
  const known = [{ name: 'US', ...us }, { name: 'tech', ...tech }].filter((f) => f.share !== null);
  const dates = [...new Set(known.flatMap((f) => f.asOf))].sort();
  if (dates.length === 0) return null;
  const covers = known.map((f) => coveredText(f.covered));
  const same = covers.every((c) => c === covers[0]);
  const parts = known.map((f, i) => `${Math.round(f.share ?? 0)}% ${f.name}${same ? '' : ` (covers ${covers[i]} of your portfolio)`}`);
  const [first, last] = [dates[0], dates[dates.length - 1]];
  const when = month(first, true) === month(last, true) ? month(last, true) : `${month(first, first.slice(0, 4) !== last.slice(0, 4))} to ${month(last, true)}`;
  return `Funds looked through: about ${parts.join(', ')}${same ? ` (covers ${covers[0]} of your portfolio, fund data of ${when})` : `, fund data of ${when}`}.`;
};
