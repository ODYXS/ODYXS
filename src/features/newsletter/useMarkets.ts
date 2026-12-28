// Loads /api/markets/overview once, when the Markets tab is mounted (a tab that is not selected is not mounted). No polling: again only on
// retry; aborted on unmount. A cold answer on the server asks about thirty upstream requests, so the timeout is generous.
import { useCallback, useEffect, useState } from 'react';
import type { MarketsResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import type { FeedStatus } from './useBrief';

type State = { status: FeedStatus; data: MarketsResponse | null };

export const useMarkets = () => {
  const [state, setState] = useState<State>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: 'loading', data: null });
    apiFetch<MarketsResponse>('/api/markets/overview', { signal: ctrl.signal, timeoutMs: 30_000 })
      .then((data) => {
        if (![data?.indices, data?.gauges, data?.sectors].every(Array.isArray)) throw new Error('Unexpected response.');
        setState({ status: 'ready', data });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setState({ status: 'error', data: null });
      });
    return () => ctrl.abort();
  }, [attempt]);

  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
};
