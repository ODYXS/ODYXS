// How the figures of the Markets tab read, and the pure rules of the market sheet: units, basis points, the plain regime label and what a move of
// the euro does to the holdings. No fetch, no DOM; anything about the portfolio is worked out here in the browser and never sent.

// the reader's locale, like formatPct
export const amount = (value: number, digits = 2) => new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);

export const YIELD = '^TNX'; // in percent itself: its moves are basis points, not a percent of a percent

export const GAUGES: Record<string, { unit: string; show: (v: number) => string }> = {
  '^TNX': { unit: 'percent a year', show: (v) => `${amount(v)}%` },
  '^VIX': { unit: 'volatility index', show: (v) => amount(v) },
  'EURUSD=X': { unit: 'dollars per euro', show: (v) => amount(v, 4) },
  'GC=F': { unit: 'USD per ounce', show: (v) => `$${amount(v)}` },
  'BZ=F': { unit: 'USD per barrel', show: (v) => `$${amount(v)}` },
  'BTC-USD': { unit: 'USD per bitcoin', show: (v) => `$${amount(v, 0)}` },
};

// the basis points behind a change in percent that ended at `value`
export const bpsOf = (value: number, pct: number): number => Math.round((value - value / (1 + pct / 100)) * 1000) / 10;
export const bpsText = (bps: number): string => `${bps > 0 ? '+' : ''}${amount(bps || 0, 1)} bps`;

// the usual reading of the VIX: its long-run middle is just under 20, and 30 and over has come with market stress
export const vixLabel = (value: number): 'Calm' | 'Elevated' | 'High' => (value < 20 ? 'Calm' : value < 30 ? 'Elevated' : 'High');

export const REGIME = { low: 20, high: 80 } as const; // percentiles

// The VIX has levels of its own; anything else is only read against its own last year. rule: the thresholds, in words.
export const regimeOf = (symbol: string, value: number, percentile: number | null): { label: string; rule: string } | null => {
  if (symbol === '^VIX') return { label: vixLabel(value), rule: 'Calm under 20, elevated from 20 to under 30, high from 30.' };
  if (percentile === null) return null;
  return {
    label: percentile < REGIME.low ? 'Low for its year' : percentile > REGIME.high ? 'High for its year' : 'Middle of its year',
    rule: `Low under the ${REGIME.low}th percentile of the last 52 weeks of daily closes, high above the ${REGIME.high}th, middle in between. It describes the past year, not what comes next.`,
  };
};

export type FxEffect = { traded: 'USD' | 'EUR'; share: number; move: number };

// What a euro 1% stronger against the dollar does to the holdings, prices unchanged. held: values in the display currency, with the currency each
// one trades in. null when the pair alone does not say it (another display currency) or nothing has a price.
export const euroUp1 = (held: { value: number; currency: string }[], display: string): FxEffect | null => {
  const total = held.reduce((s, h) => s + h.value, 0);
  const traded = display === 'EUR' ? 'USD' : display === 'USD' ? 'EUR' : null;
  if (!traded || !(total > 0)) return null;
  const value = held.reduce((s, h) => (h.currency === traded ? s + h.value : s), 0);
  return { traded, share: (value / total) * 100, move: traded === 'USD' ? value / 1.01 - value : value * 0.01 };
};

// The sector names Yahoo gives a company, by sector ETF
export const SECTOR_NAMES: Partial<Record<string, string>> = {
  XLK: 'Technology', XLF: 'Financial Services', XLV: 'Healthcare', XLE: 'Energy', XLY: 'Consumer Cyclical', XLI: 'Industrials',
  XLP: 'Consumer Defensive', XLU: 'Utilities', XLRE: 'Real Estate', XLB: 'Basic Materials', XLC: 'Communication Services',
};
