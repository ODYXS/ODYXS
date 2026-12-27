// "Portfolio evolution": the value of the portfolio and the amount invested over 1M to 5Y, as the generic LineChart. The headline above the chart
// shows the value at the scrubbed point (the latest at rest) with its change since purchase (or since the start of the range when something was
// bought before it), so it follows the pointer and the keys. These are daily (5Y: weekly) closes, not the live price of the stats band.
// Changing the range refetches: the chart keeps the previous lines, dimmed, and morphs to the new ones. Changing the currency morphs without a request.
// Empty with no positions (no request is made), skeleton while the first data loads, a plain message and a retry on error.
// "Compare" draws the same money, put into an index fund on the same days (sameMoneyValues in evolutionMath.ts), with its own dotted line.
// With a monthly amount in My Plan, a switch carries the chart on from the last close with the planned money in and three assumed returns
// (one "Projected plan" line while they are too close to tell apart).
import { useMemo, useState } from 'react';
import { Pill } from '../../components/Pill';
import { LineChart } from '../../components/charts/LineChart';
import type { LineSeries } from '../../components/charts/LineChart';
import '../../theme/evolution.css';
import { planOverlay, RATES } from '../plan/planMath';
import { maskMoney } from '../../lib/currency';
import { useCurrency } from './data/CurrencyContext';
import { useSymbolHistory } from './data/usePortfolioHistory';
import type { Evolution } from './data/usePortfolioHistory';
import type { RowsStatus } from './data/useOwnedRows';
import { BENCHMARKS, chartPoints, COMPARE_OPTIONS, fullDate, headlineAt, planLinesMerge, RANGE_NAME, RANGE_OPTIONS, sameMoneyValues, toLinePoints } from './evolutionMath';
import type { Compare } from './evolutionMath';
import { RadioGroup } from './RadioGroup';
import { Money, SignedMoney, SignedPct } from './Signed';
import { Trace } from './Trace';
import { gapFormula, ratioFormula } from './traceMath';

// plan: what is saved monthly and what the safety buffer still needs, in the display currency; null = nothing to draw
type EvolutionCardProps = { evo: Evolution; positionCount: number; positionsStatus: RowsStatus; plan: { monthly: number; gap: number } | null };

const ROLL_MS = 400; // the headline follows the marker, so it rolls faster than a stat
const SERIES: LineSeries[] = [
  { key: 'value', label: 'Portfolio value', area: true },
  { key: 'invested', label: 'Total invested', color: 'var(--muted)', dashed: true },
];
const PLAN_SERIES: LineSeries[] = [
  ...SERIES,
  { key: 'planned', label: 'Plan: money in', color: 'var(--ink)', dashed: true, area: false },
  { key: 'low', label: `Plan at ${RATES.low}% a year`, color: 'color-mix(in oklab, var(--accent) 55%, var(--muted))', dashed: 'dot', area: false },
  { key: 'base', label: `Plan at ${RATES.base}% a year`, color: 'var(--accent)', dashed: true, area: false },
  { key: 'high', label: `Plan at ${RATES.high}% a year`, color: 'color-mix(in oklab, var(--accent) 55%, var(--ink))', dashed: 'dot', area: false },
];
const MERGED_PLAN_SERIES: LineSeries[] = PLAN_SERIES.flatMap((s) => (s.key === 'low' || s.key === 'high' ? [] : [s.key === 'base' ? { ...s, label: 'Projected plan' } : s]));

export const EvolutionCard = ({ evo, positionCount, positionsStatus, plan }: EvolutionCardProps) => {
  const { currency, format, hidden, convert } = useCurrency();
  const { range, setRange, series, shownRange, status, refresh } = evo;
  const [active, setActive] = useState<number | null>(null);
  const compact = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }), [currency]);
  const points = useMemo(() => chartPoints(series?.points ?? []), [series]);
  const [showPlan, setShowPlan] = useState(true);
  const planned = showPlan && plan !== null && points.length > 1;
  const monthly = plan?.monthly ?? 0;
  const gap = plan?.gap ?? 0;
  const [compare, setCompare] = useState<Compare>('off');
  const index = compare === 'off' ? null : BENCHMARKS[compare];
  const indexHistory = useSymbolHistory(index ? [index.symbol] : [], shownRange);
  const closesOf = index ? indexHistory.histories[index.symbol] : undefined;
  const fx = closesOf ? convert(1, closesOf.currency) : null;
  // on the full series, then thinned by the same rule as the portfolio, so the two share their dates
  const bench = useMemo(() => {
    const all = series?.points ?? [];
    const values = closesOf && fx !== null ? sameMoneyValues(all, closesOf.points, fx, series?.fromPurchase ?? false) : null;
    return values && chartPoints(all.map((p, i) => ({ ...p, value: values[i] })));
  }, [series, closesOf, fx]);
  const data = useMemo(() => {
    const line = toLinePoints(planned ? planOverlay(points, monthly, gap) : points);
    return bench ? line.map((d, i) => (i < bench.length ? { ...d, values: { ...d.values, bench: bench[i].value } } : d)) : line;
  }, [points, planned, monthly, gap, bench]);
  const fromPurchase = series?.fromPurchase ?? false;
  const head = headlineAt(points, active, fromPurchase);
  const benchHead = bench && headlineAt(bench, active, fromPurchase);
  const merged = planned && planLinesMerge(data);
  const lines = merged ? MERGED_PLAN_SERIES : planned ? PLAN_SERIES : SERIES;
  const shownLines: LineSeries[] = bench && index ? [...lines, { key: 'bench', label: `Same money in ${index.name}`, color: 'var(--ink)', dashed: 'dot', area: false }] : lines;
  const last = points[points.length - 1];
  const closes = shownRange === '5y' ? 'Weekly' : 'Daily';
  const signed = (n: number) => `${n > 0 ? '+' : ''}${format(n)}`;
  const loading = status === 'loading' || positionsStatus === 'loading';
  const stale = series?.staleSymbols ?? [];

  if (positionsStatus === 'error') return null; // the positions card already says why

  return (
    <section className="glass-card lg dash-card evo" aria-labelledby="evo-title" aria-busy={loading}>
      <div className="dash-sec-head evo-top">
        <div className="dash-title">
          <h2 id="evo-title" className="dash-h">Portfolio evolution</h2>
          {head && last && (
            <Trace title="Portfolio evolution">
              <p>{gapFormula('Value', head.value, 'Invested', head.invested, format)}</p>
              {!fromPurchase && <p>{gapFormula('That gain', head.value - head.invested, `gain on ${fullDate(head.since)}`, head.startGain, format)}</p>}
              {head.changePct !== null && <p>{ratioFormula(head.change, head.base, format)}</p>}
              <p className="po-note">
                {fromPurchase ? 'Since purchase: every buy is inside this range.' : 'Change over this range: something was bought before it. The base is the value at the start plus what was bought since.'}
                {' '}Invested includes any fees paid. {closes} closes as of {fullDate(last.t)} at today's exchange rates. The figures at the top use the live price, so they can differ.
              </p>
              {series && series.approximations.length > 0 && <p className="po-note">{series.approximations.join(' ')}</p>}
              {planned && (
                <p className="po-note">
                  From {fullDate(last.t)} the chart shows your plan: your planned monthly investing{gap > 0 ? ' (after the safety buffer)' : ''} at {RATES.low}%, {RATES.base}% and {RATES.high}% a year. Assumptions, not a forecast.
                  {merged && ` Over this window the three are too close to tell apart, so one line at ${RATES.base}% stands for them.`}
                </p>
              )}
            </Trace>
          )}
        </div>
        {!(positionsStatus === 'ready' && positionCount === 0) && <RadioGroup label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />}
      </div>
      {positionsStatus === 'ready' && positionCount === 0 ? (
        <p className="dash-empty-line">Add a position to see how your portfolio evolves</p>
      ) : (
        <>
          {status === 'error' ? (
            <div className="dash-empty">
              <p role="alert">Your price history could not be loaded.</p>
              <Pill variant="ghost" size="compact" onClick={refresh}>Try again</Pill>
            </div>
          ) : (
            <>
              <div className="evo-head">
                {head ? (
                  <>
                    <p className="dash-k evo-when">{active === null ? `${closes} closes as of ${fullDate(head.t)}` : fullDate(head.t)}</p>
                    <p className="evo-value"><Money amount={head.value} duration={ROLL_MS} /></p>
                    <p className="evo-change">
                      <SignedMoney amount={head.change} animated duration={ROLL_MS} />
                      {head.changePct !== null && <SignedPct value={head.changePct} animated duration={ROLL_MS} />}
                      <span className="dash-muted">{fromPurchase ? 'since purchase' : `since the close of ${fullDate(head.since)}`}</span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="sr" role="status">{loading ? 'Loading your price history' : 'No price history to show'}</p>
                    {loading && <><i className="dash-bone" aria-hidden="true" /><i className="dash-bone dash-bone-lg" aria-hidden="true" /></>}
                  </>
                )}
                {head && benchHead && index && (
                  <p className="evo-change evo-bench">
                    <span className="dash-muted">Same money in {index.name}</span>
                    <b><Money amount={benchHead.value} duration={ROLL_MS} /></b>
                    {benchHead.changePct !== null && <SignedPct value={benchHead.changePct} animated duration={ROLL_MS} />}
                  </p>
                )}
              </div>
              <div className="evo-compare">
                <span className="dash-muted" aria-hidden="true">Compare</span>
                <RadioGroup label="Compare with" value={compare} options={COMPARE_OPTIONS} onChange={setCompare} />
                {index && (
                  <p className="dash-note-sm" role="status">
                    {bench ? `Your buys, same amounts and days, in ${index.symbol}. Price only.` : indexHistory.status === 'loading' ? 'Loading the comparison' : 'No comparison: the index history is not available.'}
                  </p>
                )}
              </div>
              <LineChart
                data={data}
                series={shownLines}
                label={`Portfolio value and amount invested over ${RANGE_NAME[shownRange]}${planned ? ', then your plan from the last close' : ''}`}
                unit={currency}
                height={240}
                loading={loading}
                emptyLabel="No price history to chart yet"
                formatValue={(v) => format(v)}
                formatTick={(v) => (hidden ? maskMoney(v, currency, true) : compact.format(v))}
                tipExtra={(d) => (d.values.value === undefined ? { label: 'Assumed', value: 'not a forecast' } : { label: 'Net P&L', value: signed(d.values.value - d.values.invested) })}
                onActiveChange={(i) => setActive(i !== null && i < points.length ? i : null)}
              />
              {plan !== null && points.length > 1 && (
                <div className="evo-plan">
                  <Pill variant="ghost" size="compact" className="pill-flush" aria-pressed={showPlan} onClick={() => setShowPlan(!showPlan)}>
                    {showPlan ? 'Hide my plan' : 'Show my plan'}
                  </Pill>
                  {planned && <span className="dash-note-sm">Assumptions, not a forecast.</span>}
                </div>
              )}
              {stale.length > 0 && <p className="dash-note-sm">No price history for {stale.join(', ')}, so {stale.length === 1 ? 'it is' : 'they are'} left out.</p>}
            </>
          )}
        </>
      )}
    </section>
  );
};
