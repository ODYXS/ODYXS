// Optional display choices kept in this browser as one item (localStorage 'fh-prefs'): last dashboard tab, chart ranges, hidden amounts (now, and at every start), closed recap, folded dates, contribution day, the Updates dot, the chart's future growth.
// Read and written only while the visitor allows preference storage; declining removes the item (consentStore). The display currency has its
// own item (useSettings). Whatever is read back is checked field by field.
import { useEffect } from 'react';
import { canStorePreferences, getConsent, PREFS_KEY, useConsent } from '../features/cookies/consentStore';
import type { HistoryRange } from './apiTypes';

export const DASH_TABS = ['overview', 'holdings', 'plan', 'watchlist'] as const;
export type DashTab = (typeof DASH_TABS)[number];

const RANGES: readonly HistoryRange[] = ['1m', '3m', '6m', '1y', '5y'];
export const STOCK_RANGES = ['1d', '1w', '1m', '3m', '1y', '5y'] as const;
export type StockRange = (typeof STOCK_RANGES)[number];

export type Prefs = { tab: DashTab; range: HistoryRange; stockRange: StockRange; hidden: boolean; startHidden: boolean; wrapSeen: string; calFolded: boolean; payDay: number; updateAlerts: boolean; updatesSeen: string; showFutureGrowth: boolean }; // updatesSeen: the last big release seen on /updates; wrapSeen: the month (YYYY-MM-01) whose recap was closed; payDay: day of month money goes in (31 = the last)

const CHECK: { [K in keyof Prefs]: (v: unknown) => boolean } = {
  tab: (v) => DASH_TABS.includes(v as DashTab),
  range: (v) => RANGES.includes(v as HistoryRange),
  stockRange: (v) => STOCK_RANGES.includes(v as StockRange),
  hidden: (v) => typeof v === 'boolean',
  startHidden: (v) => typeof v === 'boolean',
  wrapSeen: (v) => typeof v === 'string' && /^\d{4}-\d{2}-01$/.test(v),
  calFolded: (v) => typeof v === 'boolean',
  payDay: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 31,
  updateAlerts: (v) => typeof v === 'boolean',
  updatesSeen: (v) => typeof v === 'string' && /^\d+\.0$/.test(v),
  showFutureGrowth: (v) => typeof v === 'boolean',
};

// known fields with a usable value; everything else is dropped
export const parsePrefs = (raw: string | null): Partial<Prefs> => {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return {};
    return Object.fromEntries(Object.entries(v).filter(([k, x]) => Object.hasOwn(CHECK, k) && CHECK[k as keyof Prefs](x)));
  } catch {
    return {};
  }
};

export const readPrefs = (): Partial<Prefs> => {
  if (!canStorePreferences(getConsent())) return {};
  try {
    return parsePrefs(localStorage.getItem(PREFS_KEY));
  } catch {
    return {}; // storage blocked
  }
};

export const savePref = <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
  if (!canStorePreferences(getConsent())) return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), [key]: value }));
  } catch {
    // storage blocked or full: the choice just will not be remembered
  }
};

// keeps a choice up to date in storage, from the moment that is allowed
export const useRemember = <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
  const allowed = canStorePreferences(useConsent().consent);
  useEffect(() => {
    if (allowed) savePref(key, value);
  }, [allowed, key, value]);
};

// amounts at the start of a visit: hidden when they were left hidden, or always when that is the visitor's default
export const startsHidden = (p: Partial<Prefs>): boolean => p.startHidden === true || p.hidden === true;

// the tab to show: the one in the address, else the remembered one, else Overview
export const dashTab = (param: string | null, saved?: DashTab): DashTab => DASH_TABS.find((t) => t === param) ?? saved ?? 'overview';
