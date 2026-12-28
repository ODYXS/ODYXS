// Pure helpers for the portfolio evolution card, the stats band sparkline and the watchlist sparklines: range options and the /api/history request,
// the points handed to the line chart, the headline at the active point, the planned steps after the history and the last-month trend. No DOM, no React.
import type { LinePoint } from '../../components/charts/LineChart';
import type { SparklineTone } from '../../components/charts/Sparkline';
import type { HistoryRange } from '../../lib/apiTypes';
import { downsample, rangeStart } from '../../lib/portfolioSeries';
import type { PortfolioPoint } from '../../lib/portfolioSeries';
import { monthlyGrowthFactor, parseNumber } from '../../lib/compound';

export const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
];
export const DEFAULT_RANGE: HistoryRange = '1y';
export const RANGE_NAME: Record<HistoryRange, string> = { '1m': 'one month', '3m': 'three months', '6m': 'six months', '1y': 'one year', '5y': 'five years' };

// the request for one chunk of symbols (callers chunk to 25 and de-duplicate first)
export const historyPath = (symbols: string[], range: HistoryRange): string => `/api/history?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}`;

// the most points the chart draws: a year of daily bars or five years of weekly ones are thinned (first and last kept) so scrubbing and morphing stay smooth
export const MAX_POINTS = 120;
export const chartPoints = (points: PortfolioPoint[], max = MAX_POINTS): PortfolioPoint[] => downsample(points, max);

const day = (t: string, opts: Intl.DateTimeFormatOptions, locale?: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
export const fullDate = (t: string, locale?: string) => day(t, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
// axis ticks are day + month (distinct for distinct dates); the year is added only when the points span more than one
// every figure of a point becomes a series value; a figure it does not have (history vs. plan) stays a gap
export const toLinePoints = (points: readonly { t: string }[], locale?: string): LinePoint[] => {
  const oneYear = points.length === 0 || points[0].t.slice(0, 4) === points[points.length - 1].t.slice(0, 4);
  return points.map((p) => {
    const { t, fees: _fees, ...values } = p as { t: string; fees?: number };
    return {
      key: t,
      label: fullDate(t, locale),
      axisLabel: oneYear ? day(t, { day: 'numeric', month: 'short' }, locale) : fullDate(t, locale),
      values: values as Record<string, number>,
    };
  });
};

// base: what the percent is measured against; startGain: the value - invested already there at the first point, left out of the change
export type Headline = { t: string; value: number; invested: number; change: number; changePct: number | null; since: string; base: number; startGain: number };

// the value at the active point (the latest at rest) and its change.
// fromPurchase (the range holds every buy): change = value - invested, the same sum as the unrealised gain of the stats band. Measuring from the
// first close instead would silently drop the gap between the buy price and that day's close.
// Otherwise: growth of (value - invested) since the first point of the range, EXCLUDING purchases made in between, against the money at work
// (the value at the start plus what was bought since).
export const headlineAt = (points: PortfolioPoint[], active: number | null, fromPurchase = false): Headline | null => {
  if (points.length === 0) return null;
  const at = points[Math.min(Math.max(active ?? points.length - 1, 0), points.length - 1)];
  const first = points[0];
  const startGain = fromPurchase ? 0 : first.value - first.invested;
  const change = at.value - at.invested - startGain;
  const base = fromPurchase ? at.invested : first.value + (at.invested - first.invested);
  return { t: at.t, value: at.value, invested: at.invested, change, changePct: base > 0 ? (change / base) * 100 : null, since: first.t, base, startGain };
};

// the portfolio value over the calendar month before the latest point; null when fewer than two points fall in it
export const lastMonthValues = (points: PortfolioPoint[]): number[] | null => {
  if (points.length === 0) return null;
  const from = rangeStart('1m', points[points.length - 1].t);
  const values = points.filter((p) => p.t >= from).map((p) => p.value);
  return values.length >= 2 ? values : null;
};

// the colour of a line that sits next to a signed percent: the same sign as that percent, so the two never disagree (green up, red down, accent level)
export const changeTone = (changePct: number): SparklineTone => (changePct > 0 ? 'success' : changePct < 0 ? 'danger' : 'accent');

// success when the line ends above where it began, danger when below, accent when level
export const trendTone = (values: number[]): SparklineTone => {
  const delta = values[values.length - 1] - values[0];
  return delta > 0 ? 'success' : delta < 0 ? 'danger' : 'accent';
};

// ---- the plan after the last close: money going in as steps, and what it could be worth ----

export type AddStyle = 'monthly' | 'once' | 'weekly';
export const STYLE_OPTIONS: { value: AddStyle; label: string }[] = [{ value: 'monthly', label: 'Monthly step' }, { value: 'once', label: 'One-time' }, { value: 'weekly', label: 'Weekly' }];
export const DEFAULT_GROWTH = 7; // assumed % a year
export const MAX_GROWTH = 30;

// a typed yearly rate, comma or dot, kept between 0 and MAX_GROWTH; null = not a number
export const parseGrowth = (raw: string): number | null => {
  const n = parseNumber(raw.replace('%', ''));
  return Number.isNaN(n) ? null : Math.min(MAX_GROWTH, Math.max(0, n));
};

const DAY = 86_400_000;
const MONTH = (365.25 / 12) * DAY;
const HORIZON_MONTHS: Record<HistoryRange, number> = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, '5y': 60 }; // the plan looks as far ahead as the range looks back
export const ONCE_MONTHS = 12; // "one-time" is money paid today: never more than a year of it

// the contribution day of a month (month0 may run past 11); a day the month does not have becomes its last one
export const contributionDate = (year: number, month0: number, day: number): number => Date.UTC(year, month0, Math.min(day, new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate()));

// a planned Buy Next purchase: contributions fill it first, and that money grows at its own rate; spread: percentage points either side
export type QueuedBuy = { amount: number; rate: number; spread: number };

export type ProjectionInput = {
  monthly: number;
  gap: number; // what the safety buffer still misses
  bufferNow: boolean; // the gap goes in at once, instead of taking the first contributions
  style: AddStyle;
  day: number; // of the month, 1 to 31
  rate: number; // % a year on invested money; cash counts at 0%
  today: string; // YYYY-MM-DD
  logged: boolean; // this month's amount is already in: the next one is next month's
  range: HistoryRange;
  auto?: { spread: number; queue: QueuedBuy[] }; // rates taken from the tickers: adds low and high to every projected point
};
export type ProjectedPoint = { t: string; value?: number; invested?: number; planned?: number; projected?: number; low?: number; high?: number };
// past: the history points at the start of `points`; added: all the money the plan puts in over the window; toBuffer: the part of it that stays cash
export type Projection = { past: PortfolioPoint[]; points: ProjectedPoint[]; added: number; toBuffer: number };

// The history, then the plan from its last close, as far ahead as the range. planned = money in (invested so far plus what is added), stepping on each date
// something is added; projected (rate above 0, or auto) = the holdings at the rate, compounded monthly, plus what is added, plus the buffer cash.
export const projectPlan = (history: PortfolioPoint[], o: ProjectionInput): Projection => {
  if (history.length < 2 || !(o.monthly > 0)) return { past: history, points: history, added: 0, toBuffer: 0 };
  const last = history[history.length - 1];
  const from = Date.parse(last.t);
  const span = (from - Date.parse(history[0].t)) / DAY;
  const months = HORIZON_MONTHS[o.range];
  const lastDay = new Date(from);
  const end = contributionDate(lastDay.getUTCFullYear(), lastDay.getUTCMonth() + months, lastDay.getUTCDate());
  const ahead = (end - from) / DAY;
  const now = Math.max(Date.parse(o.today), from + DAY); // the first day something can still be added

  const start = new Date(now);
  const thisMonth = start.getUTCMonth();
  const skipped = (t: number) => o.logged && new Date(t).getUTCMonth() === thisMonth && t - now < 32 * DAY;
  const monthlyDates = Array.from({ length: months + 2 }, (_, k) => contributionDate(start.getUTCFullYear(), thisMonth + k, o.day)).filter((t) => t >= now && t <= end && !skipped(t));
  const adds = new Map<number, number>();
  const add = (t: number, amount: number) => adds.set(t, (adds.get(t) ?? 0) + amount);
  if (o.style === 'monthly') monthlyDates.forEach((t) => add(t, o.monthly));
  else if (o.style === 'once') add(now, o.monthly * Math.min(monthlyDates.length, ONCE_MONTHS));
  else for (let t = now + 7 * DAY; t <= end; t += 7 * DAY) if (!skipped(t)) add(t, (o.monthly * 12) / 52);
  const lump = o.bufferNow && o.gap > 0 ? o.gap : 0;
  if (lump) add(now, 0); // the day must be on the chart

  // The chart spaces points by their index, so history and plan get the same days per point: they share MAX_POINTS in proportion to their time.
  const step = Math.max(1, (span + ahead) / (MAX_POINTS - 1), span / (history.length - 1));
  const past = downsample(history, Math.round(span / step) + 1);
  const count = Math.max(1, Math.round(ahead / step));
  const grid = Array.from({ length: count }, (_, k) => from + Math.round((ahead * (k + 1)) / count) * DAY);
  // A point next to a contribution date gives way to it, so each step is on its own day. Weekly over years is too many days for that: summed on the grid.
  const exact = adds.size <= MAX_POINTS / 2;
  const shown = new Set(exact ? [...adds.keys(), ...grid.filter((g) => g === end || ![...adds.keys()].some((t) => Math.abs(t - g) < (step / 2) * DAY))] : grid);
  const dates = [...new Set([...adds.keys(), ...grid])].sort((a, b) => a - b);

  // what is invested, in pots with a rate each: the holdings, then the queued buys. Auto runs them three times: base, low, high.
  const queue = o.auto?.queue ?? [];
  const pots = [{ rate: o.rate, spread: o.auto?.spread ?? 0 }, ...queue];
  const cases = (o.auto ? [0, -1, 1] : [0]).map((side) => ({
    factors: pots.map((p) => monthlyGrowthFactor(p.rate + side * p.spread, 'annually')),
    worth: [last.value, ...queue.map(() => 0)],
  }));
  const room = queue.map((q) => q.amount); // what each queued buy still takes
  const line = (planned: number, [projected, low, high]: number[]) => (o.auto ? { planned, projected, low, high } : o.rate > 0 ? { planned, projected } : { planned });
  let cash = 0;
  let added = 0;
  let gap = lump ? 0 : o.gap;
  let before = from;
  const future = dates.flatMap((t): ProjectedPoint[] => {
    for (const c of cases) c.worth = c.worth.map((w, i) => w * c.factors[i] ** ((t - before) / MONTH));
    before = t;
    const amount = adds.get(t) ?? 0;
    const toBuffer = Math.min(amount, gap);
    gap -= toBuffer;
    let left = amount - toBuffer;
    const put = (pot: number, n: number) => cases.forEach((c) => { c.worth[pot] += n; });
    room.forEach((space, i) => {
      const n = Math.min(space, left);
      room[i] -= n;
      left -= n;
      put(i + 1, n);
    });
    put(0, left);
    const atOnce = t === now ? lump : 0;
    cash += toBuffer + atOnce;
    added += amount + atOnce;
    return shown.has(t) ? [{ t: new Date(t).toISOString().slice(0, 10), ...line(last.invested + added, cases.map((c) => c.worth.reduce((a, b) => a + b, cash))) }] : [];
  });
  const junction: ProjectedPoint = { ...last, ...line(last.invested, [last.value, last.value, last.value]) };
  return { past, points: [...past.slice(0, -1), junction, ...future], added, toBuffer: cash };
};
