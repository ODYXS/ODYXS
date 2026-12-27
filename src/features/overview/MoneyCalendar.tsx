// Overview: the next 3 to 5 dates that matter to this user: earnings of the tickers they hold or queue in Buy Next, central bank and inflation days,
// and their own monthly contribution, one line per date. Three show at first ("Show all" for the rest), and the header folds the card to the next
// date alone (remembered when the visitor allows it). A source without an answer (no earnings key on the server, no monthly amount) is simply not
// in the list.
import { useMemo, useState } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { earningsTickers } from '../newsletter/newsletterMath';
import { useEarnings } from '../newsletter/useEarnings';
import { calendarEntries, countdown, dayBadge, earningsMeta } from '../plan/calendarMath';
import type { CalendarEntry } from '../plan/calendarMath';
import { monthOf } from '../portfolio/monthLog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { TickerLink } from '../stock/TickerLink';
import { monthProgress } from '../buynext/buyNextView';
import { parisDay } from '../../lib/macroDates';
import { readPrefs, useRemember } from '../../lib/prefs';
import '../../theme/overview.css';

const DAYS = 31; // the longest window /api/earnings answers
const MAX_SYMBOLS = 40;
const DAY = 86_400_000;
const FIRST = 3; // rows before "Show all"

const Countdown = ({ days }: { days: number }) => (days > 1
  ? <span className="cal-in"><span aria-hidden="true">{countdown(days)}</span><span className="sr">in {days} days</span></span>
  : <span className="cal-in">{countdown(days)}</span>);

const Row = ({ e, name, currency }: { e: CalendarEntry; name?: string; currency?: string }) => {
  const meta = e.report ? earningsMeta(e.report, currency) : null;
  return (
    <li className="cal-row">
      <time className="cal-date" dateTime={e.date}>{dayBadge(e.date)}</time>
      <span className="cal-main">
        <span className="cal-title">
          {e.ticker ? (
            <>
              {name && <span className="cal-name" title={`${name} earnings`}>{name} earnings</span>}
              <TickerLink ticker={e.ticker} className="cal-tick" />
              {!name && <span className="cal-name">earnings</span>}
            </>
          ) : <span className="cal-name" title={e.label}>{e.label}</span>}
        </span>
        {meta && <span className="cal-meta"><span aria-hidden="true">{meta.text}</span><span className="sr">{meta.label}</span></span>}
        {e.due && <span className="cal-meta">due</span>}
      </span>
      <Countdown days={e.days} />
    </li>
  );
};

export const MoneyCalendar = ({ now, monthly, payDay }: { now: Date; monthly: number; payDay: number }) => { // monthly: the plan's amount, in the display currency
  const { positions, buyNext, monthLog } = usePortfolio();
  const { currency, convert } = useCurrency();
  const tickers = useMemo(() => [...positions.items, ...buyNext.items].map((i) => i.ticker), [positions.items, buyNext.items]);
  const us = useMemo(() => earningsTickers(tickers).us.slice(0, MAX_SYMBOLS), [tickers]); // the calendar behind it is US only
  const today = parisDay(now);
  const settled = [positions, buyNext].every((l) => l.status !== 'loading');
  const { data } = useEarnings({ scope: 'mine', symbols: us, from: today, to: new Date(Date.parse(today) + DAYS * DAY).toISOString().slice(0, 10), enabled: settled && us.length > 0 });

  const { done } = monthProgress(monthLog.rows.find((r) => r.month === monthOf(now)), monthly, currency, convert);
  const contribution = !(monthly > 0) || monthLog.status === 'loading' ? null : done ? 'logged' : 'due';
  const entries = calendarEntries({ now, earnings: data?.events ?? [], tickers, contribution, payDay });
  const { names, currencies } = useCompanyInfo(entries.flatMap((e) => (e.ticker ? [e.ticker] : [])));
  const [folded, setFolded] = useState(() => readPrefs().calFolded === true);
  const [all, setAll] = useState(false);
  useRemember('calFolded', folded);
  const next = entries[0];
  if (!next) return null;
  return (
    <section className="glass-card lg dash-card cal" aria-labelledby="cal-title">
      <h2 className="cal-h">
        <button type="button" className="cal-fold" aria-expanded={!folded} aria-controls="cal-body" onClick={() => setFolded(!folded)}>
          <span id="cal-title" className="dash-h">Your next dates</span>
          {folded && (
            <span className="cal-peek">
              <span aria-hidden="true">&middot;</span>
              <span className="cal-peek-name">{next.ticker ? `${names[next.ticker] ?? next.ticker} earnings` : next.label}</span>
              <Countdown days={next.days} />
            </span>
          )}
          <Icon name="chevronDown" />
        </button>
      </h2>
      <div id="cal-body" hidden={folded}>
        <ul id="cal-list" className="cal-list">
          {(all ? entries : entries.slice(0, FIRST)).map((e) => <Row key={`${e.date} ${e.label}`} e={e} name={e.ticker ? names[e.ticker] : undefined} currency={e.ticker ? currencies[e.ticker] : undefined} />)}
        </ul>
        {entries.length > FIRST && (
          <div className="cal-foot">
            <Pill variant="ghost" size="compact" className="cal-more" aria-expanded={all} aria-controls="cal-list" onClick={() => setAll(!all)}>
              {all ? 'Show less' : `Show all (${entries.length})`}<Icon name="chevronDown" />
            </Pill>
          </div>
        )}
      </div>
    </section>
  );
};
