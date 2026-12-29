// One card under the positions: Composition (a donut of market value by ticker) and, after a hairline, Where your holdings sit (a treemap, Region >
// holding, sized by market value and shaded by unrealised gain %; up to 640px it waits behind one press). Both read the same priced holdings in the display currency, so they match the
// summary: positions without a live price stay out. While data loads they show bones like the stats band; with nothing to show, a line.
// "ETF look-through" opens the funds (LookThrough.tsx, loaded when first chosen).
// With every holding in one region the treemap would be one giant box: it gives way to a one-line note under the donut.
import { lazy, Suspense, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DonutChart } from '../../components/charts/DonutChart';
import { Treemap } from '../../components/charts/Treemap';
import { Icon } from '../../components/icons';
import { usePhone } from '../../components/usePhone';
import type { Quote } from '../../lib/apiTypes';
import { CURRENCIES, formatPct } from '../../lib/currency';
import type { PortfolioRow } from '../../lib/portfolio';
import { ExposureLine } from '../overview/ExposureLine';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import { donutData, holdingsTree, pricedHoldings, REGION_LABEL } from './holdingsMath';
import { holdingKinds } from './ideas';
import { RadioGroup } from './RadioGroup';

const LookThrough = lazy(() => import('./LookThrough'));
const VIEWS = [{ value: 'holding', label: 'By holding' }, { value: 'inside', label: 'ETF look-through' }] as const;

type HoldingsCompositionProps = { rows: PortfolioRow[]; quotes: Record<string, Quote>; positionsStatus: RowsStatus; quotesStatus: QuotesStatus };

const Bones = ({ what, children }: { what: string; children: ReactNode }) => (
  <>
    <p className="sr" role="status">{`Loading ${what}`}</p>
    <div className="dash-viz-skel" aria-hidden="true">{children}</div>
  </>
);

export const HoldingsComposition = ({ rows, quotes, positionsStatus, quotesStatus }: HoldingsCompositionProps) => {
  const { currency, format, hidden, ratesStatus } = useCurrency();
  const holdings = useMemo(() => pricedHoldings(rows), [rows]);
  const data = useMemo(() => donutData(holdings), [holdings]);
  const nodes = useMemo(() => holdingsTree(holdings), [holdings]);
  const numberStyle = useMemo(() => ({ currency, decimals: CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2 }), [currency]);
  const loading = positionsStatus === 'loading' || ratesStatus === 'loading' || (rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));
  const left = new Set(rows.map((r) => r.position.ticker)).size - holdings.length; // tickers that could not be valued
  const emptyLabel = rows.length === 0 ? 'Add a position to see your holdings' : 'No live prices yet';
  const oneRegion = !loading && nodes.length === 1 ? REGION_LABEL[holdings[0].region] : null;
  const foreign = rows.some((r) => !r.valuation.stale && r.position.currency !== currency);
  const phone = usePhone();
  const [map, setMap] = useState(false); // phones: the region map is open
  const [view, setView] = useState<'holding' | 'inside'>('holding');
  const inside = view === 'inside';
  const currencyNote = foreign ? "Other currencies are converted at today's exchange rates." : undefined;
  const folded = inside && phone; // the look-through keeps the currency note with its own method notes
  const kinds = useMemo(() => holdingKinds(null, quotes, rows), [quotes, rows]);

  return (
    <div className="glass-card lg dash-card dash-pair">
      <section className={`dash-viz${inside ? ' lt-wide' : ''}`} aria-labelledby="comp-title" aria-busy={loading}>
        <h2 id="comp-title" className="dash-h">Composition</h2>
        <RadioGroup label="Composition view" value={view} options={VIEWS} onChange={setView} />
        <div className="dash-viz-body">
          {loading ? (
            <Bones what="composition"><i className="dash-bone dash-bone-ring" /><i className="dash-bone" /><i className="dash-bone dash-bone-sm" /></Bones>
          ) : inside ? (
            <Suspense fallback={<Bones what="look-through"><i className="dash-bone" /><i className="dash-bone dash-bone-sm" /></Bones>}>
              <LookThrough holdings={holdings} kinds={kinds} currencyNote={folded ? currencyNote : undefined} />
            </Suspense>
          ) : (
            <DonutChart data={data} label="Composition by market value" unit={currency} numberStyle={numberStyle} formatValue={format} plainTotal={hidden} emptyLabel={emptyLabel} />
          )}
        </div>
        {!loading && left > 0 && <p className="dash-note-sm">{left} {left === 1 ? 'position is' : 'positions are'} left out until a live price is available.</p>}
        {!loading && !folded && currencyNote && <p className="dash-note-sm">{currencyNote}</p>}
        {oneRegion && <p className="dash-note-sm">All your priced holdings are in one region ({oneRegion}), so there is no region map to show.</p>}
        {!loading && !inside && <ExposureLine rows={rows} quotes={quotes} />}
      </section>

      {!oneRegion && phone && (
        <button type="button" className={`hold-more${map ? ' open' : ''}`} aria-expanded={map} aria-controls="map-panel" onClick={() => setMap(!map)}>
          <span className="hold-more-t">Region map</span>
          <Icon name="chevronRight" />
        </button>
      )}
      {!oneRegion && (!phone || map) && <section id="map-panel" className="dash-viz" aria-labelledby="map-title" aria-busy={loading}>
        <h2 id="map-title" className="dash-h">Where your holdings sit</h2>
        <div className="dash-viz-body">
          {loading ? (
            <Bones what="holdings map"><i className="dash-bone dash-bone-block" /></Bones>
          ) : (
            <Treemap
              nodes={nodes}
              label="Holdings by region and market value"
              rootLabel="All holdings"
              formatValue={format}
              colorLabel="Unrealised gain"
              formatColor={formatPct}
              emptyLabel={emptyLabel}
            />
          )}
        </div>
      </section>}
    </div>
  );
};
