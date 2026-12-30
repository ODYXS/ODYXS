// The score the Risk check last showed, kept in memory for Ask AI. It is tied to the positions it was worked out from, so the score of a demo
// portfolio, of another account or of an older list is never handed out.
import type { AskRisk } from '../../lib/apiTypes';
import type { RiskLevel } from './riskMath';

type Held = readonly { id: string; quantity: number }[];

let last: { key: string; risk: AskRisk } | null = null;
const keyOf = (positions: Held): string => positions.map((p) => `${p.id}:${p.quantity}`).sort().join();

export const publishRisk = (positions: Held, score: number | null, level: RiskLevel): void => {
  last = score === null || level === 'unknown' ? null : { key: keyOf(positions), risk: { score: Math.round(score), level } };
};

export const riskFor = (positions: Held): AskRisk | null => (last?.key === keyOf(positions) ? last.risk : null);

export const clearRisk = (): void => {
  last = null;
};
