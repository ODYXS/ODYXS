// A price chart with its figure above and its notes under it, over StockChart: the stock sheet's, and the market sheet's. Prices are shown in the
// display currency, unless `show` is given: then the figure keeps its own unit (index points, a yield, a rate) and is never converted.
import { useMemo, useState } from 'react';
import { Pill } from '../../components/Pill';
import { formatPct } from '../../lib/currency';
import type { Quote } from '../../lib/apiTypes';
import type { StockRange } from '../../lib/prefs';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { publicPrice, toneOf } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { Signed } from '../dashboard/Signed';
import { StockChart } from './StockChart';
import { chartSpan, isIntraday, pointLabel, RANGE_WORDS, scrubAt, withLatest, zoneLabel } from './stockMath';
import type { StockSeries } from './useStockData';

type PriceChartProps = {
  name: string; series: StockSeries | null; range: StockRange; loading: boolean; failed: boolean; retry: () => void;
  quote: Pick<Quote, 'price' | 'asOf'> | null;
  target?: number | null;
  show?: (value: number) => string;
  move?: (value: number, pct: number) => string; // the change in words, when percent is not the unit for it
};

export const PriceChart = ({ name, series, range, loading, failed, retry, target = null, quote, show, move }: PriceChartProps) => {
  const { convert, currency } = useCurrency();
  const [active, setActive] = useState<number | null>(null);
  const rate = series && !show ? convert(1, series.currency) : null;
  const shown = rate === null ? series?.currency ?? currency : currency;
  const money = show ?? ((n: number) => publicPrice(n, shown));
  const points = useMemo(() => withLatest(series, quote).map((p) => ({ t: p.t, c: p.c * (rate ?? 1) })), [series, rate, quote?.price, quote?.asOf]);
  const drawn = series?.range ?? range;
  const previous = drawn === '1d' && series?.previousClose != null ? series.previousClose * (rate ?? 1) : null;
  const goal = target === null ? null : target * (rate ?? 1);
  const at = scrubAt(points, active, previous);

  if (failed) {
    return (
      <div className="st-chart st-empty">
        <p role="alert">No chart for this range right now.</p>
        <Pill size="compact" onClick={retry}>Try again</Pill>
      </div>
    );
  }
  if (!series || !at) {
    return (
      <div className="st-chart" role="status" aria-label={loading ? 'Loading the chart' : undefined}>
        <p className="st-read">{loading ? <i className="dash-bone" aria-hidden="true" /> : 'No prices for this range.'}</p>
        <div className="st-plot st-plot-skel" aria-hidden="true"><i className="dash-bone" /></div>
      </div>
    );
  }
  const when = pointLabel(at.t, drawn, series.timeZone);
  const since = previous === null ? `since ${isIntraday(drawn) ? pointLabel(points[0].t, drawn, series.timeZone) : fullDate(points[0].t)}` : 'since the previous close';
  const moved = at.pct === null ? null : move ? move(at.price, at.pct) : formatPct(at.pct);
  const change = at.pct === null || moved === null ? '' : `, ${at.pct >= 0 ? 'up' : 'down'} ${moved.replace(/^[+-]/, '')} ${since}`;
  const notes = [
    isIntraday(drawn) ? zoneLabel(series.timeZone) : drawn === '5y' ? 'Weekly closes' : 'Daily closes',
    !show && shown !== series.currency && "converted at today's rate",
    goal !== null && !chartSpan(points, previous, goal).targetFits && `your target, ${money(goal)}, is outside this chart`,
  ].filter(Boolean).join(' · ');
  return (
    <div className="st-chart" aria-busy={loading}>
      <p className="st-read">
        <b>{money(at.price)}</b>
        {at.pct !== null && <Signed tone={toneOf(at.pct)}>{moved}</Signed>}
        <span>{active === null ? since : when}</span>
      </p>
      <StockChart points={points} range={drawn} timeZone={series.timeZone} previousClose={previous} target={goal} tone={toneOf(at.pct ?? 0)} active={active} onActive={setActive} dim={loading}
        label={`${name} ${show ? 'level' : 'price'} over ${RANGE_WORDS[drawn]}. Use the arrow keys to move between points.`} valueText={`${when}: ${money(at.price)}${change}`}
        tip={{ price: money(at.price), when }} />
      <p className="st-note">{notes}</p>
    </div>
  );
};
