// "Funds looked through: about 68% US, 41% tech (covers 82% of your portfolio, fund data of Nov 2026)": the plain-English exposure in Holdings and in the
// Risk check details. Index-level figures (plan/fundLookThrough.ts); nothing is shown when no known fund is held.
import { useMemo } from 'react';
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow } from '../../lib/portfolio';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { holdingKinds } from '../dashboard/ideas';
import { exposureText, lookThrough } from '../plan/fundLookThrough';
import '../../theme/overview.css';

export const ExposureLine = ({ rows, quotes }: { rows: PortfolioRow[]; quotes: Record<string, Quote> }) => {
  const holdings = useMemo(() => pricedHoldings(rows), [rows]);
  const { sectors } = useCompanyInfo(holdings.map((h) => h.ticker));
  const kinds = holdingKinds(null, quotes, rows);
  const text = exposureText(lookThrough(holdings.map((h) => ({ ticker: h.ticker, value: h.value, kind: kinds[h.ticker.toUpperCase()] ?? null, region: h.region, sector: sectors[h.ticker.toUpperCase()] }))));
  if (!text) return null;
  return <p className="expo">{text} <span className="dash-muted">Shares are of the covered part only.</span></p>;
};
