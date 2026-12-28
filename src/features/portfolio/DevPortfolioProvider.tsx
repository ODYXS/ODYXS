// Dev only: the same context as PortfolioProvider over fake data in memory (add / edit / delete work, nothing is saved), with real quotes.
// ?nomigration shows the pages as before migrations 0007 and 0008 have run, ?nomigration=8 as before 0008 alone. A new scenario starts over.
// Mounted by the /dev pages, so it is tree-shaken from production with them.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { placed, targetPriceError, validateBuyNext, validatePosition, validateWatchlistTicker } from '../../lib/portfolio';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import { sendable } from '../dashboard/data/usePositions';
import { PositionDialogHost } from '../dashboard/PositionDialogHost';
import { DEFAULT_PLAN, NOT_AVAILABLE, validPlan } from '../plan/planData';
import { MarketSheet } from '../newsletter/MarketSheet';
import { StockSheet } from '../stock/StockSheet';
import { devSeed, FAKE } from './devSeeds';
import { addToMonth, monthOf, needsSnapshot, putMonth } from './monthLog';
import { PortfolioContext } from './PortfolioContext';
import type { Portfolio } from './PortfolioContext';
import { usePortfolioQuotes } from './usePortfolioQuotes';

const OK: MutationResult = { ok: true };
const LATER: MutationResult = { ok: false, message: NOT_AVAILABLE };
const DUPLICATE: MutationResult = { ok: false, message: 'That entry already exists.' };
const refused = (fieldErrors: Record<string, string>): MutationResult => ({ ok: false, message: 'Please fix the highlighted fields.', fieldErrors });
const stamp = () => ({ id: `${FAKE}-${crypto.randomUUID()}`, created_at: new Date().toISOString() });

export const DevPortfolioProvider = ({ scenario = 'seed', signedIn = true, children }: { scenario?: string; signedIn?: boolean; children: ReactNode }) => {
  const [data, setData] = useState(() => devSeed(scenario));
  const [seen, setSeen] = useState(scenario);
  if (seen !== scenario) {
    setSeen(scenario);
    setData(devSeed(scenario));
  }
  const without = useSearchParams()[0].get('nomigration'); // null: everything is there
  const extras = without === null || without === '8';
  const extras8 = without === null;

  const shown = signedIn ? data : { positions: [], watchlist: [], buyNext: [], monthLog: [], plan: DEFAULT_PLAN };
  const buyNext = extras8 ? shown.buyNext : [];
  const rows = extras8 ? shown.monthLog : [];
  const prices = usePortfolioQuotes({ items: shown.positions }, { items: shown.watchlist }, { items: buyNext });
  const set = (change: (cur: typeof data) => Partial<typeof data>) => setData((cur) => ({ ...cur, ...change(cur) }));

  const value: Portfolio = {
    signedIn,
    positions: {
      items: shown.positions,
      status: 'ready',
      error: null,
      add: async (input) => {
        const v = validatePosition(sendable(input, extras8));
        if (!v.ok) return refused(v.errors);
        set((cur) => ({ positions: [...cur.positions, { ...v.value, ...stamp() }] }));
        return OK;
      },
      update: async (id, input) => {
        const v = validatePosition(sendable(input, extras8));
        if (!v.ok) return refused(v.errors);
        set((cur) => ({ positions: cur.positions.map((p) => (p.id === id ? { ...p, ...v.value } : p)) }));
        return OK;
      },
      remove: async (id) => {
        set((cur) => ({ positions: cur.positions.filter((p) => p.id !== id) }));
        return OK;
      },
      setAssetType: async (ticker, type) => {
        set((cur) => ({ positions: cur.positions.map((p) => (p.ticker === ticker ? { ...p, asset_type: type } : p)) }));
        return OK;
      },
    },
    watchlist: {
      items: shown.watchlist,
      status: 'ready',
      error: null,
      add: async (raw) => {
        const v = validateWatchlistTicker(raw);
        if (!v.ok) return refused(v.errors);
        if (data.watchlist.some((w) => w.ticker === v.value.ticker)) return DUPLICATE;
        set((cur) => ({ watchlist: [...cur.watchlist, { ...v.value, ...stamp() }] }));
        return OK;
      },
      remove: async (id) => {
        set((cur) => ({ watchlist: cur.watchlist.filter((w) => w.id !== id) }));
        return OK;
      },
      setTarget: async (id, price) => {
        if (!extras8) return LATER;
        const error = targetPriceError(price);
        if (error) return { ok: false, message: error };
        set((cur) => ({ watchlist: cur.watchlist.map((w) => (w.id === id ? { ...w, target_price: price } : w)) }));
        return OK;
      },
    },
    buyNext: {
      items: buyNext,
      status: extras8 ? 'ready' : 'unavailable',
      add: async (input) => {
        const v = validateBuyNext(input);
        if (!v.ok) return refused(v.errors);
        if (!extras8) return LATER;
        if (data.buyNext.some((b) => b.ticker === v.value.ticker)) return DUPLICATE;
        set((cur) => ({ buyNext: [...cur.buyNext, { ...v.value, position: null, ...stamp() }] }));
        return OK;
      },
      remove: async (id) => {
        set((cur) => ({ buyNext: cur.buyNext.filter((b) => b.id !== id) }));
        return OK;
      },
      reorder: async (ids) => {
        set((cur) => ({ buyNext: placed(cur.buyNext, ids) }));
        return OK;
      },
    },
    monthLog: {
      rows,
      status: extras8 ? 'ready' : 'unavailable',
      addContribution: async (amount, currency) => {
        if (!extras8) return LATER;
        const month = monthOf();
        const row = data.monthLog.find((r) => r.month === month) ?? null;
        const sum = addToMonth(row, amount, currency);
        if (!sum.ok) return sum;
        set((cur) => ({ monthLog: putMonth(cur.monthLog, { month, contributed: sum.contributed, currency: sum.currency, risk_score: row?.risk_score ?? null }) }));
        return OK;
      },
      snapshotRisk: (score) => {
        const month = monthOf();
        if (!extras8 || !needsSnapshot(rows, month, score)) return;
        set((cur) => ({ monthLog: putMonth(cur.monthLog, { contributed: 0, currency: 'EUR', ...cur.monthLog.find((r) => r.month === month), month, risk_score: Math.round(score) }) }));
      },
    },
    plan: {
      plan: shown.plan,
      status: extras ? 'ready' : 'unavailable',
      save: async (plan) => {
        if (!extras) return { ok: false, message: NOT_AVAILABLE };
        if (!validPlan(plan)) return { ok: false, message: 'Enter amounts of 0 or more.' };
        set(() => ({ plan }));
        return { ok: true };
      },
    },
    extras,
    extras8,
    ...prices,
  };

  // the sheet and the dialog that App mounts over the real pages, here over the in-memory data
  return <PortfolioContext.Provider value={value}>{children}<MarketSheet /><StockSheet /><PositionDialogHost /></PortfolioContext.Provider>;
};
