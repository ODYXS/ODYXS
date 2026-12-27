// Overview: the next 3 to 5 dates that matter to this user: earnings of the tickers they hold or queue in Buy Next, central bank and inflation days,
// and their own monthly contribution, grouped under day headers with the same entries as the Earnings tab. A source without an answer (no
// earnings key on the server, no monthly amount) is simply not in the list.
import { useMemo } from 'react';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { DaySection, EarningsEntry } from '../newsletter/EarningsView';
import { dayHeader } from '../newsletter/earningsRows';
import { earningsTickers } from '../newsletter/newsletterMath';
import { useEarnings } from '../newsletter/useEarnings';
import { calendarEntries } from '../plan/calendarMath';
import { monthOf } from '../portfolio/monthLog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { monthProgress } from '../buynext/buyNextView';
import { parisDay } from '../../lib/macroDates';
import '../../theme/overview.css';

const DAYS = 31; // the longest window /api/earnings answers
const MAX_SYMBOLS = 40;
const DAY = 86_400_000;

const inDays = (n: number) => (n > 1 ? `in ${n} days` : undefined); // today and tomorrow are already in the header

export const MoneyCalendar = ({ now, monthly }: { now: Date; monthly: number }) => { // monthly: the plan's amount, in the display currency
  const { positions, buyNext, monthLog } = usePortfolio();
  const { currency, convert } = useCurrency();
  const tickers = useMemo(() => [...positions.items, ...buyNext.items].map((i) => i.ticker), [positions.items, buyNext.items]);
  const us = useMemo(() => earningsTickers(tickers).us.slice(0, MAX_SYMBOLS), [tickers]); // the calendar behind it is US only
  const today = parisDay(now);
  const settled = [positions, buyNext].every((l) => l.status !== 'loading');
  const { data } = useEarnings({ scope: 'mine', symbols: us, from: today, to: new Date(Date.parse(today) + DAYS * DAY).toISOString().slice(0, 10), enabled: settled && us.length > 0 });

  const { done } = monthProgress(monthLog.rows.find((r) => r.month === monthOf(now)), monthly, currency, convert);
  const contribution = !(monthly > 0) || monthLog.status === 'loading' ? null : done ? 'logged' : 'due';
  const entries = calendarEntries({ now, earnings: data?.events ?? [], tickers, contribution });
  const { names, currencies, pending } = useCompanyInfo(entries.flatMap((e) => (e.ticker ? [e.ticker] : [])));
  if (entries.length === 0) return null;
  return (
    <section className="glass-card lg dash-card" aria-labelledby="cal-title">
      <h2 id="cal-title" className="dash-h">Your next dates</h2>
      {[...new Set(entries.map((e) => e.date))].map((date) => {
        const day = entries.filter((e) => e.date === date);
        return (
          <DaySection key={date} id={`cal-day-${date}`} title={dayHeader(date, today)} note={inDays(day[0]!.days)}>
            {day.map((e) => (e.report
              ? <EarningsEntry key={e.label} e={e.report} name={names[e.report.symbol]} currency={currencies[e.report.symbol]} pending={pending.has(e.report.symbol)} listed />
              : <li key={e.label} className="nl-erow"><span className="nl-event">{e.label}</span></li>))}
          </DaySection>
        );
      })}
    </section>
  );
};
