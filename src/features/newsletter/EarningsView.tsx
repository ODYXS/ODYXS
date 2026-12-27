// Earnings tab as a view: scope and window controls, events grouped under day headers, and plain loading / unconfigured / empty / error states.
// The scope toggle only appears when there are US tickers to filter by; otherwise a one-line hint says how to get it. "All upcoming" can hide the
// companies without an EPS estimate (a switch, on by default, with a count so nothing disappears silently); "My tickers" always shows everything.
// Every entry is two lines at every width: company name (when the parent has `names`) with its ticker button and a time pill, then EPS and revenue
// estimates whose amounts carry the company's filing currency (`currencies`; none known yet = bare numbers, never an assumed dollar), with a dot
// on the user's own companies. Wide screens add quarter, sector and country after the ticker; actual figures appear once a company has reported.
// The long list is revealed 25 rows at a time (a company's quarters of one day share a row) and `onVisible` tells the parent which tickers are on
// screen, so names are asked per page. DaySection and EarningsEntry are also the rows of the dashboard's "Your next dates" (MoneyCalendar).
import { Fragment, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import { PopoverHelp } from '../../components/Popover';
import { TickerLink } from '../stock/TickerLink';
import { usePortfolio } from '../portfolio/PortfolioContext';
import '../../theme/cookies.css'; // the on/off switch (.cc-sw) is shared with the cookie panel
import '../../theme/earnings.css';
import type { EarningsEvent, EarningsResponse } from '../../lib/apiTypes';
import { localToday } from '../dashboard/dashboardMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { PAGE_SIZE, countryName, dayHeader, filterEstimate, mergeSameDay, quartersLabel, rowSymbols, timePill, visibleEvents } from './earningsRows';
import type { EarningsRow } from './earningsRows';
import { epsVerdict, formatEps, formatRevenue, groupByDate, revenueVerdict } from './newsletterMath';
import type { EarningsWindow, Verdict } from './newsletterMath';
import type { EarningsScope } from './useEarnings';
import type { FeedStatus } from './useBrief';

const SCOPES = [
  { value: 'mine', label: 'My tickers' },
  { value: 'market', label: 'All upcoming' },
] as const;

const WINDOWS = [
  { value: 'week', label: 'This week' },
  { value: 'two-weeks', label: 'Next 2 weeks' },
  { value: 'month', label: 'This month' },
] as const;

export type EarningsViewProps = {
  status: FeedStatus;
  data: EarningsResponse | null;
  scope: EarningsScope;
  onScope: (s: EarningsScope) => void;
  canFilterMine: boolean; // signed in with at least one US ticker
  signedIn: boolean;
  win: EarningsWindow;
  onWin: (w: EarningsWindow) => void;
  mine: ReadonlySet<string>; // the user's US holdings and watchlist, to mark their rows (Buy Next is added here)
  onRetry: () => void;
  names?: Record<string, string>;
  sectors?: Record<string, string>;
  countries?: Record<string, string>; // two-letter codes, shown as English names
  currencies?: Record<string, string>; // three-letter filing currencies: the amounts of a row are in it
  pending?: ReadonlySet<string>; // tickers whose name is still loading: a calm placeholder shows in their name slot
  onVisible?: (symbols: string[]) => void;
};

type ListProps = Pick<EarningsViewProps, 'scope' | 'mine' | 'names' | 'sectors' | 'countries' | 'currencies' | 'pending' | 'onVisible'> & { events: EarningsRow[] };

// the icon repeats what the words say, so the result never rests on colour alone
const ICONS = { beat: 'M12 19V5M6 11l6-6 6 6', miss: 'M12 5v14M6 13l6 6 6-6', inline: 'M5 9h14M5 15h14' } as const;
const Result = ({ v }: { v: Verdict }) => (
  <span className={`nl-res ${v.kind}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[v.kind]} /></svg>
    {v.label}
  </span>
);

const Fact = ({ f, label, children }: { f: string; label: string; children: ReactNode }) => (
  <div className="nl-f" data-f={f}>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

// what the dot on a row means, for the pointer and for screen readers
const LISTED = 'In your Holdings, Watchlist or Buy Next';

type EntryProps = { e: EarningsRow; name?: string; sector?: string; country?: string; currency?: string; pending: boolean; listed: boolean };

export const EarningsEntry = ({ e, name, sector, country, currency, pending, listed }: EntryProps) => {
  const parts = e.parts ?? [e];
  const quarter = quartersLabel(parts);
  const time = timePill(parts);
  const tags = [!e.parts && quarter, sector, country && countryName(country)].filter(Boolean).join(' \u00b7 ');
  // one value per quarter; in a merged row each is tagged with its quarter
  const each = (render: (p: EarningsEvent) => ReactNode): ReactNode[] =>
    parts.flatMap((p, i) => {
      const value = render(p);
      if (value === null) return [];
      return [e.parts ? <span key={i} className="nl-part">{p.quarter && <span className="nl-sub">Q{p.quarter}</span>}{value}</span> : <Fragment key={i}>{value}</Fragment>];
    });
  const eps = each((p) => (p.epsEstimate === null ? <span className="nl-none">No estimate</span> : formatEps(p.epsEstimate, currency)));
  const epsActual = each((p) =>
    p.epsActual === undefined ? null : (
      <>{formatEps(p.epsActual, currency)}{p.epsEstimate !== null && <Result v={epsVerdict(p.epsActual, p.epsEstimate, currency)} />}</>
    ));
  const rev = each((p) => (p.revenueEstimate === undefined ? null : formatRevenue(p.revenueEstimate, currency)));
  const revActual = each((p) =>
    p.revenueActual === undefined ? null : (
      <>{formatRevenue(p.revenueActual, currency)}{p.revenueEstimate !== undefined && <Result v={revenueVerdict(p.revenueActual, p.revenueEstimate, currency)} />}</>
    ));
  const missing = <>&mdash;<span className="sr">not available</span></>;
  return (
    <li className="nl-erow">
      <div className="nl-r1">
        <span className="nl-id">
          {name ? <b className="nl-name" title={name}>{name}</b> : pending && <i className="dash-bone dash-bone-sm" aria-hidden="true" />}
          <TickerLink ticker={e.symbol} />
          {e.parts && quarter && <span className="nl-quarter">{quarter}</span>}
          {tags && <span className="dash-muted nl-tags">{tags}</span>}
        </span>
        <span className="nl-when" title={time.label}><span aria-hidden="true">{time.text}</span><span className="sr">{time.label}</span></span>
      </div>
      <div className="nl-r2">
        <dl className="nl-facts">
          <Fact f="eps" label="EPS Est">{eps}</Fact>
          <Fact f="rev" label="Rev Est">{rev.length > 0 ? rev : missing}</Fact>
          {epsActual.length > 0 && <Fact f="eps-actual" label="EPS actual">{epsActual}</Fact>}
          {revActual.length > 0 && <Fact f="rev-actual" label="Rev actual">{revActual}</Fact>}
        </dl>
        {listed && <span className="nl-dot" title={LISTED}><span className="sr">{LISTED}</span></span>}
      </div>
    </li>
  );
};

// one day: its header ("Mon \u00b7 28 Dec"), a short note on the right, and the entries under hairlines
export const DaySection = ({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) => (
  <section className="nl-day" aria-labelledby={id}>
    <div className="nl-day-top">
      <h3 id={id} className="nl-day-h">{title}</h3>
      {note && <span className="dash-muted nl-day-n">{note}</span>}
    </div>
    <ul className="nl-erows">{children}</ul>
  </section>
);

// Remounted (key) whenever the data, scope or filter changes, so the revealed pages start over at one.
const EarningsList = ({ events, scope, mine, names = {}, sectors = {}, countries = {}, currencies = {}, pending, onVisible }: ListProps) => {
  const [pages, setPages] = useState(1);
  const today = useMemo(() => localToday(), []);
  const { shown, hidden } = useMemo(() => visibleEvents(events, scope, pages), [events, scope, pages]);
  const groups = useMemo(() => groupByDate(shown), [shown]);
  const totals = useMemo(() => new Map(groupByDate(events).map((g) => [g.date, g.events.length])), [events]); // a day's full count, even when only part of it is revealed
  const symbols = useMemo(() => rowSymbols(shown), [shown]);
  useLayoutEffect(() => onVisible?.(symbols), [symbols, onVisible]); // before paint, so the name placeholders show from the first frame

  return (
    <>
      {groups.map((g) => {
        const n = totals.get(g.date) ?? g.events.length;
        return (
          <DaySection key={g.date || 'unknown'} id={`nl-day-${g.date || 'unknown'}`} title={g.date ? dayHeader(g.date, today) : 'Date unknown'} note={`${n} ${n === 1 ? 'report' : 'reports'}`}>
            {g.events.map((e, i) => (
              <EarningsEntry key={`${e.symbol}-${i}`} e={e} name={names[e.symbol]} sector={sectors[e.symbol]} country={countries[e.symbol]} currency={currencies[e.symbol]} pending={!!pending?.has(e.symbol)} listed={mine.has(e.symbol)} />
            ))}
          </DaySection>
        );
      })}
      {hidden > 0 && (
        <div className="nl-more">
          <span className="dash-muted" role="status">Showing {shown.length} of {shown.length + hidden}</span>
          <Pill variant="ghost" size="compact" onClick={() => setPages((n) => n + 1)}>Show {Math.min(PAGE_SIZE, hidden)} more</Pill>
        </div>
      )}
    </>
  );
};

const Help = () => (
  <PopoverHelp label="How to read the earnings calendar" title="How to read this">
    <ul className="nl-help">
      <li><b>EPS</b> is earnings per share: the company&apos;s profit divided by its number of shares.</li>
      <li>An <b>estimate</b> is the average guess of the analysts who follow the company, made before it reports.</li>
      <li>The numbers are <b>adjusted</b> (non-GAAP): they leave out one-off items, so they can differ from the headline profit you read in the news.</li>
      <li><b>BMO</b> (before market open), <b>AMC</b> (after market close) and <b>DMH</b> (during market hours) say when in the trading day the company publishes.</li>
      <li><b>TBD</b> means the company has not announced the time of day yet.</li>
      <li>A <b>dot</b> marks a company in your Holdings, Watchlist or Buy Next.</li>
      <li>A minus sign in front of EPS means a loss.</li>
      <li>The calendar covers US-listed companies only.</li>
      <li>On wide screens each row also gives the quarter, the sector and the country of the headquarters.</li>
      <li>Amounts are in the currency the company reports in (some foreign companies report in their own currency).</li>
      <li><b>No estimate</b> means few or no analysts follow the company, which is common for small companies.</li>
      <li><b>Beat</b> means the real number came in above the estimate and <b>Missed</b> below it. Beating the estimate often, but not always, moves the share price up.</li>
    </ul>
    <p className="po-note">Informational only. Not financial advice.</p>
  </PopoverHelp>
);

export const EarningsView = ({ status, data, scope, onScope, canFilterMine, signedIn, win, onWin, mine, onRetry, names, sectors, countries, currencies, pending, onVisible }: EarningsViewProps) => {
  const [only, setOnly] = useState(true); // not saved: it starts on every visit
  const { buyNext } = usePortfolio();
  const owned = useMemo(() => new Set([...mine, ...buyNext.items.map((i) => i.ticker.toUpperCase())]), [mine, buyNext.items]);
  const rows = useMemo(() => mergeSameDay(data?.events ?? []), [data]);
  const empty = rows.length === 0;
  const filtering = scope === 'market' && only;
  const { listed, skipped } = useMemo(() => filterEstimate(rows, filtering), [rows, filtering]);

  return (
    <section className="glass-card lg dash-card" aria-labelledby="nl-earn-title">
      <div className="nl-title-row">
        <h2 id="nl-earn-title" className="dash-h">Earnings calendar</h2>
        <Help />
      </div>
      <p className="dash-muted nl-notes">
        {canFilterMine ? 'When US companies report, and what analysts expect.' : (
          <>US results dates. <Link to="/dashboard" viewTransition>{signedIn ? 'Add US tickers' : 'Sign in'}</Link> to see only yours.</>
        )}
      </p>

      <div className="nl-controls">
        {canFilterMine && <RadioGroup label="Which companies" value={scope} options={SCOPES} onChange={onScope} />}
        <RadioGroup label="Date window" value={win} options={WINDOWS} onChange={onWin} />
      </div>

      {scope === 'market' && status === 'ready' && data?.status === 'ok' && !empty && (
        <div className="nl-filter">
          <button id="nl-only-est" type="button" role="switch" className="cc-sw" aria-checked={only} onClick={() => setOnly(!only)}><i aria-hidden="true" /></button>
          <label htmlFor="nl-only-est">Only companies with an estimate</label>
          <span className="dash-muted nl-hidden" role="status">{filtering && skipped > 0 ? `${skipped} hidden without an estimate` : ''}</span>
        </div>
      )}
      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading earnings"><i /><i /><i /></div>}
      {status === 'error' && (
        <div className="dash-empty">
          <p role="alert">The earnings calendar is unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
        </div>
      )}
      {status === 'ready' && data?.status === 'unconfigured' && (
        <p className="dash-note" role="status">Earnings dates need a market data key. They will appear here once it is connected.</p>
      )}
      {status === 'ready' && data?.status === 'ok' && empty && <p className="dash-empty-line">No earnings in this window.</p>}
      {status === 'ready' && data?.status === 'ok' && !empty && listed.length === 0 && (
        <p className="dash-empty-line">No company in this window has an estimate yet. Turn the filter off to see all {skipped}.</p>
      )}
      {status === 'ready' && data?.status === 'ok' && listed.length > 0 && (
        <EarningsList key={`${scope}|${filtering}|${data.from}|${data.to}|${data.asOf}`} events={listed} scope={scope} mine={owned} names={names} sectors={sectors} countries={countries} currencies={currencies} pending={pending} onVisible={onVisible} />
      )}
    </section>
  );
};
