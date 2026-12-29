// Holdings: one calm line per ticker (a table from 700px up, a two-line list below), with its lots, buy prices, fees and notes behind "Details",
// where edit, delete and "Add a lot" live too. The ticker opens the Stock Deep-Dive. Which details are open lives in this component only.
// The company name sits under each ticker once /api/names has answered; until then (or when Yahoo does not know it) the ticker stands alone.
// The price is in the display currency with the ticker's own under it, like the watchlist; export lives in the account sheet.
// NoPositions is the one card shown instead of everything while nothing has been added yet.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import type { Quote } from '../../lib/apiTypes';
import { MASKED } from '../../lib/currency';
import type { PortfolioRow, Position, PositionInput, Valuation } from '../../lib/portfolio';
import '../../theme/quickactions.css';
import { shownPrice } from '../stock/stockMath';
import { TickerLink } from '../stock/TickerLink';
import { safeMoney } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { useNames } from './data/useNames';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { DeleteDialog, PositionDialog } from './PositionDialogs';
import { formatBuyDate, groupPositions } from './positionGroups';
import type { PositionGroup } from './positionGroups';
import { SignedMoney, SignedPct } from './Signed';
import { usePositionDialog } from './usePositionDialog';

type PositionsSectionProps = {
  rows: PortfolioRow[];
  quotes: Record<string, Quote>;
  status: RowsStatus;
  error: string | null;
  extras: boolean | null; // for the edit dialog
  onUpdate: (id: string, input: PositionInput) => Promise<MutationResult>;
  onRemove: (id: string) => Promise<MutationResult>;
  cash?: ReactNode; // the cash chip, beside "Add position"
};

type Open = { kind: 'edit' | 'delete'; position: Position; opener: HTMLElement };

const STALE_NOTE = { 'no-quote': 'No live price yet', 'no-rate': 'No exchange rate', 'currency-mismatch': 'Quote in another currency' } as const;

const NA = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;

export const NoPositions = ({ onAdd, children }: { onAdd: (e: MouseEvent) => void; children?: ReactNode }) => (
  <section className="glass-card lg dash-card dash-none" aria-label="No positions yet">
    <p>No positions yet. Add your first holding to see composition and region breakdown.</p>
    <Pill variant="primary" onClick={onAdd}>+ Add position</Pill>
    {children}
  </section>
);

export const PositionsSection = ({ rows, quotes, status, error, extras, onUpdate, onRemove, cash }: PositionsSectionProps) => {
  const { format, hidden, convert, currency } = useCurrency();
  const positionDialog = usePositionDialog();
  const qty = (n: number) => (hidden ? MASKED : new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(n));
  const names = useNames(status === 'ready' ? rows.map((r) => r.position.ticker) : []);
  const groups = useMemo(() => groupPositions(rows, quotes, names), [rows, quotes, names]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set()); // keys of the groups whose details are open
  const [open, setOpen] = useState<Open | null>(null);
  const refocus = useRef<string | null>(null); // id of the lot that takes the keyboard after a delete

  // after a delete the opener is gone: the next lot (or the one before it) takes the keyboard. Runs after the dialog has put focus back on <main>.
  useEffect(() => {
    if (open || !refocus.current) return;
    const id = refocus.current;
    refocus.current = null;
    [...document.querySelectorAll<HTMLElement>(`[data-edit="${id}"]`)].find((el) => el.offsetParent !== null)?.focus();
  });

  const toggle = (key: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const launch = (kind: Open['kind'], position: Position) => (e: MouseEvent<HTMLElement>) => setOpen({ kind, position, opener: e.currentTarget });
  const close = () => setOpen(null);

  const remove = async (p: Position) => {
    const lots = groups.find((g) => g.lots.some((r) => r.position.id === p.id))?.lots ?? [];
    const at = lots.findIndex((r) => r.position.id === p.id);
    const next = lots.length > 1 ? (lots[at + 1] ?? lots[at - 1]) : undefined;
    const result = await onRemove(p.id);
    if (result.ok && next) refocus.current = next.position.id;
    return result;
  };

  const dialog = () => {
    if (!open) return null;
    const { kind, position: p, opener } = open;
    if (kind === 'edit') return <PositionDialog position={p} opener={opener} extras={extras} onSubmit={(input) => onUpdate(p.id, input)} onClose={close} />;
    return <DeleteDialog position={p} opener={opener} onConfirm={() => remove(p)} onClose={close} />;
  };

  // without a rate it stays in the ticker's own currency, with that currency's symbol
  const priceOf = (q: Quote) => {
    const p = shownPrice(q.price, q.currency, currency, convert);
    return <>{p.text}{p.native && <span className="hold-native">{p.native}</span>}</>;
  };

  const figures = (g: PositionGroup) => {
    const v: Valuation = g.valuation;
    return {
      price: g.quote ? priceOf(g.quote) : NA,
      value: v.stale ? NA : format(v.marketValue),
      pct: v.stale || v.gainPct === null ? NA : <SignedPct value={v.gainPct} />,
      gain: v.stale ? NA : <SignedMoney amount={v.gain} />,
    };
  };

  const who = (g: PositionGroup) => (
    <>
      <TickerLink ticker={g.ticker} className="hold-tick" />
      <span className="dash-note-sm dash-name">
        {g.valuation.stale ? STALE_NOTE[g.valuation.reason] : g.name ?? (g.region === 'EU' ? 'Europe' : 'US')}
        {g.lots.length > 1 && ` · ${g.lots.length} lots`}
      </span>
    </>
  );

  const more = (g: PositionGroup, controls: string) => {
    const isOpen = expanded.has(g.key);
    return (
      <button type="button" className={`hold-more${isOpen ? ' open' : ''}`} aria-expanded={isOpen} aria-controls={controls} onClick={() => toggle(g.key)}>
        <span className="hold-more-t">Details<span className="sr"> of {g.ticker}</span></span>
        <Icon name="chevronRight" />
      </button>
    );
  };

  // what is behind "Details": the figures left out of the line, then each lot with its own buttons
  const details = (g: PositionGroup, id: string) => (
    <div className="hold-details" id={id}>
      {g.lots.length > 1 && <p className="dash-note-sm">{qty(g.quantity)} shares, average buy price {safeMoney(format, g.avgBuyPrice, g.currency)}</p>}
      <ul aria-label={`Lots of ${g.ticker}`}>
        {g.lots.map(({ position: p, valuation: v }) => (
          <li key={p.id}>
            <div>
              <p><span className="sr">{p.ticker} lot. </span>Bought {formatBuyDate(p.buy_date)}</p>
              <p className="dash-note-sm">
                {qty(p.quantity)} at {safeMoney(format, p.buy_price, p.currency)}
                {(p.fees ?? 0) > 0 && ` + ${safeMoney(format, p.fees ?? 0, p.currency)} fees`}
              </p>
              {p.note && <p className="hold-note">{p.note}</p>}
            </div>
            <span className="hold-lot-gain">{v.stale ? NA : <SignedMoney amount={v.gain} />}</span>
            <span className="dash-row-actions">
              <button className="dash-icon" type="button" aria-label={`Edit ${p.ticker} lot bought ${formatBuyDate(p.buy_date)}`} data-edit={p.id} onClick={launch('edit', p)}><Icon name="pencil" /></button>
              <button className="dash-icon" type="button" aria-label={`Delete ${p.ticker} lot bought ${formatBuyDate(p.buy_date)}`} onClick={launch('delete', p)}><Icon name="trash" /></button>
            </span>
          </li>
        ))}
      </ul>
      <Pill variant="ghost" size="compact" className="pill-flush" onClick={(e) => positionDialog.open({ ticker: g.ticker, region: g.region, opener: e.currentTarget as HTMLElement })}>+ Add a lot<span className="sr"> to {g.ticker}</span></Pill>
    </div>
  );

  return (
    <section className="glass-card lg dash-card" aria-labelledby="positions-title">
      <div className="dash-sec-head">
        <h2 id="positions-title" className="dash-h">Positions</h2>
        <div className="dash-sec-acts positions-acts">
          {status === 'ready' && <Pill size="compact" className="dash-add" aria-haspopup="dialog" onClick={(e) => positionDialog.open({ opener: e.currentTarget as HTMLElement })}><Icon name="plus" /><span>Add position</span></Pill>}
          {cash}
        </div>
      </div>

      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading positions"><i /><i /><i /></div>}
      {status === 'error' && <p className="dash-err" role="alert">{error ?? 'Could not load your positions.'}</p>}

      {status === 'ready' && (
        <>
          <div className="dash-tablewrap" role="region" aria-label="Positions table" tabIndex={0}>
            <table className="dash-table">
              <thead>
                <tr>
                  <th scope="col">Holding</th>
                  <th scope="col" className="num">Quantity</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col" className="num">Gain</th>
                  <th scope="col" className="num">Gain %</th>
                  <th scope="col"><span className="sr">Details</span></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const f = figures(g);
                  const id = `lots-t-${g.key}`;
                  return (
                    <Fragment key={g.key}>
                      <tr>
                        <th scope="row">{who(g)}</th>
                        <td className="num">{qty(g.quantity)}</td>
                        <td className="num">{f.price}</td>
                        <td className="num"><b>{f.value}</b></td>
                        <td className="num">{f.gain}</td>
                        <td className="num">{f.pct}</td>
                        <td className="num">{more(g, id)}</td>
                      </tr>
                      {expanded.has(g.key) && <tr className="hold-open"><td colSpan={7}>{details(g, id)}</td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="dash-cards hold-list" aria-label="Positions">
            {groups.map((g) => {
              const f = figures(g);
              const id = `lots-c-${g.key}`;
              return (
                <li key={g.key}>
                  <div className="hold-row">
                    <span className="hold-who">{who(g)}</span>
                    <span className="hold-fig"><b>{f.value}</b>{f.pct}</span>
                    {more(g, id)}
                  </div>
                  {expanded.has(g.key) && details(g, id)}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {dialog()}
    </section>
  );
};
