// The site is deployed before migration 0007 is run by hand. A fake Supabase client with and without it: positions are listed, added and
// edited exactly as before, the new columns are never sent, and the cash balance answers "not available yet" instead of failing.
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { validatePosition } from '../src/lib/portfolio';
import { columnsReady, isMissingSchema } from '../src/lib/schema';
import { entryInput } from '../src/features/dashboard/entryMath';
import { DEFAULT_PLAN, loadPlan, NOT_AVAILABLE, savePlan } from '../src/features/plan/planData';

const OLD = ['ticker', 'region', 'currency', 'quantity', 'buy_price', 'buy_date'];

// answers like PostgREST: a select of an unknown column is 42703, a write of one PGRST204, an unknown table PGRST205
const fakeClient = (migrated: boolean, row: object | null = null) => {
  const writes: object[] = [];
  const columns = migrated ? [...OLD, 'fees', 'asset_type'] : OLD;
  const missingTable = { code: 'PGRST205', message: 'Could not find the table public.user_plan in the schema cache' };
  const from = (table: string) => {
    const gone = table === 'user_plan' && !migrated;
    return {
      select: (cols: string) => ({
        limit: async () => ({ data: [], error: cols === '*' || cols.split(',').every((c) => columns.includes(c)) ? null : { code: '42703', message: 'column does not exist' } }),
        maybeSingle: async () => (gone ? { data: null, error: missingTable } : { data: row, error: null }),
      }),
      insert: async (value: object) => {
        const unknown = Object.keys(value).find((k) => !columns.includes(k));
        if (unknown) return { error: { code: 'PGRST204', message: `Could not find the '${unknown}' column` } };
        writes.push(value);
        return { error: null };
      },
      upsert: async (value: object) => {
        if (gone) return { error: missingTable };
        writes.push(value);
        return { error: null };
      },
    };
  };
  return { client: { from } as unknown as Pick<SupabaseClient, 'from'>, writes };
};

const form = { ticker: 'aapl', region: 'US' as const, mode: 'shares' as const, quantity: '2', amount: '', price: '100', fees: '3', date: '2024-01-02' };

describe('before the migration', () => {
  it('detects the missing columns, so a save sends exactly the columns it sent before', async () => {
    const { client, writes } = fakeClient(false);
    const extras = await columnsReady(client, 'portfolio_positions', 'fees,asset_type');
    expect(extras).toBe(false);
    const checked = validatePosition(entryInput(form, { extras, currency: 'USD', clearType: true }));
    if (!checked.ok) throw new Error('the form must be accepted');
    expect(Object.keys(checked.value).sort()).toEqual([...OLD].sort());
    const { error } = await (client.from('portfolio_positions').insert(checked.value) as unknown as Promise<{ error: unknown }>);
    expect(error).toBeNull();
    expect(writes).toHaveLength(1);
  });
  it('says the plan is unavailable, on load and on save, instead of failing', async () => {
    const { client, writes } = fakeClient(false);
    expect(await loadPlan(client)).toEqual({ status: 'unavailable' });
    expect(await savePlan(client, { ...DEFAULT_PLAN, cash: 10 })).toEqual({ ok: false, message: NOT_AVAILABLE });
    expect(writes).toEqual([]);
  });
  it('tells a missing schema apart from other failures', async () => {
    for (const code of ['42703', '42P01', 'PGRST204', 'PGRST205']) expect(isMissingSchema({ code })).toBe(true);
    expect(isMissingSchema({ code: '42501' })).toBe(false);
    expect(isMissingSchema(null)).toBe(false);
    const down = { from: () => { throw new Error('offline'); } } as unknown as Pick<SupabaseClient, 'from'>;
    expect(await loadPlan(down)).toEqual({ status: 'error' });
    expect(await columnsReady(down, 'portfolio_positions', 'fees')).toBe(false);
  });
});

describe('after the migration', () => {
  it('sends the fees', async () => {
    const { client } = fakeClient(true);
    const extras = await columnsReady(client, 'portfolio_positions', 'fees,asset_type');
    expect(extras).toBe(true);
    expect(validatePosition(entryInput(form, { extras }))).toMatchObject({ ok: true, value: { fees: 3 } });
  });
  it('gives the defaults with no row yet, and only the plan fields of a stored one', async () => {
    expect(await loadPlan(fakeClient(true).client)).toEqual({ status: 'ready', plan: DEFAULT_PLAN });
    const stored = { ...DEFAULT_PLAN, cash: 500, currency: 'USD' };
    expect(await loadPlan(fakeClient(true, { ...stored, user_id: 'u1', updated_at: 'x' }).client)).toEqual({ status: 'ready', plan: stored });
  });
  it('saves the whole row without user_id, and refuses bad values before any request', async () => {
    const { client, writes } = fakeClient(true);
    expect(await savePlan(client, { ...DEFAULT_PLAN, cash: 500 })).toEqual({ ok: true });
    expect(writes).toHaveLength(1);
    expect(Object.keys(writes[0]).sort()).toEqual([...Object.keys(DEFAULT_PLAN), 'updated_at'].sort());
    for (const bad of [{ cash: -1 }, { cash: NaN }, { buffer_months: 13 }, { goal_amount: -5 }]) expect((await savePlan(client, { ...DEFAULT_PLAN, ...bad })).ok).toBe(false);
    expect(writes).toHaveLength(1);
  });
});
