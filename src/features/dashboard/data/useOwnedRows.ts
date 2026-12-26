// Shared list / add / update / remove for a per-user table. RLS isolates users: user_id is never sent, the column default fills it.
// `missing` is true when the table is not there yet (its migration has not run). A new `round` loads the rows again.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Validation } from '../../../lib/portfolio';
import { isMissingSchema } from '../../../lib/schema';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/useAuth';
import { NOT_AVAILABLE } from '../../plan/planData';

export type RowsStatus = 'loading' | 'ready' | 'error';

// fieldErrors is set when validation rejected the input before any request
export type MutationResult = { ok: true } | { ok: false; message: string; fieldErrors?: Record<string, string> };

type Row = { id: string };

const NEEDS_SIGN_IN = 'Sign in to save your data.';

// plain message only: never the raw error object, which could carry request details
const plain = (e: { message: string; code?: string }): string => (e.code === '23505' ? 'That entry already exists.' : isMissingSchema(e) ? NOT_AVAILABLE : e.message || 'Something went wrong. Please try again.');

export const useOwnedRows = <T extends Row, I>(table: string, validate: (input: I) => Validation<object>, round = 0) => {
  const { status: auth, user } = useAuth();
  const userId = auth === 'signed-in' ? user?.id : undefined;
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<RowsStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const owner = useRef(userId); // an answer that arrives after a sign-out or an account switch is dropped
  owner.current = userId;

  useEffect(() => {
    setItems([]);
    setError(null);
    setMissing(false);
    if (auth === 'loading') {
      setStatus('loading');
      return;
    }
    if (!supabase || !userId) {
      setStatus('ready'); // nothing to load: signed out or auth not configured
      return;
    }
    let cancelled = false;
    setStatus('loading');
    void supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: true })
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) {
          setError(plain(err));
          setMissing(isMissingSchema(err));
          setStatus('error');
        } else {
          setItems(data as T[]);
          setStatus('ready');
        }
      }, () => {
        if (cancelled) return;
        setError('Could not reach the server. Check your connection.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [auth, userId, table, round]);

  const mutate = useCallback(
    async (input: I | null, run: (value: object) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, apply: (row: T) => void): Promise<MutationResult> => {
      if (!supabase || !userId) return { ok: false, message: NEEDS_SIGN_IN };
      let value: object = {};
      if (input !== null) {
        const checked = validate(input);
        if (!checked.ok) return { ok: false, message: 'Please fix the highlighted fields.', fieldErrors: checked.errors };
        value = checked.value;
      }
      try {
        const { data, error: err } = await run(value);
        if (err) return { ok: false, message: plain(err) };
        if (owner.current === userId) apply(data as T);
        return { ok: true };
      } catch {
        return { ok: false, message: 'Could not reach the server. Check your connection.' };
      }
    },
    [userId, validate],
  );

  const add = useCallback(
    (input: I) => mutate(input, (v) => supabase!.from(table).insert(v).select().single(), (row) => setItems((cur) => [...cur, row])),
    [mutate, table],
  );
  const update = useCallback(
    (id: string, input: I) => mutate(input, (v) => supabase!.from(table).update(v).eq('id', id).select().single(), (row) => setItems((cur) => cur.map((x) => (x.id === id ? row : x)))),
    [mutate, table],
  );
  const remove = useCallback(
    (id: string) => mutate(null, () => supabase!.from(table).delete().eq('id', id).then(({ error: err }) => ({ data: null, error: err })), () => setItems((cur) => cur.filter((x) => x.id !== id))),
    [mutate, table],
  );

  // one change on every row that has `value` in `column`, without the form validation (the value comes from a fixed choice)
  const updateWhere = useCallback(
    (column: string, value: string, changes: object) =>
      mutate(null, () => supabase!.from(table).update(changes).eq(column, value).select(), (rows) => {
        const fresh = rows as unknown as T[];
        setItems((cur) => cur.map((x) => fresh.find((r) => r.id === x.id) ?? x));
      }),
    [mutate, table],
  );

  return { items, status, error, missing, add, update, remove, updateWhere };
};
