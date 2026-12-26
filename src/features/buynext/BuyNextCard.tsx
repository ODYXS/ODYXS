// My Plan: the Buy Next queue. One calm row per idea (ticker, planned amount, the change that matters most); opening it shows what the purchase would
// change, worked out here at once, then the optional AI check and the two ways out: bought, or dropped.
import { useMemo, useState } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import type { BuyNextItem, PortfolioRow } from '../../lib/portfolio';
import '../../theme/buynext.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useNames } from '../dashboard/data/useNames';
import type { Evolution } from '../dashboard/data/usePortfolioHistory';
import type { Kind } from '../dashboard/riskMath';
import { simulateBuy } from '../plan/buyNextMath';
import type { SimPortfolio } from '../plan/buyNextMath';
import { NOT_AVAILABLE } from '../plan/planData';
import { CORE_PCT } from '../plan/planMath';
import type { PlanModel } from '../plan/usePlanModel';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { TickerLink } from '../stock/TickerLink';
import { AddIdea } from './AddIdea';
import { changesOf, leadChange, plannedAmount } from './buyNextView';
import type { Change } from './buyNextView';
import { StressCheck } from './StressCheck';
import { useMarkBought } from './useMarkBought';

const NA = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;

const FromTo = ({ change: { before, after } }: { change: Change }) => (
  <>{before ?? NA}{before !== after && <><span aria-hidden="true"> &rarr; </span><span className="sr"> to </span>{after ?? NA}</>}</>
);

type BuyNextCardProps = { model: PlanModel; rows: PortfolioRow[]; kinds: Record<string, Kind>; evo: Evolution; ready: boolean }; // ready: the prices and the history behind the risk score are in

export const BuyNextCard = ({ model, rows, kinds, evo, ready }: BuyNextCardProps) => {
  const { buyNext, quotes } = usePortfolio();
  const { currency, convert, format } = useCurrency();
  const { items, status } = buyNext;
  const { input } = model;
  const names = useNames(items.map((i) => i.ticker));
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null); // the ticker of the opened idea
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const say = (text: string, bad = false) => setSaid({ text, bad });
  const markBought = useMarkBought(say);

  const portfolio = useMemo<SimPortfolio>(
    () => ({
      holdings: rows.map(({ position: p, valuation: v }) => ({ ticker: p.ticker, value: v.stale ? null : v.marketValue, region: p.region, currency: p.currency, kind: kinds[p.ticker.toUpperCase()] ?? null })),
      displayCurrency: currency,
      cash: input.cash,
      bufferTarget: input.expenses * input.bufferMonths,
      history: evo.series ? { points: evo.series.points, status: 'ready' } : evo.status === 'error' ? { points: [], status: 'error' } : undefined,
    }),
    [rows, kinds, currency, input.cash, input.expenses, input.bufferMonths, evo.series, evo.status],
  );

  const drop = async (item: BuyNextItem) => {
    const result = await buyNext.remove(item.id);
    say(result.ok ? `${item.ticker} dropped from your queue.` : result.message, !result.ok);
  };

  const row = (item: BuyNextItem) => {
    const { ticker, region } = item;
    const amount = plannedAmount(item, input.monthly, currency, convert);
    const kind = quotes[ticker]?.type ?? kinds[ticker] ?? null;
    const traded = quotes[ticker]?.currency ?? (region === 'US' ? 'USD' : 'EUR');
    const sim = ready && amount !== null ? simulateBuy(portfolio, { ticker, region, kind, amount, currency: traded }) : null;
    const changes = sim && changesOf(sim, ticker, region, traded);
    const lead = changes && leadChange(changes);
    const on = open === ticker;
    const id = `bn-${item.id}`;
    return (
      <li key={item.id}>
        <div className="bn-row">
          <div className="bn-who">
            <p className="bn-id"><TickerLink ticker={ticker} /><span className="wl-name">{names[ticker]}</span></p>
            <p className="bn-lead">{lead ? <>{lead.label} <FromTo change={lead} /></> : amount === null ? 'No amount planned' : <i className="dash-bone" role="status" aria-label="Working out the change" />}</p>
          </div>
          <b className="bn-amount">{amount === null ? NA : format(amount)}</b>
          <button type="button" className={`hold-more${on ? ' open' : ''}`} aria-expanded={on} aria-controls={id} aria-label={`Details of ${ticker}`} onClick={() => setOpen(on ? null : ticker)}><Icon name="chevronRight" /></button>
        </div>
        <div id={id} className="bn-more" hidden={!on}>
          {amount === null && <p className="dash-muted">Enter a monthly amount in your plan to see what this would change.</p>}
          {changes && sim && (
            <>
              <dl className="bn-changes">
                {Object.values(changes).map((c) => <div key={c.label}><dt>{c.label}</dt><dd><FromTo change={c} /></dd></div>)}
              </dl>
              <p className="dash-note-sm">
                At today's prices, paid from your recorded cash.{!sim.buffer && ' Add your cash and essentials for the safety buffer.'}{sim.unpriced.length > 0 && ` Left out for lack of a price: ${sim.unpriced.join(', ')}.`}
              </p>
              <StressCheck key={`${amount}`} idea={{ ticker, kind, sim, corePct: CORE_PCT[input.risk], comfort: input.risk }} />
            </>
          )}
          <div className="bn-acts">
            <Pill size="compact" variant="primary" aria-haspopup="dialog" onClick={(e) => markBought(item, kind, amount, e.currentTarget as HTMLElement)}>Mark as bought</Pill>
            <Pill size="compact" variant="ghost" onClick={() => void drop(item)}>Drop from queue</Pill>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="glass-card lg dash-card" aria-labelledby="bn-title">
      <div className="dash-sec-head">
        <h2 id="bn-title" className="dash-h">Buy Next</h2>
        {status === 'ready' && !adding && <Pill size="compact" onClick={() => { setAdding(true); setSaid(null); }}><Icon name="plus" /><span>Add an idea</span></Pill>}
      </div>
      {adding && (
        <AddIdea monthly={input.monthly} onDone={(added) => {
          setAdding(false);
          if (added) { setOpen(added); say(`${added} added.`); }
        }} />
      )}
      {status === 'loading' && <div className="dash-skel-list" role="status" aria-label="Loading your queue"><i /><i /></div>}
      {status === 'unavailable' && <p className="dash-empty-line">{NOT_AVAILABLE}</p>}
      {status === 'error' && <p className="dash-err" role="alert">Could not load your queue. Reload the page to try again.</p>}
      {status === 'ready' && items.length === 0 && !adding && <p className="dash-empty-line">See what a purchase would change before you make it.</p>}
      {status === 'ready' && items.length > 0 && <ul className="bn-list">{items.map(row)}</ul>}
      <p className={`bn-said ${said?.bad ? 'dash-err' : 'dash-muted'}`} role="status">{said?.text}</p>
    </section>
  );
};
