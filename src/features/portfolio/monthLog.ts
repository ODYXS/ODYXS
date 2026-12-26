// The month log (month_log table, migration 0008): how much was put in each month, and the risk score noted once a month. Pure rules first, then
// loading and saving through a Supabase client. No React.
import type { SupabaseClient } from '@supabase/supabase-js';
import { isCurrencyCode } from '../../lib/currency';
import { MAX_AMOUNT } from '../../lib/portfolio';
import { isMissingSchema } from '../../lib/schema';
import { NOT_AVAILABLE } from '../plan/planData';

export type MonthLog = { month: string; contributed: number; currency: string; risk_score: number | null }; // month: YYYY-MM-01

type Refused = { ok: false; message: string };
export type MonthSave = { ok: true; row: MonthLog } | Refused;
type Client = Pick<SupabaseClient, 'from'>;

const TABLE = 'month_log';
const COLUMNS = 'month,contributed,currency,risk_score';
const OFFLINE = 'Could not reach the server. Check your connection.';

// the month of a day, in the local calendar
export const monthOf = (now: Date = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

export const contributionError = (amount: number, currency: string): string | null =>
  !(Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT) ? 'Enter an amount above 0.'
  : !isCurrencyCode(currency) ? 'That currency is not supported.'
  : null;

// Contributions of one month add up. A month with money in it keeps its currency: another one is refused, converting is the caller's job.
export const addToMonth = (row: Pick<MonthLog, 'contributed' | 'currency'> | null, amount: number, currency: string): { ok: true; contributed: number; currency: string } | Refused => {
  const error = contributionError(amount, currency);
  if (error) return { ok: false, message: error };
  if (row && row.contributed > 0 && row.currency !== currency) return { ok: false, message: `This month is logged in ${row.currency}. Add the amount in ${row.currency}.` };
  return { ok: true, contributed: Math.round(((row?.contributed ?? 0) + amount) * 100) / 100, currency };
};

export const needsSnapshot = (rows: readonly MonthLog[], month: string, score: number): boolean =>
  Number.isFinite(score) && score >= 0 && score <= 100 && (rows.find((r) => r.month === month)?.risk_score ?? null) === null;

// the row in its place, oldest month first
export const putMonth = (rows: readonly MonthLog[], row: MonthLog): MonthLog[] => [...rows.filter((r) => r.month !== row.month), row].sort((a, b) => a.month.localeCompare(b.month));

export const loadMonthLog = async (client: Client): Promise<{ status: 'ready'; rows: MonthLog[] } | { status: 'unavailable' | 'error' }> => {
  try {
    const { data, error } = await client.from(TABLE).select(COLUMNS).order('month', { ascending: true });
    if (error) return { status: isMissingSchema(error) ? 'unavailable' : 'error' };
    return { status: 'ready', rows: data as unknown as MonthLog[] };
  } catch {
    return { status: 'error' };
  }
};

const refusal = (error: { code?: string }): Refused => ({ ok: false, message: isMissingSchema(error) ? NOT_AVAILABLE : 'Could not save. Please try again.' });

// only the given columns change, so the money and the score of a month never overwrite each other. user_id is never sent.
const write = async (client: Client, values: Partial<MonthLog>): Promise<MonthSave> => {
  const { data, error } = await client.from(TABLE).upsert({ ...values, updated_at: new Date().toISOString() }).select(COLUMNS).single();
  return error ? refusal(error) : { ok: true, row: data as unknown as MonthLog };
};

// the month is read again first: another device may have added to it since the page loaded
export const saveContribution = async (client: Client, month: string, amount: number, currency: string): Promise<MonthSave> => {
  const bad = contributionError(amount, currency);
  if (bad) return { ok: false, message: bad };
  try {
    const { data, error } = await client.from(TABLE).select(COLUMNS).eq('month', month).maybeSingle();
    if (error) return refusal(error);
    const sum = addToMonth(data as unknown as MonthLog | null, amount, currency);
    return sum.ok ? await write(client, { month, contributed: sum.contributed, currency: sum.currency }) : sum;
  } catch {
    return { ok: false, message: OFFLINE };
  }
};

export const saveRisk = async (client: Client, month: string, score: number): Promise<MonthSave> => {
  try {
    return await write(client, { month, risk_score: Math.round(score) });
  } catch {
    return { ok: false, message: OFFLINE };
  }
};
