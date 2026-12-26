// The signed-in user's plan row: load once (again on a new `round`), save the whole row. Used once, by PortfolioProvider: read it with usePortfolio().plan.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/useAuth';
import { DEFAULT_PLAN, loadPlan, savePlan } from './planData';
import type { Plan, PlanStatus, SaveResult } from './planData';

export type PlanState = { plan: Plan; status: PlanStatus; save: (next: Plan) => Promise<SaveResult> };

export const usePlan = (round = 0): PlanState => {
  const { status: auth, user } = useAuth();
  const userId = auth === 'signed-in' ? user?.id : undefined;
  const [state, setState] = useState<{ status: PlanStatus; plan: Plan }>({ status: 'loading', plan: DEFAULT_PLAN });
  const owner = useRef(userId); // an answer that arrives after a sign-out or an account switch is dropped
  owner.current = userId;

  useEffect(() => {
    setState({ status: 'loading', plan: DEFAULT_PLAN });
    if (auth === 'loading') return;
    if (!supabase || !userId) return setState({ status: 'ready', plan: DEFAULT_PLAN }); // nothing to load
    let cancelled = false;
    void loadPlan(supabase).then((r) => !cancelled && setState({ status: r.status, plan: r.status === 'ready' ? r.plan : DEFAULT_PLAN }));
    return () => {
      cancelled = true;
    };
  }, [auth, userId, round]);

  const save = useCallback(
    async (next: Plan): Promise<SaveResult> => {
      if (!supabase || !userId) return { ok: false, message: 'Sign in to save your data.' };
      const result = await savePlan(supabase, next);
      if (result.ok && owner.current === userId) setState({ status: 'ready', plan: next });
      return result;
    },
    [userId],
  );

  return { ...state, save };
};
