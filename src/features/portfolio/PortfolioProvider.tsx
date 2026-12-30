// The real portfolio: one state per Supabase table and one quotes poll, for the whole app. Must sit inside AuthProvider.
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { validateBuyNext } from '../../lib/portfolio';
import type { BuyNextInput, BuyNextItem } from '../../lib/portfolio';
import { useAuth } from '../auth/useAuth';
import { useColumns } from '../dashboard/data/useColumns';
import { useOwnedRows } from '../dashboard/data/useOwnedRows';
import { usePositions } from '../dashboard/data/usePositions';
import { useWatchlist } from '../dashboard/data/useWatchlist';
import { clearRisk } from '../dashboard/riskStore';
import { usePlan } from '../plan/usePlan';
import { PortfolioContext } from './PortfolioContext';
import { useMonthLog } from './useMonthLog';
import { usePortfolioQuotes } from './usePortfolioQuotes';

const COLUMNS_8 = { portfolio_positions: 'note', watchlist_items: 'target_price' };

export const PortfolioProvider = ({ children }: { children: ReactNode }) => {
  const signedIn = useAuth().status === 'signed-in';
  const [round, setRound] = useState(0); // a new round loads every list again
  useEffect(() => {
    if (!signedIn) clearRisk(); // nothing of the account stays in memory after signing out
  }, [signedIn]);
  const extras8 = useColumns(COLUMNS_8);
  const { extras, ...positions } = usePositions(extras8, round);
  const watchlist = useWatchlist(extras8, round);
  const buyNext = useOwnedRows<BuyNextItem, BuyNextInput>('buy_next', validateBuyNext, round);
  const monthLog = useMonthLog(round);
  const plan = usePlan(round);
  const { refresh: refreshQuotes, ...prices } = usePortfolioQuotes(positions, watchlist, buyNext);

  const failed = [positions, watchlist, monthLog, plan].some((x) => x.status === 'error') || (buyNext.status === 'error' && !buyNext.missing);
  const refresh = useCallback(() => {
    refreshQuotes();
    if (failed) setRound((n) => n + 1);
  }, [refreshQuotes, failed]);

  return (
    <PortfolioContext.Provider value={{ signedIn, positions, watchlist, buyNext: { ...buyNext, status: buyNext.missing ? 'unavailable' : buyNext.status }, monthLog, plan, extras, extras8, ...prices, refresh }}>
      {children}
    </PortfolioContext.Provider>
  );
};
