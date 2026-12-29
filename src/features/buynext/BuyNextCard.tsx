// My Plan: the Buy Next queue, in the order the user plans to buy. One calm row per idea (rank, ticker, planned amount, the change that matters most);
// opening it shows what the purchase would change, worked out here at once, then the optional AI check and the two ways out: bought, or dropped.
// Once migration 0009 has run, a row moves by its drag handle (only the handle drags, so the page still scrolls by touch) or by its two arrows.
// The changes add up in queue order: each row starts from what the rows above it leave. QueueImpact is the whole queue's risk score in one line.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import type { BuyNextItem, PortfolioRow } from '../../lib/portfolio';
import '../../theme/buynext.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useNames } from '../dashboard/data/useNames';
import type { Evolution } from '../dashboard/data/usePortfolioHistory';
import type { Kind } from '../dashboard/riskMath';
import { simulateQueue } from '../plan/buyNextMath';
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

// every queued idea with what it would change, after the ones above it. An idea without an amount or a live price is left out of the chain.
const useQueue = ({ model: { input }, rows, kinds, evo, ready }: BuyNextCardProps) => {
  const { buyNext, quotes, quotesStatus } = usePortfolio();
  const { currency, convert } = useCurrency();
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
  const waiting = !ready || quotesStatus === 'idle' || quotesStatus === 'loading';
  const queue = buyNext.items.map((item) => {
    const { ticker, region } = item;
    const amount = plannedAmount(item, input.monthly, currency, convert);
    const kind = quotes[ticker]?.type ?? kinds[ticker] ?? null;
    const traded = quotes[ticker]?.currency ?? (region === 'US' ? 'USD' : 'EUR');
    const skipped = amount === null ? (item.amount === null ? 'No amount planned' : 'No exchange rate for its amount') : !waiting && !quotes[ticker] ? 'No live price' : null;
    const buy = !waiting && skipped === null && amount !== null ? { ticker, region, kind, amount, currency: traded } : null;
    return { item, amount, kind, traded, skipped, buy };
  });
  const sims = simulateQueue(portfolio, queue.map((q) => q.buy));
  return queue.map((q, i) => ({ ...q, sim: sims[i] }));
};

export const QueueImpact = (props: BuyNextCardProps) => {
  const queue = useQueue(props);
  const sims = queue.flatMap((q) => (q.sim ? [q.sim] : []));
  const from = sims[0]?.before.score;
  const to = sims[sims.length - 1]?.after.score;
  if (from == null || to == null) return null;
  const left = queue.length - sims.length;
  return (
    <p className="pl-line">
      After Buy Next queue: Risk <b>{from}<span aria-hidden="true"> &rarr; </span><span className="sr"> to </span>{to}</b>
      {left > 0 && <span className="dash-muted"> ({left} not counted: no amount or price)</span>}
    </p>
  );
};

export const BuyNextCard = (props: BuyNextCardProps) => {
  const { model } = props;
  const { buyNext } = usePortfolio();
  const { format } = useCurrency();
  const queue = useQueue(props);
  const { items, status } = buyNext;
  const { input } = model;
  const names = useNames(items.map((i) => i.ticker));
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null); // the ticker of the opened idea
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const say = (text: string, bad = false) => setSaid({ text, bad });
  const markBought = useMarkBought(say);

  // the column is there only once rows read back carry it
  const sortable = items.length > 1 && items.every((i) => i.position !== undefined);
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null); // to: the place it would take
  const saving = useRef(false);
  const moving = useRef<{ id: string; step: number } | null>(null); // the arrow that was pressed

  // React moves the row in the page, which drops the focus: give it back to the same arrow
  useLayoutEffect(() => {
    const m = moving.current;
    const at = document.activeElement;
    if (m && (at === document.body || list.current?.contains(at))) list.current?.querySelector<HTMLElement>(`[data-id="${m.id}"] [data-step="${m.step}"]`)?.focus({ preventScroll: true });
  }, [items]);

  // the order changed (arrows, drag, a drop from the queue, a save that failed): each row glides from where it was (FLIP, transform only).
  // Read after every commit, so a row that opens above keeps the places current
  const places = useRef<{ order: string; top: Map<string, number> }>({ order: '', top: new Map() });
  useLayoutEffect(() => {
    const lines = [...(list.current?.children ?? [])] as HTMLElement[];
    const order = lines.map((li) => li.dataset.id).join();
    const { order: before, top } = places.current;
    const glide = order !== before && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = glide ? getComputedStyle(document.documentElement) : null;
    const next = new Map<string, number>();
    for (const li of lines) {
      const id = li.dataset.id!;
      const was = top.get(id);
      next.set(id, li.offsetTop);
      if (css && was !== undefined && was !== li.offsetTop) li.animate([{ transform: `translateY(${was - li.offsetTop}px)` }, { transform: 'none' }], { duration: parseFloat(css.getPropertyValue('--dur-2')) * 1000, easing: css.getPropertyValue('--ease').trim() });
    }
    places.current = { order, top: next };
  });

  const move = async (item: BuyNextItem, to: number) => {
    const ids = items.map((i) => i.id);
    const from = ids.indexOf(item.id);
    if (saving.current || to === from || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    saving.current = true;
    say(`${item.ticker} is now number ${to + 1} of ${ids.length}.`);
    const result = await buyNext.reorder(ids);
    saving.current = false;
    if (!result.ok) say(`${result.message} The old order is back.`, true);
  };

  // where the pointer is among the other rows
  const placeAt = (y: number, id: string) =>
    [...(list.current?.children ?? [])].filter((li) => {
      const box = li.getBoundingClientRect();
      return (li as HTMLElement).dataset.id !== id && box.top + box.height / 2 < y;
    }).length;
  // shortcut: no auto-scroll while dragging, add it if queues grow past a screen (the arrows cover it today)
  const grip = (item: BuyNextItem, index: number) => ({
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => {
      if (e.button) return;
      e.preventDefault(); // no text selection while dragging
      e.currentTarget.setPointerCapture(e.pointerId);
      moving.current = null;
      setDrag({ id: item.id, to: index });
    },
    onPointerMove: (e: PointerEvent) => { if (drag) setDrag({ id: item.id, to: placeAt(e.clientY, item.id) }); },
    onPointerUp: (e: PointerEvent) => {
      if (drag) void move(item, placeAt(e.clientY, item.id));
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
  });

  const drop = async (item: BuyNextItem) => {
    moving.current = null;
    const result = await buyNext.remove(item.id);
    say(result.ok ? `${item.ticker} dropped from your queue.` : result.message, !result.ok);
  };

  const row = ({ item, amount, kind, traded, skipped, sim }: (typeof queue)[number], index: number) => {
    const { ticker, region } = item;
    const above = queue.slice(0, index).filter((q) => q.sim);
    const changes = sim && changesOf(sim, ticker, region, traded);
    const lead = changes && leadChange(changes);
    const on = open === ticker;
    const id = `bn-${item.id}`;
    const from = drag ? items.findIndex((i) => i.id === drag.id) : -1;
    const mark = !drag ? undefined : drag.id === item.id ? 'dragging' : drag.to === index && drag.to !== from ? (drag.to < from ? 'drop-above' : 'drop-below') : undefined;
    const arrow = (step: -1 | 1, word: 'up' | 'down', end: boolean) => (
      <button type="button" className={`bn-arrow ${word}`} data-step={step} aria-label={`Move ${ticker} ${word}`} aria-disabled={end || undefined}
        onClick={() => { moving.current = { id: item.id, step }; void move(item, index + step); }}>
        <Icon name="chevronDown" />
      </button>
    );
    // the whole row opens its details; its own buttons keep their own job
    const toggle = (e: MouseEvent) => {
      if (!(e.target as Element).closest('button, .bn-grip')) setOpen(on ? null : ticker);
    };
    return (
      <li key={item.id} data-id={item.id} className={mark}>
        <div className="bn-row" onClick={toggle}>
          {sortable && <span className="bn-grip" aria-hidden="true" title="Drag to reorder" {...grip(item, index)}><Icon name="grip" /></span>}
          <span className="bn-rank" aria-hidden="true">{index + 1}</span>
          <div className="bn-who">
            <p className="bn-id"><TickerLink ticker={ticker} />{index === 0 && <span className="dash-badge bn-next">Next up</span>}<span className="wl-name">{names[ticker]}</span></p>
            <p className="bn-lead">{lead ? <>{lead.label} <FromTo change={lead} /></> : skipped ? `${skipped}: not counted` : <i className="dash-bone" role="status" aria-label="Working out the change" />}</p>
          </div>
          <b className="bn-amount">{amount === null ? NA : format(amount)}</b>
          {sortable && <div className="bn-move">{arrow(-1, 'up', index === 0)}{arrow(1, 'down', index === items.length - 1)}</div>}
          <button type="button" className={`hold-more${on ? ' open' : ''}`} aria-expanded={on} aria-controls={id} aria-label={`Details of ${ticker}`} onClick={() => setOpen(on ? null : ticker)}><Icon name="chevronRight" /></button>
        </div>
        <div id={id} className="bn-more" hidden={!on}>
          {skipped && <p className="dash-muted">{amount === null && item.amount === null ? 'Enter a monthly amount in your plan to see what this would change.' : `${skipped}.`} It is not counted in the running total.</p>}
          {changes && sim && (
            <>
              <dl className="bn-changes">
                {Object.values(changes).map((c) => <div key={c.label}><dt>{c.label}</dt><dd><FromTo change={c} /></dd></div>)}
              </dl>
              <p className="dash-note-sm">
                At today's prices, paid from your recorded cash{above.length > 0 && ', after the ideas counted above'}.{!sim.buffer && ' Add your cash and essentials for the safety buffer.'}{sim.unpriced.length > 0 && ` Left out for lack of a price: ${sim.unpriced.join(', ')}.`}
              </p>
              {/* an answer is about one chain of buys: reorder, drop or change one and it starts over */}
              <StressCheck key={[...above, { item, amount }].map((q) => `${q.item.ticker}:${q.amount}`).join()} idea={{ ticker, kind, sim, corePct: CORE_PCT[model.input.risk], comfort: model.input.risk }} />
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
        <AddIdea monthly={input.monthly} autoFocus onDone={(added) => {
          setAdding(false);
          if (added) { setOpen(added); say(`${added} added.`); }
        }} />
      )}
      {status === 'loading' && <div className="dash-skel-list" role="status" aria-label="Loading your queue"><i /><i /></div>}
      {status === 'unavailable' && <p className="dash-empty-line">{NOT_AVAILABLE}</p>}
      {status === 'error' && <p className="dash-err" role="alert">Could not load your queue. Reload the page to try again.</p>}
      {status === 'ready' && items.length === 0 && !adding && <p className="dash-empty-line">See what a purchase would change before you make it.</p>}
      {status === 'ready' && items.length > 0 && <ol className="bn-list" ref={list}>{queue.map(row)}</ol>}
      <p className={`bn-said ${said?.bad ? 'dash-err' : 'dash-muted'}`} role="status">{said?.text}</p>
    </section>
  );
};
