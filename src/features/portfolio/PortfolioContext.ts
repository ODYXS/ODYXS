// The user's data, one state for the whole app: usePortfolio() reads it on any page. PortfolioProvider feeds it from Supabase, DevPortfolioProvider
// from memory. Signed out every list is empty and nothing is requested.
// quotes are live only while something mounted has called useLivePrices(); elsewhere they are the last ones seen, or empty.
import { createContext, useContext, useEffect } from 'react';
import type { Quote } from '../../lib/apiTypes';
import type { AssetType, BuyNextInput, BuyNextItem, Position, PositionInput, WatchlistItem } from '../../lib/portfolio';
import type { QuotesStatus } from '../dashboard/data/useLiveQuotes';
import type { MutationResult, RowsStatus } from '../dashboard/data/useOwnedRows';
import type { PlanState } from '../plan/usePlan';
import type { MonthLog } from './monthLog';

export type Portfolio = {
  signedIn: boolean;
  positions: {
    items: Position[];
    status: RowsStatus;
    error: string | null;
    add: (input: PositionInput) => Promise<MutationResult>;
    update: (id: string, input: PositionInput) => Promise<MutationResult>;
    remove: (id: string) => Promise<MutationResult>;
    setAssetType: (ticker: string, type: AssetType) => Promise<MutationResult>;
  };
  watchlist: {
    items: WatchlistItem[];
    status: RowsStatus;
    error: string | null;
    add: (ticker: string) => Promise<MutationResult>;
    remove: (id: string) => Promise<MutationResult>;
    setTarget: (id: string, price: number | null) => Promise<MutationResult>; // null clears it
  };
  buyNext: {
    items: BuyNextItem[];
    status: RowsStatus | 'unavailable'; // unavailable: migration 0008 has not run
    add: (input: BuyNextInput) => Promise<MutationResult>;
    remove: (id: string) => Promise<MutationResult>;
    reorder: (ids: string[]) => Promise<MutationResult>; // every id, in the new order; a failure keeps the old one
  };
  monthLog: {
    rows: MonthLog[]; // oldest month first
    status: RowsStatus | 'unavailable';
    addContribution: (amount: number, currency: string) => Promise<MutationResult>; // to the current month, in that month's currency
    snapshotRisk: (score: number) => void; // at most one write a month, silent; ignored until the log has loaded
  };
  plan: PlanState;
  extras: boolean | null; // migration 0007 columns are there (fees, asset_type)
  extras8: boolean | null; // migration 0008 columns are there (note, target_price)
  quotes: Record<string, Quote>; // of every ticker in positions, watchlist and buyNext
  quotesStatus: QuotesStatus;
  lastUpdated: Date | null;
  refresh: () => void; // the quotes now, and any list that failed to load
  watchQuotes: () => () => void; // for useLivePrices
};

export const PortfolioContext = createContext<Portfolio | null>(null);

export const usePortfolio = (): Portfolio => {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error('usePortfolio must be used inside a portfolio provider');
  return ctx;
};

// Keeps the one quotes poll running while the calling component is mounted. Any number of callers share it.
export const useLivePrices = () => {
  const { watchQuotes } = usePortfolio();
  useEffect(() => watchQuotes(), [watchQuotes]);
};
