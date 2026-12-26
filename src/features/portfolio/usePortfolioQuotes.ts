// The one quotes poll of a portfolio provider: every ticker of the lists it is given, only while someone watches (useLivePrices).
import { useCallback, useState } from 'react';
import { useLiveQuotes } from '../dashboard/data/useLiveQuotes';

export const usePortfolioQuotes = (...lists: { ticker: string }[][]) => {
  const [watchers, setWatchers] = useState(0);
  const watchQuotes = useCallback(() => {
    setWatchers((n) => n + 1);
    return () => setWatchers((n) => n - 1);
  }, []);
  const { quotes, status, lastUpdated, refresh } = useLiveQuotes(lists.flat().map((i) => i.ticker), watchers > 0);
  return { quotes, quotesStatus: status, lastUpdated, refresh, watchQuotes };
};
