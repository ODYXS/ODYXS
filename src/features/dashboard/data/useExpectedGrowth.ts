// The growth estimates of a set of tickers from /api/portfolio/expected-growth, by upper-case symbol. Only the symbols are sent, never an amount.
// Asked for once per set; the ones already there stay while another set loads. A ticker that does not answer is simply absent.
import { useEffect, useState } from 'react';
import type { ExpectedGrowthResponse, GrowthEstimate } from '../../../lib/apiTypes';
import { apiFetch } from './apiFetch';
import { chunk, normaliseSymbols } from './useLiveQuotes';

const CHUNK = 6; // the server takes 8; with 6 it always has a call left for the daily closes of a new listing

export const useExpectedGrowth = (symbols: string[]): { estimates: Record<string, GrowthEstimate>; loading: boolean } => {
  const key = normaliseSymbols(symbols).sort().join(',');
  const [estimates, setEstimates] = useState<Record<string, GrowthEstimate>>({});
  const [settled, setSettled] = useState('');

  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const ask = (c: string[]) => apiFetch<ExpectedGrowthResponse>(`/api/portfolio/expected-growth?tickers=${encodeURIComponent(c.join(','))}`, { signal: ctrl.signal, timeoutMs: 25000 });
    void Promise.allSettled(chunk(key.split(','), CHUNK).map(ask)).then((results) => {
      if (ctrl.signal.aborted) return;
      const fresh = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.estimates : []));
      setEstimates((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((e) => [e.symbol, e])) }));
      setSettled(key);
    });
    return () => ctrl.abort();
  }, [key]);

  return { estimates, loading: key !== '' && settled !== key };
};
