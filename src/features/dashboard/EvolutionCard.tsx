// "Portfolio evolution": the value of the portfolio and the amount invested over 1M to 5Y, as the generic LineChart. The headline above the chart
// shows the value at the scrubbed point (the latest at rest) with its change since purchase (or since the start of the range when something was
// bought before it), so it follows the pointer and the keys. These are daily (5Y: weekly) closes, not the live price of the stats band.
// Changing the range refetches: the chart keeps the previous lines, dimmed, and morphs to the new ones. Changing the currency morphs without a request.
// Empty with no positions (no request is made), skeleton while the first data loads, a plain message and a retry on error.
// With a monthly amount in My Plan, the chart carries on from the last close with the planned money in as steps and, above 0%, the value it could
// reach at one assumed rate (projectPlan in evolutionMath.ts). The plan bar under the chart picks how the money goes in and the rate.
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { LineChart } from '../../components/charts/LineChart';
import type { LineSeries } from '../../components/charts/LineChart';
import '../../theme/evolution.css';
import { maskMoney } from '../../lib/currency';
import { parisDay } from '../../lib/macroDates';
import { monthProgress } from '../buynext/buyNextView';
import { monthOf } from '../portfolio/monthLog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { useCurrency } from './data/CurrencyContext';
import type { Evolution } from './data/usePortfolioHistory';
import type { RowsStatus } from './data/useOwnedRows';
import { chartPoints, DEFAULT_GROWTH, fullDate, headlineAt, MAX_GROWTH, parseGrowth, projectPlan, RANGE_NAME, RANGE_OPTIONS, STYLE_OPTIONS, toLinePoints } from './evolutionMath';
import type { AddStyle } from './evolutionMath';
import { RadioGroup } from './RadioGroup';
import { Money, SignedMoney, SignedPct } from './Signed';

// plan: what is saved monthly and what the safety buffer still needs, in the display currency; null = no monthly amount; undefined = not known
type EvolutionCardProps = { evo: Evolution; positionCount: number; positionsStatus: RowsStatus; plan: { monthly: number; gap: number } | null | undefined; day: number; onDay: (day: number) => void };

const ROLL_MS = 400; // the headline follows the marker, so it rolls faster than a stat
const SERIES: LineSeries[] = [
  { key: 'value', label: 'Portfolio value', area: true },
  { key: 'invested', label: 'Total invested', color: 'var(--muted)', dashed: true },
];
const MONEY_IN: LineSeries = { key: 'planned', label: 'Plan: money in', color: 'var(--ink)', dashed: 'dot', area: false, step: true };
const projectedLine = (rate: number): LineSeries => ({ key: 'projected', label: `Projected value at ${rate}% a year`, color: 'var(--accent)', dashed: true, area: false, step: true });

const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: i === 30 ? 'Last day' : `Day ${i + 1}` }));
const BUFFER_OPTIONS = [{ value: 'monthly', label: 'Monthly' }, { value: 'now', label: 'Add now' }] as const;
const GROWTH_OPTIONS = [{ value: '0', label: '0%, money in' }, { value: '5', label: '5%' }, { value: '7', label: '7%' }, { value: '10', label: '10%' }, { value: 'custom', label: 'Custom' }] as const;

export const EvolutionCard = ({ evo, positionCount, positionsStatus, plan, day, onDay: setDay }: EvolutionCardProps) => {
  const { currency, format, hidden, convert } = useCurrency();
  const { monthLog } = usePortfolio();
  const { range, setRange, series, shownRange, status, refresh } = evo;
  const rateId = useId();
  const [active, setActive] = useState<number | null>(null);
  const compact = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }), [currency]);
  const points = useMemo(() => chartPoints(series?.points ?? []), [series]);
  const [showPlan, setShowPlan] = useState(true);
  const [style, setStyle] = useState<AddStyle>('monthly');
  const [bufferNow, setBufferNow] = useState(false);
  const [growth, setGrowth] = useState<(typeof GROWTH_OPTIONS)[number]['value']>(`${DEFAULT_GROWTH}`);
  const [custom, setCustom] = useState('');


  const rate = growth === 'custom' ? (parseGrowth(custom) ?? DEFAULT_GROWTH) : Number(growth);
  const planned = showPlan && !!plan && points.length > 1;
  const monthly = plan?.monthly ?? 0;
  const gap = plan?.gap ?? 0;
  const now = new Date();
  const today = parisDay(now);
  const logged = monthProgress(monthLog.rows.find((r) => r.month === monthOf(now)), monthly, currency, convert).done;
  const projection = useMemo(
    () => (planned ? projectPlan(points, { monthly, gap, bufferNow, style, day, rate, today, logged }) : null),
    [points, planned, monthly, gap, bufferNow, style, day, rate, today, logged],
  );
  const data = useMemo(() => toLinePoints(projection?.points ?? points), [projection, points]);
  const lines = useMemo(() => (planned ? [...SERIES, MONEY_IN, ...(rate > 0 ? [projectedLine(rate)] : [])] : SERIES), [planned, rate]);
  const fromPurchase = series?.fromPurchase ?? false;
  const head = headlineAt(points, active, fromPurchase);
  const last = points[points.length - 1];
  const closes = shownRange === '5y' ? 'Weekly' : 'Daily';
  const signed = (n: number) => `${n > 0 ? '+' : ''}${format(n)}`;
  const loading = status === 'loading' || positionsStatus === 'loading';
  const stale = series?.staleSymbols ?? [];

  const fees = last?.fees ?? 0;
  const caveats = series?.approximations.slice(1) ?? []; // the first says daily or weekly closes, which the date line does already
  const end = projection?.points[projection.points.length - 1];

  if (positionsStatus === 'error') return null; // the positions card already says why

  return (
    <section className="glass-card lg dash-card evo" aria-labelledby="evo-title" aria-busy={loading}>
      <div className="dash-sec-head evo-top">
        <h2 id="evo-title" className="dash-h">Portfolio evolution</h2>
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
              </div>
              <LineChart
                data={data}
                series={lines}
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
              {plan !== undefined && points.length > 1 && (
                <div className="evo-plan">
                  {plan === null ? (
                    <p className="dash-note-sm">Add a monthly amount in <Link to="?tab=plan">My Plan</Link> to see what you will put in from here.</p>
                  ) : (
                    <Pill variant="ghost" size="compact" className="pill-flush" aria-pressed={showPlan} onClick={() => setShowPlan(!showPlan)}>
                      {showPlan ? 'Hide my plan' : 'Show my plan'}
                    </Pill>
                  )}
                  {projection && end && (
                    <>
                      <div className="evo-opts">
                        <Select label="Add as" value={style} options={STYLE_OPTIONS} onValueChange={setStyle} />
                        {style === 'monthly' && <Select label="Add on" value={String(day)} options={DAY_OPTIONS} onValueChange={(v) => setDay(Number(v))} />}
                        {gap > 0 && <Select label="Safety buffer" value={bufferNow ? 'now' : 'monthly'} options={BUFFER_OPTIONS} onValueChange={(v) => setBufferNow(v === 'now')} />}
                        <Select label="Expected growth" value={growth} options={GROWTH_OPTIONS} onValueChange={setGrowth} />
                        {growth === 'custom' && (
                          <div className="dash-field">
                            <label htmlFor={rateId}>% a year, 0 to {MAX_GROWTH}</label>
                            <input id={rateId} type="text" inputMode="decimal" autoComplete="off" value={custom} placeholder={String(DEFAULT_GROWTH)}
                              aria-invalid={custom !== '' && parseGrowth(custom) === null ? true : undefined} onChange={(e) => setCustom(e.target.value)} />
                          </div>
                        )}
                      </div>
                      <p className="dash-note-sm">
                        {style === 'once' ? `${format(projection.added)} put in today, for the months up to ${fullDate(end.t)}`
                          : style === 'weekly' ? `${format((monthly * 12) / 52)} a week, ${format(projection.added)} by ${fullDate(end.t)}`
                          : `${format(projection.added)} added by ${fullDate(end.t)}`}
                        {projection.toBuffer > 0 && `, ${format(projection.toBuffer)} of it to your safety buffer (cash, no growth)`}. Assumptions, not a forecast.
                      </p>
                    </>
                  )}
                </div>
              )}
              {fees > 0 && <p className="dash-note-sm">Total invested includes {format(fees)} of fees.</p>}
              {caveats.length > 0 && <p className="dash-note-sm">{caveats.join(' ')}</p>}
              {stale.length > 0 && <p className="dash-note-sm">No price history for {stale.join(', ')}, so {stale.length === 1 ? 'it is' : 'they are'} left out.</p>}
            </>
          )}
        </>
      )}
    </section>
  );
};
