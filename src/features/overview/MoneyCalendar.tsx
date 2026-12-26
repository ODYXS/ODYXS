// Overview: the next 3 to 5 dates that matter to this user: earnings of the tickers they hold, watch or queue, central bank and inflation days, and
// their own monthly contribution. A source without an answer (no earnings key on the server, no monthly amount) is simply not in the list.
import { useMemo } from 'react';
import { fullDate } from '../dashboard/evolutionMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { earningsTickers } from '../newsletter/newsletterMath';
import { useEarnings } from '../newsletter/useEarnings';
import { calendarEntries } from '../plan/calendarMath';
import type { CalendarEntry } from '../plan/calendarMath';
import { monthOf } from '../portfolio/monthLog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { monthProgress } from '../buynext/buyNextView';
import { parisDay } from '../../lib/macroDates';
import { TickerLink } from '../stock/TickerLink';
import '../../theme/overview.css';

const DAYS = 31; // the longest window /api/earnings answers
const MAX_SYMBOLS = 40;
const DAY = 86_400_000;

const shortDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

const Entry = ({ e }: { e: CalendarEntry }) => (
  <li>
    <time dateTime={e.date} title={fullDate(e.date)}>{shortDate(e.date)}</time>
    <span>{e.ticker ? <><TickerLink ticker={e.ticker} /> earnings</> : e.label}</span>
    <span className="dash-muted">{inDays(e.days)}</span>
  </li>
);

export const MoneyCalendar = ({ now, monthly }: { now: Date; monthly: number }) => { // monthly: the plan's amount, in the display currency
  const { positions, watchlist, buyNext, monthLog } = usePortfolio();
  const { currency, convert } = useCurrency();
  const tickers = useMemo(() => [...positions.items, ...watchlist.items, ...buyNext.items].map((i) => i.ticker), [positions.items, watchlist.items, buyNext.items]);
  const us = useMemo(() => earningsTickers(tickers).us.slice(0, MAX_SYMBOLS), [tickers]); // the calendar behind it is US only
  const today = parisDay(now);
  const settled = [positions, watchlist, buyNext].every((l) => l.status !== 'loading');
  const { data } = useEarnings({ scope: 'mine', symbols: us, from: today, to: new Date(Date.parse(today) + DAYS * DAY).toISOString().slice(0, 10), enabled: settled && us.length > 0 });

  const { done } = monthProgress(monthLog.rows.find((r) => r.month === monthOf(now)), monthly, currency, convert);
  const contribution = !(monthly > 0) || monthLog.status === 'loading' ? null : done ? 'logged' : 'due';
  const entries = calendarEntries({ now, earnings: data?.events ?? [], tickers, contribution });
  if (entries.length === 0) return null;
  return (
    <section className="glass-card lg dash-card" aria-labelledby="cal-title">
      <h2 id="cal-title" className="dash-h">Your next dates</h2>
      <ul className="cal">{entries.map((e) => <Entry key={`${e.date} ${e.label}`} e={e} />)}</ul>
    </section>
  );
};
