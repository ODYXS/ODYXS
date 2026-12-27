// The tools inside the dock (icons in a row, their names as tooltips) or the phone tray (rows with their names): Quick add, Hide my amounts,
// Currency, Live quotes. The one home of these controls. Signed out only Currency is left: the others need a portfolio.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CurrencyPager } from '../../components/CurrencyPager';
import { Icon } from '../../components/icons';
import { CURRENCIES } from '../../lib/currency';
import { priceStatus } from '../dashboard/cockpitMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { NOT_AVAILABLE } from '../plan/planData';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';

export type Pop = 'add' | 'currency' | null; // the tool whose panel is open
export type Quick = 'position' | 'cash' | 'queue';

const QUICK: { id: Quick; label: string }[] = [{ id: 'position', label: 'Add position' }, { id: 'cash', label: 'Update cash' }, { id: 'queue', label: 'Queue Buy Next' }];

const Name = ({ children, value }: { children: ReactNode; value?: ReactNode }) => <span className="tb-tip"><span>{children}</span>{value && <span className="tb-val">{value}</span>}</span>;

// mounted only while the tools are open, so the quotes poll runs on the brief and savings pages only then
const LiveQuotes = () => {
  const { positions, quotes, quotesStatus, refresh } = usePortfolio();
  useLivePrices();
  const icon = useRef<HTMLSpanElement>(null);
  const price = priceStatus(quotes, quotesStatus, new Date());
  const turn = () => {
    refresh();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) icon.current?.animate([{ transform: 'none' }, { transform: 'rotate(1turn)' }], { duration: 700, easing: 'ease-in-out' }); // --dur-3
  };
  return (
    <button type="button" className="tb-tool" onClick={turn}>
      <span className="tb-ic"><span ref={icon} className="tb-spin"><Icon name="refresh" /></span><i className="tb-live" data-state={price?.state} aria-hidden="true" /></span>
      <Name value={price?.label ?? (positions.status === 'error' ? 'Not updated' : 'No prices yet')}><span className="sr">Refresh </span>Live quotes</Name>
    </button>
  );
};

export const Tools = ({ member, pop, onPop, onQuick }: { member: boolean; pop: Pop; onPop: (next: Pop) => void; onQuick: (what: Quick) => void }) => {
  const { currency, hidden, setHidden } = useCurrency();
  const { plan, buyNext } = usePortfolio();
  // a list that has not loaded, or could not, must not be written over
  const state = { position: 'ready', cash: plan.status, queue: buyNext.status };
  const panel = (id: Exclude<Pop, null>, label: string, button: ReactNode, body: ReactNode) => (
    <div className="tb-item">
      <button type="button" className="tb-tool" data-pop={id} aria-expanded={pop === id} aria-controls={`tb-${id}`} onClick={() => onPop(pop === id ? null : id)}>{button}</button>
      {pop === id && <div id={`tb-${id}`} className="tb-pop" role="group" aria-label={label}>{body}</div>}
    </div>
  );
  return (
    <>
      {member && panel('add', 'Quick add', <><span className="tb-ic"><Icon name="plus" /></span><Name>Quick add</Name></>,
        QUICK.map(({ id, label }) => <button key={id} type="button" className="tb-act" disabled={state[id] !== 'ready'} onClick={() => onQuick(id)}>{label}{state[id] === 'unavailable' && <span>{NOT_AVAILABLE}</span>}</button>))}
      {member && (
        <button type="button" className="tb-tool" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
          <span className="tb-ic"><Icon name={hidden ? 'eyeOff' : 'eye'} /></span>
          <Name value={<span aria-hidden="true">{hidden ? 'On' : 'Off'}</span>}>Hide my amounts</Name>
        </button>
      )}
      {panel('currency', 'Display currency', <><span className="tb-ic tb-ccy" aria-hidden="true">{CURRENCIES.find((c) => c.code === currency)?.symbol}</span><Name value={currency}>Currency</Name></>, <CurrencyPager />)}
      {member && <LiveQuotes />}
      {/* phones only: signed out the pill beside the tray already has it */}
      {member && <Link to="/savings" viewTransition className="tb-tool tb-savings"><span className="tb-ic"><Icon name="savings" /></span><Name>Savings calculator</Name></Link>}
    </>
  );
};
