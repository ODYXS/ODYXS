// Pure maths of the personal savings plan: the three-step directive (buffer, monthly investing rule, trajectory), the check of the chosen
// risk comfort against the Risk check, and the planned lines drawn after the portfolio history. No DOM, no React, no network.
// All amounts are in one currency. The return rates are stated assumptions, never a forecast.
import { monthlyGrowthFactor } from '../../lib/compound';
import type { PortfolioPoint } from '../../lib/portfolioSeries';
import { RISK_RULES } from '../dashboard/riskMath';
import type { Kind, RiskLevel } from '../dashboard/riskMath';
import type { Plan } from './planData';

export const CORE_PCT: Record<Plan['risk'], number> = { cautious: 90, balanced: 80, growth: 70 }; // the rest goes to conviction picks
export const RATES = { low: 0, base: 5, high: 8 } as const; // assumed % a year on invested money; cash counts at 0%
export const DEFAULT_YEARS: Record<Plan['goal'], number> = { wealth: 10, purchase: 5, runway: 3 };
export const CONCENTRATION_TARGET = RISK_RULES.concentration.watch; // the same line the Risk check draws
const MAX_MONTHS = 720;
export const DISCLAIMER = 'Personal planning simulation for informational purposes, not financial advice.';

export type PlanInput = {
  invested: number; // value of the priced holdings
  cash: number;
  monthly: number;
  expenses: number; // essential, per month
  bufferMonths: number;
  goal: Plan['goal'];
  goalAmount: number | null;
  goalYear: number | null;
  risk: Plan['risk'];
  holdings: { ticker: string; value: number; kind?: Kind }[]; // biggest first, one per ticker
  year: number; // the current calendar year
};

export type Buffer =
  | { state: 'unsized' } // no expenses entered
  | { state: 'complete'; target: number }
  | { state: 'building'; target: number; gap: number; perMonth: number; months: number }
  | { state: 'stuck'; target: number; gap: number }; // nothing saved each month

export const bufferOf = ({ cash, expenses, bufferMonths, monthly }: Pick<PlanInput, 'cash' | 'expenses' | 'bufferMonths' | 'monthly'>): Buffer => {
  const target = expenses * bufferMonths;
  if (!(target > 0)) return { state: 'unsized' };
  const gap = target - cash;
  if (gap < 0.005) return { state: 'complete', target };
  if (!(monthly > 0)) return { state: 'stuck', target, gap };
  return { state: 'building', target, gap, perMonth: Math.min(monthly, gap), months: Math.ceil(gap / monthly - 1e-9) };
};

export const gapOf = (b: Buffer): number => (b.state === 'building' || b.state === 'stuck' ? b.gap : 0);

export type MonthState = { value: number; added: number; cash: number }; // added: money put into the portfolio so far

// month by month (index 0 = today): the buffer is filled first, what is left of the monthly amount is invested at the end of the month
export const trajectory = (p: { start: number; cash: number; monthly: number; gap: number; months: number; rate: number }): MonthState[] => {
  const factor = monthlyGrowthFactor(p.rate, 'annually');
  const out: MonthState[] = [{ value: p.start, added: 0, cash: p.cash }];
  let { start: value, cash, gap } = p;
  let added = 0;
  for (let m = 1; m <= p.months; m += 1) {
    const toBuffer = Math.min(p.monthly, gap);
    const invest = p.monthly - toBuffer;
    gap -= toBuffer;
    cash += toBuffer;
    value = value * factor + invest;
    added += invest;
    out.push({ value, added, cash });
  }
  return out;
};

export type Concentration = { ticker: string; now: number; after: number; fund: boolean };

export type Directive = {
  buffer: Buffer;
  invest: { amount: number; core: number; conviction: number; corePct: number };
  concentration: Concentration | null;
  years: number;
  end: { low: number; base: number; high: number; putIn: number };
  goal: { target: number; reached: boolean; months: number | null } | null; // months: until the base case gets there
};

export const directive = (input: PlanInput): Directive => {
  const { monthly, cash, invested, holdings } = input;
  const buffer = bufferOf(input);
  const gap = gapOf(buffer);
  const corePct = CORE_PCT[input.risk];
  const core = (monthly * corePct) / 100;

  const total = holdings.reduce((s, h) => s + h.value, 0);
  const top = holdings[0];
  const concentration = top && total > 0 ? { ticker: top.ticker, now: (top.value / total) * 100, after: (top.value / (total + 12 * monthly)) * 100, fund: top.kind === 'ETF' } : null;

  const years = input.goalYear !== null && input.goalYear > input.year ? Math.min(60, input.goalYear - input.year) : DEFAULT_YEARS[input.goal];
  const months = years * 12;
  const run = (rate: number, n: number) => trajectory({ start: invested, cash, monthly, gap, months: n, rate });
  const sum = (s: MonthState) => s.value + s.cash;
  const base = run(RATES.base, MAX_MONTHS);
  const end = { low: sum(run(RATES.low, months)[months]), base: sum(base[months]), high: sum(run(RATES.high, months)[months]), putIn: invested + cash + monthly * months };

  let goal: Directive['goal'] = null;
  if (input.goalAmount !== null && input.goalAmount > 0) {
    // a purchase is paid from what sits above the safety buffer; wealth and runway count everything
    const reserve = input.goal === 'purchase' && buffer.state !== 'unsized' ? buffer.target : 0;
    const need = input.goalAmount + reserve;
    const reached = invested + cash >= need;
    const at = reached ? 0 : base.findIndex((s) => sum(s) >= need);
    goal = { target: input.goalAmount, reached, months: at < 0 ? null : at };
  }
  return { buffer, invest: { amount: monthly, core, conviction: monthly - core, corePct }, concentration, years, end, goal };
};

// ---- plain English ----

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
export const duration = (months: number) => {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y > 0 && count(y, 'year'), (m > 0 || y === 0) && count(m, 'month')].filter(Boolean).join(' ');
};
const pct = (n: number) => `${Math.round(n)}%`;

export type DirectiveText = { priority: string; rule: string; path: string; goal: string | null; next: string; short: string; shortEnd: string };

export const directiveText = (d: Directive, input: PlanInput, money: (n: number) => string): DirectiveText => {
  const { buffer: b, invest: i, concentration: c } = d;
  const planned = i.amount > 0; // without a monthly amount step 2 only asks for it and step 3 promises nothing

  const priority =
    b.state === 'unsized' ? 'Add your essential monthly expenses to size your safety buffer.'
    : b.state === 'complete' ? `Safety buffer complete: your cash covers ${count(input.bufferMonths, 'month')} of essential expenses (${money(b.target)}).`
    : b.state === 'stuck' ? `Your safety buffer needs ${money(b.gap)} more to reach ${money(b.target)}. Enter a monthly amount to see how long it takes.`
    : b.months === 1 ? `Build your emergency cash buffer to ${money(b.target)} first: set aside ${money(b.perMonth)} this month.`
    : `Build your emergency cash buffer to ${money(b.target)} first: ${money(b.perMonth)} a month for ${duration(b.months)}.`;

  const split = `${money(i.core)} into broad core ETFs (${i.corePct}%) and ${money(i.conviction)} into conviction picks (${100 - i.corePct}%)`;
  const rule =
    !planned ? 'Enter a monthly amount to get your investing rule.'
    : b.state === 'building' ? `Once the buffer is built (${b.months === 1 ? 'after this month' : `in ${duration(b.months)}`}), invest ${money(i.amount)} a month: ${split}.`
    : `Invest ${money(i.amount)} a month: ${split}.`;

  const spread =
    !c ? 'You have no priced holdings yet, so start with the broad core.'
    : c.fund ? `Your largest holding, ${c.ticker} (${pct(c.now)}), is an ETF, so it already spreads over many companies.`
    : c.now < CONCENTRATION_TARGET ? `Your largest holding, ${c.ticker}, is ${pct(c.now)} of your portfolio, under the ${CONCENTRATION_TARGET}% watch level.`
    : `This brings ${c.ticker} down from ${pct(c.now)} of your portfolio toward under ${CONCENTRATION_TARGET}%: about ${pct(c.after)} after 12 monthly investments, if prices do not move and you add no ${c.ticker}.`;

  const when = input.year + d.years;
  const path = !planned ? 'Your trajectory shows here once you have a monthly amount.'
    : `In ${count(d.years, 'year')} (${when}), your portfolio and cash could be about ${money(d.end.low)} (low), ${money(d.end.base)} (base) or ${money(d.end.high)} (high). You would have ${money(d.end.putIn)} in: today's total plus your monthly amounts.`;

  let goal: string | null = null;
  if (d.goal && planned) {
    const above = input.goal === 'purchase' && b.state !== 'unsized' ? ' above your safety buffer' : '';
    const target = `${money(d.goal.target)}${above}`;
    goal =
      d.goal.reached ? `Goal already reached: you have ${target} today.`
      : d.goal.months === null ? `At this pace the base case does not reach ${target} within ${MAX_MONTHS / 12} years.`
      : d.goal.months <= d.years * 12 ? `In the base case you reach ${target} in about ${duration(d.goal.months)}.`
      : `The base case does not reach ${target} by ${when}: it would take about ${duration(d.goal.months)}.`;
  }

  const empty = !(input.monthly > 0) && b.state === 'unsized';
  const next = empty ? 'Tell My Plan your monthly amount and essential expenses to get your next move.' : b.state === 'complete' ? rule : priority;
  const short =
    empty ? 'Add your amounts below'
    : b.state === 'building' ? `Buffer: ${money(b.perMonth)} a month, ${duration(b.months)}`
    : b.state === 'stuck' ? `Buffer: ${money(b.gap)} to go`
    : planned ? `Invest ${money(i.amount)} a month, ${i.corePct}/${100 - i.corePct}`
    : 'Add a monthly amount';
  return { priority, rule: planned ? `${rule} ${spread}` : rule, path, goal, next, short, shortEnd: planned ? `Base, ${count(d.years, 'year')}: ${money(d.end.base)}` : '' };
};

// ---- the risk comfort against the Risk check ----

const DISAGREES: Record<Plan['risk'], RiskLevel[]> = { cautious: ['elevated', 'high'], balanced: ['high'], growth: ['low'] };

export const riskWarning = (comfort: Plan['risk'], level: RiskLevel, score: number): string | null => {
  if (!DISAGREES[comfort].includes(level)) return null;
  const name = comfort.charAt(0).toUpperCase() + comfort.slice(1);
  return comfort === 'growth'
    ? `You chose ${name}, but your Risk check reads ${level} (${score} out of 100): your portfolio is calmer than the swings you said you accept.`
    : `You chose ${name}, but your Risk check reads ${level} (${score} out of 100): your portfolio carries more risk than you said you are comfortable with.`;
};

// ---- the planned lines after the portfolio history ----

export type OverlayPoint = { t: string; value?: number; invested?: number; planned?: number; low?: number; base?: number; high?: number };

const DAY = 86_400_000;
const at = (list: number[], x: number) => {
  const k = Math.min(Math.floor(x), list.length - 2);
  return list[k] + (list[k + 1] - list[k]) * (x - k);
};

// The history followed by the plan from its last close: money in (today's invested amount plus planned investments) and the portfolio value at
// the three assumed rates. The chart places points evenly, so the future uses about the same days per point as the history. 3 to 12 months ahead.
export const planOverlay = (history: PortfolioPoint[], monthly: number, gap: number): OverlayPoint[] => {
  if (history.length < 2 || !(monthly > 0)) return history;
  const first = history[0];
  const last = history[history.length - 1];
  const span = (Date.parse(last.t) - Date.parse(first.t)) / DAY;
  const ahead = Math.min(365, Math.max(91, span));
  const steps = Math.max(1, Math.round(ahead / Math.max(1, span / (history.length - 1))));
  const runs = [RATES.low, RATES.base, RATES.high].map((rate) => trajectory({ start: last.value, cash: 0, monthly, gap, months: 13, rate }));
  const added = runs[0].map((s) => s.added);
  const [low, base, high] = runs.map((r) => r.map((s) => s.value));
  const junction: OverlayPoint = { ...last, planned: last.invested, low: last.value, base: last.value, high: last.value };
  const future = Array.from({ length: steps }, (_, k): OverlayPoint => {
    const days = (ahead * (k + 1)) / steps;
    const m = days / (365.25 / 12);
    return {
      t: new Date(Date.parse(last.t) + Math.round(days) * DAY).toISOString().slice(0, 10),
      planned: last.invested + at(added, m), low: at(low, m), base: at(base, m), high: at(high, m),
    };
  });
  return [...history.slice(0, -1), junction, ...future];
};
