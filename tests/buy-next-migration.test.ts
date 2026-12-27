// Migrations 0008 (Buy next, month log, target price, note) and 0009 (the order of the queue): the SQL file keeps the safety rules of the older ones, and the site works before it
// has been run by hand: a note is never sent, the month log answers "not available yet". A fake Supabase client stands for both cases.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { saveOrder } from '../src/features/dashboard/data/useOwnedRows';
import { sendable } from '../src/features/dashboard/data/usePositions';
import { NOT_AVAILABLE } from '../src/features/plan/planData';
import { addToMonth, loadMonthLog, monthOf, needsSnapshot, putMonth, saveContribution, saveRisk } from '../src/features/portfolio/monthLog';
import type { MonthLog } from '../src/features/portfolio/monthLog';
import { byPosition, placed, validatePosition } from '../src/lib/portfolio';

const sql = readFileSync(resolve(__dirname, '../supabase/migrations/0008_buy_next.sql'), 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase();

describe('0008_buy_next.sql', () => {
  it('can run more than once', () => {
    const count = (re: RegExp) => (sql.match(re) ?? []).length;
    expect(count(/create table /g)).toBe(count(/create table if not exists /g));
    expect(count(/add column /g)).toBe(count(/add column if not exists /g));
    expect(count(/create policy /g)).toBe(count(/drop policy if exists /g));
    expect(sql).not.toMatch(/drop table|drop column|delete from|truncate/);
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
  it('locks both tables to their own user and gives anon nothing', () => {
    for (const table of ['buy_next', 'month_log']) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`create policy own_rows on public.${table} for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)`);
    }
    expect(sql).toContain('grant select, insert, update, delete on table public.buy_next, public.month_log to authenticated');
    expect(sql).toContain('revoke all on table public.buy_next, public.month_log from anon');
  });
  it('checks what the new columns may hold', () => {
    expect(sql).toMatch(/note text null check \(char_length\(note\) <= 280\)/);
    expect(sql).toMatch(/target_price numeric null check \(target_price > 0\)/);
    expect(sql).toMatch(/formatted jsonb null check \(.*char_length\(formatted::text\) <= \d+\)/);
    expect(sql).toContain('unique (user_id, ticker)');
    expect(sql).toContain('primary key (user_id, month)');
  });
});

describe('the order of the queue', () => {
  it('adds one nullable column, safely, and leaves policies and grants alone', () => {
    const nine = readFileSync(resolve(__dirname, '../supabase/migrations/0009_buy_next_position.sql'), 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim().toLowerCase();
    expect(nine).toBe("alter table public.buy_next add column if not exists position integer null; notify pgrst, 'reload schema';");
  });

  const queue = [{ id: 'a', position: null }, { id: 'b', position: 2 }, { id: 'c', position: 1 }, { id: 'd', position: null }];
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id).join('');

  it('lists placed rows first, then the others as they were loaded; without the column nothing moves', () => {
    expect(ids(byPosition(queue))).toBe('cbad');
    expect(ids(byPosition([{ id: 'x' }, { id: 'y' }] as { id: string; position?: number }[]))).toBe('xy');
    expect(placed(queue, ['d', 'a', 'b', 'c']).map((r) => [r.id, r.position])).toEqual([['d', 1], ['a', 2], ['b', 3], ['c', 4]]);
  });

  // records each write; the ids in `refuse` fail while it is the first pass
  const fake = (refuse: string[] = []) => {
    const writes: [string, object][] = [];
    const client = {
      from: () => ({ update: (value: object) => ({ eq: async (_: string, id: string) => { writes.push([id, value]); return { error: refuse.includes(id) ? { code: 'x' } : null }; } }) }),
    } as unknown as Pick<SupabaseClient, 'from'>;
    return { client, writes };
  };

  it('writes only the place, only of the rows that moved', async () => {
    const before = [{ id: 'a', position: 1 }, { id: 'b', position: 2 }, { id: 'c', position: 3 }];
    const { client, writes } = fake();
    expect(await saveOrder(client, 'buy_next', before, placed(before, ['b', 'a', 'c']))).toBe(true);
    expect(writes).toEqual([['b', { position: 1 }], ['a', { position: 2 }]]);
  });

  it('puts the old places back when a write fails', async () => {
    const before = [{ id: 'a', position: 1 }, { id: 'b', position: null }];
    const { client, writes } = fake(['b']);
    expect(await saveOrder(client, 'buy_next', before, placed(before, ['b', 'a']))).toBe(false);
    expect(writes.slice(2)).toEqual([['a', { position: 1 }], ['b', { position: null }]]);
  });
});

const MONTH = '2026-12-01';
const row = (over: Partial<MonthLog> = {}): MonthLog => ({ month: MONTH, contributed: 200, currency: 'EUR', risk_score: 74, ...over });

// one month row in memory, answering like PostgREST; an upsert changes only the columns it is given
const fakeClient = (migrated: boolean, stored: MonthLog | null = null) => {
  let kept = stored;
  const writes: Record<string, unknown>[] = [];
  const error = migrated ? null : { code: 'PGRST205', message: 'Could not find the table public.month_log in the schema cache' };
  const client = {
    from: () => ({
      select: () => ({
        order: async () => ({ data: migrated && kept ? [kept] : migrated ? [] : null, error }),
        eq: () => ({ maybeSingle: async () => ({ data: migrated ? kept : null, error }) }),
      }),
      upsert: (value: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            if (error) return { data: null, error };
            writes.push(value);
            const { updated_at: _at, ...columns } = value;
            kept = { month: MONTH, contributed: 0, currency: 'EUR', risk_score: null, ...kept, ...columns };
            return { data: kept, error: null };
          },
        }),
      }),
    }),
  } as unknown as Pick<SupabaseClient, 'from'>;
  return { client, writes };
};

describe('before the migration', () => {
  it('leaves a note out of the request, and keeps it afterwards', () => {
    const input = { ticker: 'AAPL', quantity: 1, buy_price: 100, buy_date: '2024-01-02', note: 'Because' };
    for (const extras8 of [false, null]) {
      const v = validatePosition(sendable(input, extras8));
      expect(v.ok && 'note' in v.value).toBe(false);
    }
    expect(validatePosition(sendable(input, true))).toMatchObject({ ok: true, value: { note: 'Because' } });
  });
  it('says the month log is not available, on load and on save, instead of failing', async () => {
    const { client, writes } = fakeClient(false);
    expect(await loadMonthLog(client)).toEqual({ status: 'unavailable' });
    expect(await saveContribution(client, MONTH, 100, 'EUR')).toEqual({ ok: false, message: NOT_AVAILABLE });
    expect(await saveRisk(client, MONTH, 70)).toEqual({ ok: false, message: NOT_AVAILABLE });
    expect(writes).toEqual([]);
  });
});

describe('month log', () => {
  it('adds up the contributions of a month, without float dust', () => {
    expect(addToMonth(null, 120, 'USD')).toEqual({ ok: true, contributed: 120, currency: 'USD' });
    expect(addToMonth(row(), 50.5, 'EUR')).toEqual({ ok: true, contributed: 250.5, currency: 'EUR' });
    expect(addToMonth(row({ contributed: 0.1 }), 0.2, 'EUR')).toMatchObject({ contributed: 0.3 });
  });
  it('refuses another currency once the month has money in it, in plain words', () => {
    expect(addToMonth(row(), 50, 'USD')).toEqual({ ok: false, message: 'This month is logged in EUR. Add the amount in EUR.' });
    expect(addToMonth(row({ contributed: 0 }), 50, 'USD')).toEqual({ ok: true, contributed: 50, currency: 'USD' }); // only a risk score so far
  });
  it('refuses unusable amounts and currencies before any request', async () => {
    const { client, writes } = fakeClient(true, row());
    for (const n of [0, -5, NaN, Infinity, 1e10]) expect((await saveContribution(client, MONTH, n, 'EUR')).ok).toBe(false);
    expect((await saveContribution(client, MONTH, 5, 'XXX')).ok).toBe(false);
    expect(writes).toEqual([]);
  });
  it('adds to what the database holds now, never sends user_id, and leaves the risk score alone', async () => {
    const { client, writes } = fakeClient(true, row({ contributed: 300 })); // another device added 100 since the page loaded
    expect(await saveContribution(client, MONTH, 50, 'EUR')).toEqual({ ok: true, row: row({ contributed: 350 }) });
    expect(Object.keys(writes[0]).sort()).toEqual(['contributed', 'currency', 'month', 'updated_at']);
  });
  it('writes only the score for a snapshot, and needs one only while the month has none', async () => {
    const { client, writes } = fakeClient(true, row({ risk_score: null }));
    expect(await saveRisk(client, MONTH, 71.6)).toEqual({ ok: true, row: row({ risk_score: 72 }) });
    expect(Object.keys(writes[0]).sort()).toEqual(['month', 'risk_score', 'updated_at']);
    expect(needsSnapshot([], MONTH, 70)).toBe(true);
    expect(needsSnapshot([row({ risk_score: null })], MONTH, 70)).toBe(true);
    expect(needsSnapshot([row({ risk_score: 0 })], MONTH, 70)).toBe(false);
    for (const bad of [NaN, -1, 101]) expect(needsSnapshot([], MONTH, bad)).toBe(false);
  });
  it('names a month by its first day and keeps the months in order', () => {
    expect(monthOf(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-01');
    const rows = putMonth([row({ month: '2026-11-01' }), row()], row({ month: '2026-11-01', contributed: 9 }));
    expect(rows.map((r) => [r.month, r.contributed])).toEqual([['2026-11-01', 9], [MONTH, 200]]);
  });
});
