// The four figures of the Overview on one glass surface with hairlines: net worth (the answer, with its last month as a line), invested,
// unrealised P&L and day change; under them when the prices are from, and the cash balance as a chip that opens Update cash. Up to 640px net worth is the hero, with the day change under it, and the two others sit in a strip below.
// While positions, rates or quotes load the band shows bones of the same size. Numbers count up from zero once visible, stat by stat.
// Net worth = holdings + the cash balance of the plan row; P&L and day change are holdings only. What that needs to be read (cash, fees, when the
// prices are from, the exchange rate) is written under the figures. Positions that cannot be valued stay out of every total and are counted in a
// notice; with nothing valued a stat shows a dash, never a made-up number.
import type { ReactNode } from 'react';
import { Sparkline } from '../../components/charts/Sparkline';
import { Pill } from '../../components/Pill';
import type { PortfolioSummary } from '../../lib/portfolio';
import { NOT_AVAILABLE } from '../plan/planData';
import type { PlanState } from '../plan/usePlan';
import type { CurrencyCode } from '../../lib/currency';
import '../../theme/quickactions.css';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import { trendTone } from './evolutionMath';
import { Money, SignedMoney, SignedPct } from './Signed';
import type { Pulse } from './cockpitMath';
import { investedFees, plural } from './traceMath';

// trend: the portfolio value over the last month (from the evolution data); without it net worth has no line
type SummaryTilesProps = { summary: PortfolioSummary; lastUpdated: Date | null; quotesStatus: QuotesStatus; positionsStatus: RowsStatus; trend?: number[] | null; cash: PlanState; onEditCash: (opener: HTMLElement) => void; pulse: Pulse | null }; // pulse: what happened today, null = nothing

// the cash balance in the display currency; null = it cannot be converted right now (never counted as something else)
const shownCash = ({ plan, status }: PlanState, convert: (amount: number, from: CurrencyCode) => number | null) => (status === 'ready' && plan.cash > 0 ? convert(plan.cash, plan.currency) : 0);

// "Cash <balance> · Update", on the Overview and Holdings tabs: it opens Update cash. Nothing while the balance loads.
export const CashChip = ({ cash: state, onEditCash }: { cash: PlanState; onEditCash: (opener: HTMLElement) => void }) => {
  const { format, convert } = useCurrency();
  if (state.status === 'unavailable') return <p className="dash-note-sm">Cash: {NOT_AVAILABLE.toLowerCase()}</p>;
  if (state.status !== 'ready') return null;
  const cash = shownCash(state, convert);
  return (
    <Pill size="compact" className="dash-cash-chip" aria-haspopup="dialog" onClick={(e) => onEditCash(e.currentTarget as HTMLElement)}>
      {/* without a rate the balance shows in its own currency */}
      <span>Cash {cash === null ? format(state.plan.cash, state.plan.currency) : format(cash)} <span aria-hidden="true">&middot;</span> Update<span className="sr"> cash</span></span>
    </Pill>
  );
};

const COUNT_MS = 1600; // the count-up
const STAGGER_MS = 90; // between the stats' count-ups

type StatProps = { label: string; className?: string; children: ReactNode; detail?: ReactNode; visual?: ReactNode };

// one stat: term = label, descriptions = figure, one detail line and the decorative line
const Stat = ({ label, className = '', children, detail, visual }: StatProps) => (
  <div className={`dash-stat ${className}`.trim()}>
    <dt className="dash-title">{label}</dt>
    <dd className="dash-stat-num">{children}</dd>
    {detail && <dd className="dash-stat-line">{detail}</dd>}
    {visual && <dd className="dash-vis" aria-hidden="true">{visual}</dd>}
  </div>
);

const SkeletonBand = () => (
  <div className="dash-band dash-band-skel" aria-hidden="true">
    {['dash-stat-hero', '', '', 'dash-stat-day'].map((c, i) => (
      <div key={i} className={`dash-stat ${c}`}>
        <i className="dash-bone" />
        <i className="dash-bone dash-bone-lg" />
        <i className="dash-bone dash-bone-sm" />
      </div>
    ))}
  </div>
);

export const SummaryTiles = ({ summary, lastUpdated, quotesStatus, positionsStatus, trend, cash: stored, onEditCash, pulse }: SummaryTilesProps) => {
  const { plan, status: planStatus } = stored;
  const { currency, format, rates, ratesStatus, convert } = useCurrency();
  const { rows, staleCount, netWorth, totalCost, totalGain, totalGainPct, dayChange } = summary;
  const valued = rows.length - staleCount > 0;
  const loading = positionsStatus === 'loading' || planStatus === 'loading' || ratesStatus === 'loading' || (rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));
  const noQuote = rows.filter((r) => r.valuation.stale && r.valuation.reason === 'no-quote').length;
  const other = staleCount - noQuote;
  const cash = shownCash(stored, convert);
  const hasCash = !!cash;
  const total = netWorth + (cash ?? 0);
  // cash alone is a net worth; cash next to positions that have no price is not
  const showWorth = valued || (rows.length === 0 && hasCash);
  const fees = investedFees(rows);
  const none = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;
  const before = netWorth - dayChange; // value at yesterday's close
  const dayPct = before > 0 ? (dayChange / before) * 100 : null;
  const reveal = { animateOnView: true, duration: COUNT_MS };
  // some figure was converted: a holding or the cash balance is in another currency
  const foreign = rows.some((r) => !r.valuation.stale && r.position.currency !== currency) || (hasCash && plan.currency !== currency);
  const basis = [
    valued && lastUpdated && `Live prices, updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
    foreign && "Other currencies are converted at today's exchange rates.",
  ].filter(Boolean).join(' ');

  const notes = [
    noQuote > 0 && `${plural(noQuote, 'position has', 'positions have')} no live price yet.`,
    other > 0 && `${plural(other, 'position', 'positions')} could not be shown in ${currency} (missing exchange rate or quote in another currency).`,
    ratesStatus === 'error' && (rates ? 'Exchange rates unavailable, showing last known values.' : 'Exchange rates unavailable. Positions in other currencies cannot be converted.'),
    quotesStatus === 'error' && rows.length > 0 && 'Live prices are unavailable right now.',
    cash === null && `Your cash balance could not be shown in ${currency} (missing exchange rate), so net worth leaves it out.`,
    planStatus === 'error' && 'Your cash balance could not be loaded, so net worth leaves it out.',
  ].filter((n): n is string => Boolean(n));

  const line = valued && trend && (
    <span className="dash-vis-spark"><Sparkline data={trend} label="Value of your holdings over the last month" tone={trendTone(trend)} height={36} formatValue={(v) => format(v)} interactive={false} /></span>
  );
  return (
    <section aria-label="Portfolio summary" className="glass-card lg dash-card dash-summary" aria-busy={loading}>
      {loading ? (
        <>
          <p className="sr" role="status">Loading portfolio summary</p>
          <SkeletonBand />
        </>
      ) : (
        <dl className="dash-band">
          <Stat label="Net worth" className="dash-stat-hero" visual={line}
            detail={valued && dayPct !== null && (
              <span className="dash-hero-day"><SignedMoney amount={dayChange} /><SignedPct value={dayPct} /><span>day change</span></span>
            )}>
            {showWorth ? <Money amount={total} {...reveal} delay={0} /> : none}
          </Stat>
          <Stat label="Invested"
            detail={fees > 0 && <span>Incl. {format(fees)} fees</span>}>
            {valued || rows.length === 0 ? <Money amount={totalCost} {...reveal} delay={STAGGER_MS} /> : none}
          </Stat>
          <Stat label="Unrealised P&L"
            detail={valued && totalGainPct !== null && <SignedPct value={totalGainPct} animated {...reveal} delay={2 * STAGGER_MS} />}>
            {valued ? <SignedMoney amount={totalGain} animated {...reveal} delay={2 * STAGGER_MS} /> : none}
          </Stat>
          <Stat label="Day change" className="dash-stat-day"
            detail={valued && dayPct !== null && <SignedPct value={dayPct} animated {...reveal} delay={3 * STAGGER_MS} />}>
            {valued ? <SignedMoney amount={dayChange} animated {...reveal} delay={3 * STAGGER_MS} /> : none}
          </Stat>
        </dl>
      )}
      {!loading && (
        <div className="dash-foot">
          {basis && <p className="dash-note-sm">{basis}</p>}
          <CashChip cash={stored} onEditCash={onEditCash} />
        </div>
      )}
      {!loading && pulse && (
        <p className="dash-pulse">
          {pulse.change && <span className="dash-pulse-day">{pulse.change}{pulse.events.length > 0 && ' · '}</span>}
          {pulse.events.length > 0 && <span>{pulse.events.join(' · ')}</span>}
        </p>
      )}
      {!loading && notes.length > 0 && (
        <div className="dash-notes" role="status">
          {notes.map((n) => <p key={n} className="dash-note-sm">{n}</p>)}
        </div>
      )}
    </section>
  );
};
