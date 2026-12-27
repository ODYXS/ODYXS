// The one quotes poll of a portfolio provider: every ticker of the lists it is given, only while someone watches (useLivePrices).
// The lists answer one by one: asking before the last one would abort and repeat the request for each.
import { useCallback, useState } from 'react';
import { useLiveQuotes } from '../dashboard/data/useLiveQuotes';

type List = { items: { ticker: string }[]; status?: string };

// nothing while a list is still loading; a list that failed has answered, so it holds nobody back
export const quoteSymbols = (lists: List[]): string[] => (lists.some((l) => l.status === 'loading') ? [] : lists.flatMap((l) => l.items.map((i) => i.ticker)));

export const usePortfolioQuotes = (...lists: List[]) => {
  const [watchers, setWatchers] = useState(0);
  const watchQuotes = useCallback(() => {
    setWatchers((n) => n + 1);
    return () => setWatchers((n) => n - 1);
  }, []);
  const { quotes, status, lastUpdated, refresh } = useLiveQuotes(quoteSymbols(lists), watchers > 0);
  return { quotes, quotesStatus: status, lastUpdated, refresh, watchQuotes };
};
