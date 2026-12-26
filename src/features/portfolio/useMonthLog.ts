// The signed-in user's month log: loaded once (again on a new `round`), one contribution added at a time, and one silent risk snapshot a month.
// Used once, by PortfolioProvider: read it with usePortfolio().monthLog.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/useAuth';
import type { MutationResult, RowsStatus } from '../dashboard/data/useOwnedRows';
import { loadMonthLog, monthOf, needsSnapshot, putMonth, saveContribution, saveRisk } from './monthLog';
import type { MonthLog } from './monthLog';

type State = { status: RowsStatus | 'unavailable'; rows: MonthLog[] };

export const useMonthLog = (round = 0) => {
  const { status: auth, user } = useAuth();
  const userId = auth === 'signed-in' ? user?.id : undefined;
  const [{ status, rows }, setState] = useState<State>({ status: 'loading', rows: [] });
  const owner = useRef(userId); // an answer that arrives after a sign-out or an account switch is dropped
  owner.current = userId;
  const tried = useRef(''); // user and month of the last snapshot sent, kept or not

  useEffect(() => {
    if (auth === 'loading') return setState({ status: 'loading', rows: [] });
    if (!supabase || !userId) return setState({ status: 'ready', rows: [] }); // nothing to load
    let cancelled = false;
    setState({ status: 'loading', rows: [] });
    void loadMonthLog(supabase).then((r) => !cancelled && setState({ status: r.status, rows: r.status === 'ready' ? r.rows : [] }));
    return () => {
      cancelled = true;
    };
  }, [auth, userId, round]);

  const addContribution = useCallback(
    async (amount: number, currency: string): Promise<MutationResult> => {
      if (!supabase || !userId) return { ok: false, message: 'Sign in to save your data.' };
      const result = await saveContribution(supabase, monthOf(), amount, currency);
      if (!result.ok) return result;
      if (owner.current === userId) setState((s) => ({ ...s, rows: putMonth(s.rows, result.row) }));
      return { ok: true };
    },
    [userId],
  );

  // does nothing until the log has loaded; its identity changes then, so an effect that lists it runs again
  const snapshotRisk = useCallback(
    (score: number) => {
      const month = monthOf();
      const key = `${userId}|${month}`;
      if (!supabase || !userId || status !== 'ready' || tried.current === key || !needsSnapshot(rows, month, score)) return;
      tried.current = key;
      void saveRisk(supabase, month, score).then((r) => {
        if (r.ok && owner.current === userId) setState((s) => ({ ...s, rows: putMonth(s.rows, r.row) }));
      });
    },
    [userId, status, rows],
  );

  return { rows, status, addContribution, snapshotRisk };
};
