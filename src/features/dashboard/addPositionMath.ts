// Pure rules of the Add position form that the entry maths does not cover: the market of a ticker, and the one-line "what would this change".
import { regionOfTicker } from '../../lib/portfolio';
import type { Region } from '../../lib/portfolio';
import type { Simulation } from '../plan/buyNextMath';

// The market comes from the ticker. The US / EU switch overrides it; `known` (the position being edited) counts only while the ticker says nothing.
export const marketOf = (ticker: string, override: Region | null, known: Region = 'US'): Region => override ?? regionOfTicker(ticker.trim()) ?? known;

const pct = (n: number) => `${Math.round(n)}%`;

// "Adds €200.00 to NVDA → NVDA 5% → 39% · Risk score 87 → 76". amount: already formatted (and masked in privacy mode).
export const whatIfText = (ticker: string, amount: string, { before, after, unpriced }: Pick<Simulation, 'before' | 'after' | 'unpriced'>): string =>
  [
    `Adds ${amount} to ${ticker} → ${ticker} ${pct(before.weight)} → ${pct(after.weight)}`,
    before.score !== null && after.score !== null && `Risk score ${Math.round(before.score)} → ${Math.round(after.score)}`,
    unpriced.length > 0 && `without ${unpriced.join(', ')} (no price)`,
  ].filter(Boolean).join(' · ');
