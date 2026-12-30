// The tools inside the dock (icons in a row, their names as tooltips) or the phone tray (rows with their names): Quick add, then Hide amounts,
// Currency, Refresh quotes, with hairlines between the groups and before the close button. The one home of these controls. Signed out only
// Currency is left: the others need a portfolio. On "/" (phones only there) it also has Updates, which has no bubble of its own on a phone.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { CURRENCIES, DISPLAY_OPTIONS } from '../../lib/currency';
import { pageKey } from '../../lib/pages';
import '../../theme/updates.css';
import { priceStatus } from '../dashboard/cockpitMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { RadioGroup } from '../dashboard/RadioGroup';
import { NOT_AVAILABLE } from '../plan/planData';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { unreadUpdate } from '../updates/updatesStore';

export type Pop = 'add' | 'currency' | null; // the tool whose panel is open
export type Quick = 'position' | 'cash' | 'queue';

const QUICK: { id: Quick; label: string }[] = [{ id: 'position', label: 'Add position' }, { id: 'cash', label: 'Update cash' }, { id: 'queue', label: 'Queue Buy Next' }];

const Name = ({ children, value }: { children: ReactNode; value?: ReactNode }) => <span className="tb-tip"><span>{children}</span>{value && <span className="tb-val">{value}</span>}</span>;

// mounted only while the tools are open, so the quotes poll runs on the brief page only then
const LiveQuotes = () => {
  const { positions, quotes, quotesStatus, refresh } = usePortfolio();
  useLivePrices();
  const icon = useRef<HTMLSpanElement>(null);
  const price = priceStatus(quotes, quotesStatus, new Date());
  const turn = () => {
    refresh();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) icon.current?.animate([{ transform: 'none' }, { transform: 'rotate(1turn)' }], { duration: 360, easing: 'ease-in-out' }); // --dur-3
  };
  const failed = price?.state === 'error' || positions.status === 'error';
  return (
    <button type="button" className="tb-tool" onClick={turn}>
      <span className="tb-ic"><span ref={icon} className="tb-spin"><Icon name="refresh" /></span>{failed && <b className="tb-fail" aria-hidden="true">!</b>}</span>
      <Name value={price?.label ?? (positions.status === 'error' ? 'Not updated' : 'No prices yet')}>Refresh quotes</Name>
    </button>
  );
};

export const Tools = ({ member, pop, onPop, onQuick }: { member: boolean; pop: Pop; onPop: (next: Pop) => void; onQuick: (what: Quick) => void }) => {
  const { currency, setCurrency, hidden, setHidden } = useCurrency();
  const { plan, buyNext } = usePortfolio();
  const home = pageKey(useLocation().pathname) === '/';
  const fresh = home && unreadUpdate();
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
      {member && <i className="tb-sep" aria-hidden="true" />}
      {member && (
        <button type="button" className="tb-tool" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
          <span className="tb-ic"><Icon name={hidden ? 'eyeOff' : 'eye'} /></span>
          <Name value={<span aria-hidden="true">{hidden ? 'On' : 'Off'}</span>}>Hide amounts</Name>
        </button>
      )}
      {panel('currency', 'Display currency', <><span className="tb-ic tb-ccy" aria-hidden="true">{CURRENCIES.find((c) => c.code === currency)?.symbol}</span><Name value={currency}>Currency</Name></>, <RadioGroup label="Currency" value={currency} options={DISPLAY_OPTIONS} onChange={setCurrency} />)}
      {member && <LiveQuotes />}
      {home && (
        <Link to="/updates" viewTransition className="tb-tool">
          <span className="tb-ic"><Icon name="bell" />{fresh && <span className="upd-dot" aria-hidden="true" />}</span>
          <Name value={fresh ? 'New' : undefined}>Updates</Name>
        </Link>
      )}
      <i className="tb-sep" aria-hidden="true" />
    </>
  );
};
