// Loads /api/brief once. No polling: it refetches only on refresh() / retry; aborted on unmount.
// A cold build on the server can take about 50 s, so the timeout is long.
import { useCallback, useEffect, useState } from 'react';
import type { Brief } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import { cleanBrief } from './briefMath';

export type FeedStatus = 'loading' | 'ready' | 'error';

const TIMEOUT_MS = 65_000;

type State = { status: FeedStatus; data: Brief | null };

export const useBrief = () => {
  const [state, setState] = useState<State>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', data: null });
    apiFetch<unknown>('/api/brief', { signal: ctrl.signal, timeoutMs: TIMEOUT_MS })
      .then((raw) => {
        const data = cleanBrief(raw);
        if (!data) throw new Error('Unexpected response.');
        setState({ status: 'ready', data });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error', data: null });
      });
    return () => ctrl.abort();
  }, [attempt]);

  // the brief a publish answered with: shown at once, without asking again (another server instance may still hold the old one)
  const show = useCallback((raw: unknown) => {
    const data = cleanBrief(raw);
    if (data) setState({ status: 'ready', data });
    else setAttempt((n) => n + 1);
  }, []);

  return { ...state, show, refresh: useCallback(() => setAttempt((n) => n + 1), []) };
};
