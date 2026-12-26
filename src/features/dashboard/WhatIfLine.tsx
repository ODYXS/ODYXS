// One live line above Save in Add position: what this purchase would change (weight and risk score), from the plan's simulateBuy.
// The amount is the shares at today's price, so an old purchase counts for what it is worth now. Shows nothing until every figure is known.
import { useMemo } from 'react';
import { summarise } from '../../lib/portfolio';
import type { Region } from '../../lib/portfolio';
import { readPrefs } from '../../lib/prefs';
import { simulateBuy } from '../plan/buyNextMath';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { whatIfText } from './addPositionMath';
import { useCurrency } from './data/CurrencyContext';
import { usePortfolioSeries } from './data/usePortfolioHistory';
import { DEFAULT_RANGE } from './evolutionMath';
import { holdingKinds } from './ideas';
import type { Kind } from './riskMath';

type WhatIfLineProps = { ticker: string; region: Region; kind: Kind | null; shares: number; price: number; currency: string }; // price: live, in `currency`

export const WhatIfLine = ({ ticker, region, kind, shares, price, currency }: WhatIfLineProps) => {
  const { positions, quotes, quotesStatus } = usePortfolio();
  useLivePrices();
  const { currency: display, rates, ratesStatus, convert, format } = useCurrency();
  // the same history as the Risk check (the remembered range), so the score before matches the one on the dashboard
  const { series, status } = usePortfolioSeries(positions.items, readPrefs().range ?? DEFAULT_RANGE);
  const { rows } = useMemo(() => summarise(positions.items, quotes, rates ?? {}, display), [positions.items, quotes, rates, display]);
  const amount = convert(shares * price, currency);
  const waiting = status === 'loading' || ratesStatus === 'loading' || (positions.items.length > 0 && quotesStatus !== 'ready');
  if (amount === null || rates === null || waiting) return null;

  const kinds = holdingKinds(null, quotes, rows);
  const result = simulateBuy(
    {
      holdings: rows.map(({ position: p, valuation: v }) => ({ ticker: p.ticker, value: v.stale ? null : v.marketValue, region: p.region, currency: p.currency, kind: kinds[p.ticker.toUpperCase()] ?? null })),
      displayCurrency: display,
      cash: null,
      history: status === 'idle' ? undefined : { points: series.points, status },
    },
    { ticker, region, kind: kind ?? quotes[ticker]?.type ?? null, amount, currency },
  );
  return <p className="dash-whatif">{whatIfText(ticker, format(amount), result)}</p>;
};
