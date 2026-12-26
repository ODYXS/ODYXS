// "Funds looked through: about 68% US, 41% tech (covers 82% of your portfolio, fund data of Nov 2026)": the plain-English exposure in Holdings and in the
// Risk check details. Index-level figures (plan/fundLookThrough.ts); nothing is shown when no known fund is held.
import { useMemo } from 'react';
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow } from '../../lib/portfolio';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { holdingKinds } from '../dashboard/ideas';
import { Trace } from '../dashboard/Trace';
import { exposureText, INDEXES, lookThrough } from '../plan/fundLookThrough';
import '../../theme/overview.css';

export const ExposureLine = ({ rows, quotes }: { rows: PortfolioRow[]; quotes: Record<string, Quote> }) => {
  const holdings = useMemo(() => pricedHoldings(rows), [rows]);
  const { sectors } = useCompanyInfo(holdings.map((h) => h.ticker));
  const kinds = holdingKinds(null, quotes, rows);
  const text = exposureText(lookThrough(holdings.map((h) => ({ ticker: h.ticker, value: h.value, kind: kinds[h.ticker.toUpperCase()] ?? null, region: h.region, sector: sectors[h.ticker.toUpperCase()] }))));
  if (!text) return null;
  return (
    <div className="expo">
      <p>{text}</p>
      <Trace title="Effective exposure">
        <p>Each known fund counts as the index it follows ({INDEXES.map((i) => i.name).join(', ')}). A direct stock counts by the market it is listed on and by its sector.</p>
        <p className="po-note">Shares are of the covered part only. Other funds are not guessed. The Nasdaq-100 figure uses a wider definition of tech.</p>
      </Trace>
    </div>
  );
};
