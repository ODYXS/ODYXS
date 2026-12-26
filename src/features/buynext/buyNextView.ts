// What the Buy Next card says, as pure functions: the planned amount, the before and after lines, the one that matters most, this month's
// contribution, and when a "Mark as bought" may take an idea off the list. No DOM, no React, no network.
import type { BuyNextItem, Position, Region } from '../../lib/portfolio';
import { REGION_LABEL } from '../dashboard/holdingsMath';
import type { PositionRequest } from '../dashboard/usePositionDialog';
import type { Simulation } from '../plan/buyNextMath';
import type { MonthLog } from '../portfolio/monthLog';

type Convert = (amount: number, from: string, to?: string) => number | null;

// in the display currency: the idea's own amount, else the monthly amount of the plan; null when there is neither, or no rate
export const plannedAmount = (item: Pick<BuyNextItem, 'amount' | 'currency'>, monthly: number, currency: string, convert: Convert): number | null =>
  item.amount !== null && item.currency ? convert(item.amount, item.currency, currency) : monthly > 0 ? monthly : null;

export type Change = { label: string; before: string | null; after: string | null }; // null = not known

const pct = (n: number) => `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)}%`;

// region and currency: the ticker's own. The buffer is null while the plan has no essential expenses.
export const changesOf = (sim: Simulation, ticker: string, region: Region, currency: string): Record<'weight' | 'region' | 'currency' | 'score' | 'buffer', Change> => {
  const { before: b, after: a } = sim;
  const side = region === 'US' ? 'us' : 'eu';
  const score = (n: number | null) => (n === null ? null : String(n));
  return {
    weight: { label: `Share of ${ticker}`, before: pct(b.weight), after: pct(a.weight) },
    region: { label: `${REGION_LABEL[region]} share`, before: pct(b[side]), after: pct(a[side]) },
    currency: { label: `Priced in ${currency}`, before: pct(sim.currencies.before[currency] ?? 0), after: pct(sim.currencies.after[currency] ?? 0) },
    score: { label: 'Risk score', before: score(b.score), after: score(a.score) },
    buffer: { label: 'Safety buffer', before: sim.buffer && pct(sim.buffer.before), after: sim.buffer && pct(sim.buffer.after) },
  };
};

// the one line of a closed row: the risk score when it moves, else the weight
export const leadChange = (changes: ReturnType<typeof changesOf>): Change =>
  changes.score.before !== null && changes.score.before !== changes.score.after ? changes.score : changes.weight;

const NAMED = 3;
export const queueLine = (tickers: string[]): string => {
  const more = tickers.length - NAMED;
  return `${tickers.length === 1 ? '1 idea' : `${tickers.length} ideas`} in Buy Next: ${tickers.slice(0, NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
};

// ---- mark as bought ----

// an idea waits here while its Add position dialog is open: known = the lots held when it opened
export type Buying = { itemId: string; ticker: string; known: ReadonlySet<string>; request: PositionRequest };

// 'saved' only once a new lot of that ticker is really in the portfolio. A closed dialog says nothing by itself: the saved lot can reach the page
// just after it closes. Another dialog opening ends the wait.
export const buyingStep = (b: Buying, open: PositionRequest | null, positions: readonly Pick<Position, 'id' | 'ticker'>[]): 'wait' | 'saved' | 'dropped' =>
  positions.some((p) => p.ticker === b.ticker && !b.known.has(p.id)) ? 'saved' : open !== null && open !== b.request ? 'dropped' : 'wait';

// ---- this month's contribution ----

export type MonthProgress = { logged: number; planned: number | null; currency: string; done: boolean };

// both in the currency the month is logged in, else the given one. monthly: the plan's amount in `currency`
export const monthProgress = (row: MonthLog | undefined, monthly: number, currency: string, convert: Convert): MonthProgress => {
  const logged = row?.contributed ?? 0;
  const code = row && logged > 0 ? row.currency : currency;
  const planned = monthly > 0 ? convert(monthly, currency, code) : null;
  return { logged, planned, currency: code, done: logged > 0 && planned !== null && logged >= planned * 0.999 }; // a rounded conversion must not leave a cent open
};

export const progressText = ({ logged, planned, currency }: MonthProgress, money: (n: number, currency: string) => string): string =>
  logged > 0 ? `${money(logged, currency)}${planned === null ? '' : ` of ${money(planned, currency)}`} this month`
  : planned === null ? 'Nothing logged this month' : `Nothing logged yet of ${money(planned, currency)} this month`;
