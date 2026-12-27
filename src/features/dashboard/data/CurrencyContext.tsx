// CurrencyProvider / useCurrency: display currency, FX rates, whether amounts are hidden, and bound convert / format helpers.
// Every amount of the user goes through `format`, which masks it while hidden; public prices use publicPrice (dashboardMath.ts) instead.
import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { convert, formatMoney, maskMoney } from '../../../lib/currency';
import type { CurrencyCode, Rates } from '../../../lib/currency';
import { readPrefs, startsHidden, useRemember } from '../../../lib/prefs';
import { useFxRates } from './useFxRates';
import type { RatesStatus } from './useFxRates';
import { useSettings } from './useSettings';

export type CurrencyValue = {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  rates: Rates | null; // null until the first successful fetch; after a failed refresh these are the last real rates
  ratesStatus: RatesStatus;
  convert: (amount: number, from: string, to?: string) => number | null; // to defaults to the display currency; null when a rate is missing
  format: (amount: number, currency?: string) => string; // currency defaults to the display currency; masked while hidden
  hidden: boolean; // privacy mode: the user's amounts and quantities are masked
  setHidden: (v: boolean) => void;
};

export const CurrencyContext = createContext<CurrencyValue | null>(null);

// must sit inside AuthProvider
export const CurrencyProvider = ({ children }: { children: ReactNode }) => {
  const { currency, setCurrency } = useSettings();
  const { rates, status: ratesStatus } = useFxRates();
  const [hidden, setHidden] = useState(() => startsHidden(readPrefs()));
  useRemember('hidden', hidden);

  const value = useMemo<CurrencyValue>(
    () => ({
      currency,
      setCurrency,
      rates,
      ratesStatus,
      convert: (amount, from, to = currency) => (rates ? convert(amount, from, to, rates) : from === to ? amount : null),
      format: (amount, code = currency) => (hidden ? maskMoney : formatMoney)(amount, code),
      hidden,
      setHidden,
    }),
    [currency, setCurrency, rates, ratesStatus, hidden],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};

export const useCurrency = () => {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used inside CurrencyProvider');
  return ctx;
};

// For figures that are not the user's own (the savings calculator, which has no switch to show them again): never masked.
export const AlwaysShown = ({ children }: { children: ReactNode }) => {
  const ctx = useCurrency();
  const value = useMemo<CurrencyValue>(() => ({ ...ctx, hidden: false, format: (amount, code = ctx.currency) => formatMoney(amount, code) }), [ctx]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};
