// The user_plan row (migration 0007): its shape, its checks, and loading / saving it through a Supabase client. No React.
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_CURRENCY, isCurrencyCode } from '../../lib/currency';
import type { CurrencyCode } from '../../lib/currency';
import { isMissingSchema } from '../../lib/schema';

export const GOALS = ['wealth', 'purchase', 'runway'] as const;
export const RISKS = ['cautious', 'balanced', 'growth'] as const;

export type Plan = {
  cash: number;
  currency: CurrencyCode; // of every amount in the row
  monthly_saving: number;
  monthly_expenses: number;
  buffer_months: number; // 1 to 12
  goal: (typeof GOALS)[number];
  goal_amount: number | null;
  goal_year: number | null;
  risk: (typeof RISKS)[number];
};

// the same defaults as the table
export const DEFAULT_PLAN: Plan = {
  cash: 0, currency: DEFAULT_CURRENCY, monthly_saving: 0, monthly_expenses: 0, buffer_months: 3, goal: 'wealth', goal_amount: null, goal_year: null, risk: 'balanced',
};

export type PlanStatus = 'loading' | 'ready' | 'unavailable' | 'error'; // unavailable: the table is not there yet
export type PlanLoad = { status: 'ready'; plan: Plan } | { status: 'unavailable' | 'error' };
export type SaveResult = { ok: true } | { ok: false; message: string };

export const NOT_AVAILABLE = 'Not available yet.';

type Client = Pick<SupabaseClient, 'from'>;

const amount = (n: number) => Number.isFinite(n) && n >= 0;

export const validPlan = (p: Plan): boolean =>
  [p.cash, p.monthly_saving, p.monthly_expenses].every(amount) &&
  isCurrencyCode(p.currency) &&
  Number.isInteger(p.buffer_months) && p.buffer_months >= 1 && p.buffer_months <= 12 &&
  GOALS.includes(p.goal) && RISKS.includes(p.risk) &&
  (p.goal_amount === null || amount(p.goal_amount)) &&
  (p.goal_year === null || Number.isInteger(p.goal_year));

// only the plan's own fields, so a row read back can be written again (no user_id or updated_at)
const fields = (row: Plan): Plan => {
  const keys = Object.keys(DEFAULT_PLAN) as (keyof Plan)[];
  return Object.fromEntries(keys.map((k) => [k, row[k]])) as Plan;
};

export const loadPlan = async (client: Client): Promise<PlanLoad> => {
  try {
    const { data, error } = await client.from('user_plan').select('*').maybeSingle();
    if (error) return { status: isMissingSchema(error) ? 'unavailable' : 'error' };
    return { status: 'ready', plan: data ? fields(data as Plan) : DEFAULT_PLAN }; // no row yet: the defaults
  } catch {
    return { status: 'error' };
  }
};

// writes the whole row; user_id is never sent, the column default fills it
export const savePlan = async (client: Client, plan: Plan): Promise<SaveResult> => {
  if (!validPlan(plan)) return { ok: false, message: 'Enter amounts of 0 or more.' };
  try {
    const { error } = await client.from('user_plan').upsert({ ...fields(plan), updated_at: new Date().toISOString() });
    if (!error) return { ok: true };
    return { ok: false, message: isMissingSchema(error) ? NOT_AVAILABLE : 'Could not save. Please try again.' };
  } catch {
    return { ok: false, message: 'Could not reach the server. Check your connection.' };
  }
};
