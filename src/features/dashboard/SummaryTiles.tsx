// The four figures of the Overview on one glass surface with hairlines: net worth (the answer, with its last month as a line), invested (cash under it),
// unrealised P&L and day change. Up to 640px net worth is the hero, with the day change under it, and the two others sit in a strip below.
// While positions, rates or quotes load the band shows bones of the same size. Numbers count up from zero once visible, stat by stat.
// Each figure has an "i" popover with its formula and the live numbers. Net worth = holdings + the cash balance of the plan row; P&L and day change
// are holdings only. Positions that cannot be valued stay out of every total and are counted in a notice; with nothing valued a stat shows a dash,
// never a made-up number.
import type { CSSProperties, ReactNode } from 'react';
import { Sparkline } from '../../components/charts/Sparkline';
import { Pill } from '../../components/Pill';
import type { PortfolioSummary } from '../../lib/portfolio';
import { NOT_AVAILABLE } from '../plan/planData';
import type { PlanState } from '../plan/usePlan';
import { useCurrency } from './data/CurrencyContext';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { RowsStatus } from './data/useOwnedRows';
import { trendTone } from './evolutionMath';
import { pricedHoldings } from './holdingsMath';
import { Money, SignedMoney, SignedPct } from './Signed';
import { Trace } from './Trace';
import type { Pulse } from './cockpitMath';
import { addFormula, gapFormula, holdingsLabel, investedFees, plural, ratioFormula, sumFormula } from './traceMath';

// trend: the portfolio value over the last month (from the evolution data); without it net worth has no line
type SummaryTilesProps = { summary: PortfolioSummary; lastUpdated: Date | null; quotesStatus: QuotesStatus; positionsStatus: RowsStatus; trend?: number[] | null; cash: PlanState; onEditCash: (opener: HTMLElement) => void; pulse: Pulse | null }; // pulse: what happened today, null = nothing

const COUNT_MS = 1600; // the count-up
const STAGGER_MS = 90; // between stats (the CSS rise uses the same step)

type StatProps = { i: number; label: string; className?: string; trace?: ReactNode; children: ReactNode; detail?: ReactNode; visual?: ReactNode };

// one stat: term = label and its "i", descriptions = figure, one detail line and the decorative line
const Stat = ({ i, label, className = '', trace, children, detail, visual }: StatProps) => (
  <div className={`dash-stat ${className}`.trim()} style={{ '--i': i } as CSSProperties}>
    <dt className="dash-title">{label}{trace}</dt>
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

export const SummaryTiles = ({ summary, lastUpdated, quotesStatus, positionsStatus, trend, cash: { plan, status: planStatus }, onEditCash, pulse }: SummaryTilesProps) => {
  const { currency, format, rates, ratesStatus, convert } = useCurrency();
  const { rows, staleCount, netWorth, totalCost, totalGain, totalGainPct, dayChange } = summary;
  const valued = rows.length - staleCount > 0;
  const loading = positionsStatus === 'loading' || planStatus === 'loading' || ratesStatus === 'loading' || (rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));
  const noQuote = rows.filter((r) => r.valuation.stale && r.valuation.reason === 'no-quote').length;
  const other = staleCount - noQuote;
  // the cash balance in the display currency; null = it cannot be converted right now (never counted as something else)
  const cash = planStatus === 'ready' && plan.cash > 0 ? convert(plan.cash, plan.currency) : 0;
  const hasCash = !!cash;
  const total = netWorth + (cash ?? 0);
  // cash alone is a net worth; cash next to positions that have no price is not
  const showWorth = valued || (rows.length === 0 && hasCash);
  const fees = investedFees(rows);
  const none = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;
  const before = netWorth - dayChange; // value at yesterday's close
  const dayPct = before > 0 ? (dayChange / before) * 100 : null;
  const reveal = { animateOnView: true, duration: COUNT_MS };
  const holdings = pricedHoldings(rows);
  const priced = `Live price × quantity, at today's exchange rates${lastUpdated ? `, updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.`;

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
  const dayTrace = valued && (
    <Trace title="Day change">
      <p>{gapFormula('Live value', netWorth, 'Value at previous close', before, format)}</p>
      {before > 0 && <p>{ratioFormula(dayChange, before, format)}</p>}
      <p className="po-note">{priced} The change of each price since its last close × quantity.</p>
    </Trace>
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
          <Stat i={0} label="Net worth" className="dash-stat-hero" visual={line}
            detail={valued && dayPct !== null && (
              <span className="dash-hero-day"><SignedMoney amount={dayChange} /><SignedPct value={dayPct} /><span>day change</span>{dayTrace}</span>
            )}
            trace={showWorth && (
              <Trace title="Net worth">
                {valued && <p>Holdings: {sumFormula(holdings.map((h) => ({ name: h.ticker, amount: h.value })), format)}</p>}
                {valued && <p className="po-note">{priced}</p>}
                {hasCash && <p>{addFormula('Holdings', netWorth, 'Cash', cash, format)}</p>}
                {hasCash && plan.currency !== currency && <p className="po-note">Cash entered as {format(plan.cash, plan.currency)}, at today's exchange rate.</p>}
              </Trace>
            )}>
            {showWorth ? <Money amount={total} {...reveal} delay={0} /> : none}
          </Stat>
          <Stat i={1} label="Invested"
            detail={planStatus === 'unavailable' ? <span>Cash: {NOT_AVAILABLE.toLowerCase()}</span> : planStatus === 'ready' && (
              <>
                {hasCash && <span>Cash {format(cash)}</span>}
                <Pill variant="ghost" size="compact" className="dash-cash" onClick={(e) => onEditCash(e.currentTarget as HTMLElement)}>{plan.cash > 0 ? <>Edit<span className="sr"> cash</span></> : '+ Add cash'}</Pill>
              </>
            )}
            trace={valued && (
              <Trace title="Invested amount">
                <p>{holdingsLabel(rows.filter((r) => !r.valuation.stale))}</p>
                <p>{sumFormula(holdings.map((h) => ({ name: h.ticker, amount: h.cost })), format)}</p>
                <p className="po-note">Quantity × buy price{fees > 0 ? ` plus fees (${format(fees)} in total)` : ''} of each lot, at today's exchange rates. Your cash balance is shown under it and is not part of it.</p>
              </Trace>
            )}>
            {valued || rows.length === 0 ? <Money amount={totalCost} {...reveal} delay={STAGGER_MS} /> : none}
          </Stat>
          <Stat i={2} label="Unrealised P&L"
            detail={valued && totalGainPct !== null && <SignedPct value={totalGainPct} animated {...reveal} delay={2 * STAGGER_MS} />}
            trace={valued && (
              <Trace title="Unrealised gain / loss">
                <p>{gapFormula('Live value', netWorth, 'Cost basis', totalCost, format)}</p>
                <p className="po-note">{fees > 0 ? `The cost basis includes ${format(fees)} of fees. ` : ''}Holdings only: cash is not a gain or a loss.</p>
                {totalCost > 0 && <p>{ratioFormula(totalGain, totalCost, format)}</p>}
                <p className="po-note">{priced} Portfolio evolution below uses daily closes instead.</p>
              </Trace>
            )}>
            {valued ? <SignedMoney amount={totalGain} animated {...reveal} delay={2 * STAGGER_MS} /> : none}
          </Stat>
          <Stat i={3} label="Day change" className="dash-stat-day"
            detail={valued && dayPct !== null && <SignedPct value={dayPct} animated {...reveal} delay={3 * STAGGER_MS} />}
            trace={dayTrace}>
            {valued ? <SignedMoney amount={dayChange} animated {...reveal} delay={3 * STAGGER_MS} /> : none}
          </Stat>
        </dl>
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
