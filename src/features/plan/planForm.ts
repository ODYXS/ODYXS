// The My Plan form: its text fields, their checks, the plan row in another currency, and the numbers carried over from the savings calculator
// (localStorage, checked on every read). No React.
import { parseNumber, validateInputs } from '../../lib/compound';
import { isCurrencyCode } from '../../lib/currency';
import type { CurrencyCode } from '../../lib/currency';
import type { Plan } from './planData';

export type PlanForm = {
  cash: string;
  mode: 'direct' | 'income'; // income: monthly = income minus essential expenses; the income itself is never saved
  monthly: string;
  income: string;
  expenses: string;
  bufferMonths: string;
  goal: Plan['goal'];
  goalAmount: string;
  goalYear: string;
  risk: Plan['risk'];
};

const AMOUNTS = ['cash', 'monthly', 'income', 'expenses', 'goalAmount'] as const;
const MAX_AMOUNT = 1e9;

export type Convert = (amount: number, from: string, to: string) => number | null;

const cents = (n: number) => Math.round(n * 100) / 100;
// zero needs no exchange rate
const moved = (n: number, from: string, to: string, convert: Convert): number | null => {
  if (n === 0 || from === to) return n;
  const v = convert(n, from, to);
  return v === null ? null : cents(v);
};

// every amount of the row in another currency; null when a rate is missing (amounts are never relabelled)
export const planInCurrency = (plan: Plan, to: CurrencyCode, convert: Convert): Plan | null => {
  const [cash, monthly_saving, monthly_expenses, goal] = [plan.cash, plan.monthly_saving, plan.monthly_expenses, plan.goal_amount ?? 0].map((n) => moved(n, plan.currency, to, convert));
  if (cash === null || monthly_saving === null || monthly_expenses === null || goal === null) return null;
  return { ...plan, currency: to, cash, monthly_saving, monthly_expenses, goal_amount: plan.goal_amount === null ? null : goal };
};

const text = (n: number | null) => (n ? String(n) : '');

export const formFrom = (p: Plan): PlanForm => ({
  cash: text(p.cash), mode: 'direct', monthly: text(p.monthly_saving), income: '', expenses: text(p.monthly_expenses),
  bufferMonths: String(p.buffer_months), goal: p.goal, goalAmount: text(p.goal_amount), goalYear: p.goal_year === null ? '' : String(p.goal_year), risk: p.risk,
});

// unsaved edits typed in one currency, shown in another; an amount that cannot be converted is dropped
export const editsInCurrency = (edits: Partial<PlanForm>, from: CurrencyCode, to: CurrencyCode, convert: Convert): Partial<PlanForm> => {
  if (from === to) return edits;
  const out = { ...edits };
  for (const key of AMOUNTS) {
    const raw = out[key];
    if (raw === undefined || raw.trim() === '') continue;
    const v = moved(parseNumber(raw), from, to, convert);
    if (v === null || !Number.isFinite(v)) delete out[key];
    else out[key] = String(v);
  }
  return out;
};

export type ParsedPlan = { plan: Plan; errors: Partial<Record<keyof PlanForm, string>>; note: string | null };

// always returns a usable plan (a bad field counts as empty, for the live directive); save only when there are no errors
export const parseForm = (f: PlanForm, currency: CurrencyCode, year: number): ParsedPlan => {
  const errors: ParsedPlan['errors'] = {};
  const amount = (key: (typeof AMOUNTS)[number]) => {
    if (f[key].trim() === '') return 0;
    const n = parseNumber(f[key]);
    if (Number.isFinite(n) && n >= 0 && n <= MAX_AMOUNT) return n;
    errors[key] = 'Enter an amount from 0 to 1,000,000,000.';
    return 0;
  };
  const cash = amount('cash');
  const expenses = amount('expenses');
  let monthly = 0;
  let note: string | null = null;
  if (f.mode === 'income') {
    const income = amount('income');
    monthly = Math.max(0, cents(income - expenses));
    if (income > 0 && income < expenses) note = 'Your expenses are higher than your income, so nothing is left to save.';
  } else monthly = amount('monthly');
  const goalAmount = amount('goalAmount');

  let goalYear: number | null = null;
  if (f.goalYear.trim() !== '') {
    const y = Number(f.goalYear.trim());
    if (Number.isInteger(y) && y > year && y <= year + 60) goalYear = y;
    else errors.goalYear = `Enter a year from ${year + 1} to ${year + 60}, or leave it empty.`;
  }
  const months = Number(f.bufferMonths);
  return {
    plan: {
      cash, currency, monthly_saving: monthly, monthly_expenses: expenses, buffer_months: Number.isInteger(months) && months >= 1 && months <= 12 ? months : 3,
      goal: f.goal, goal_amount: goalAmount > 0 ? goalAmount : null, goal_year: goalYear, risk: f.risk,
    },
    errors,
    note,
  };
};

// ---- numbers carried over from /savings ----

export const HANDOFF_KEY = 'fh-plan-handoff';
const HANDOFF_LIFE_MS = 24 * 60 * 60 * 1000; // long enough to sign in, short enough not to resurface later

export type Handoff = { currency: CurrencyCode; initial: number; monthly: number; years: number; rate: number; at: number };

export const parseHandoff = (raw: string | null, now: number): Handoff | null => {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const { currency, initial, monthly, years, rate, at } = v as Record<string, unknown>;
    if (!isCurrencyCode(currency) || ![initial, monthly, years, rate, at].every((n) => typeof n === 'number')) return null;
    if (!(now - (at as number) >= 0 && now - (at as number) < HANDOFF_LIFE_MS)) return null;
    const checked = validateInputs({ initial: initial as number, monthly: monthly as number, years: years as number, annualReturnPct: rate as number, frequency: 'monthly' });
    if (!checked.ok) return null;
    return { currency, initial: checked.value.initial, monthly: checked.value.monthly, years: checked.value.years, rate: checked.value.annualReturnPct, at: at as number };
  } catch {
    return null;
  }
};

export const readHandoff = (): Handoff | null => {
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    const handoff = parseHandoff(raw, Date.now());
    if (raw && !handoff) localStorage.removeItem(HANDOFF_KEY); // expired or not ours
    return handoff;
  } catch {
    return null;
  }
};

// false when the browser blocks storage: the numbers cannot be carried over
export const saveHandoff = (h: Omit<Handoff, 'at'>): boolean => {
  try {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify({ ...h, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
};

export const clearHandoff = () => {
  try {
    localStorage.removeItem(HANDOFF_KEY);
  } catch {
    // storage blocked: nothing was kept
  }
};
