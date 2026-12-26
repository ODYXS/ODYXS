// The signed-in user's watchlist_items. add takes a raw ticker string and validates it before any request; setTarget sets or clears (null) the
// target price, in the ticker's own currency, once migration 0008 has run (extras8).
// Used once, by PortfolioProvider: read the watchlist with usePortfolio().
import { useCallback } from 'react';
import { targetPriceError, validateWatchlistTicker } from '../../../lib/portfolio';
import type { WatchlistItem } from '../../../lib/portfolio';
import { NOT_AVAILABLE } from '../../plan/planData';
import { useOwnedRows } from './useOwnedRows';
import type { MutationResult } from './useOwnedRows';

export const useWatchlist = (extras8: boolean | null, round = 0) => {
  const rows = useOwnedRows<WatchlistItem, string>('watchlist_items', validateWatchlistTicker, round);
  const { updateWhere } = rows;
  const setTarget = useCallback(
    async (id: string, price: number | null): Promise<MutationResult> => {
      if (extras8 !== true) return { ok: false, message: NOT_AVAILABLE };
      const error = targetPriceError(price);
      return error ? { ok: false, message: error } : updateWhere('id', id, { target_price: price });
    },
    [updateWhere, extras8],
  );
  return { ...rows, setTarget };
};
