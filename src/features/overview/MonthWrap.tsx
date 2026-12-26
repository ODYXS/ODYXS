// Overview: "Your month in 30 seconds", in the last 3 days of a month and the first 5 of the next. Only the parts that have their data are shown.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { monthProgress } from '../buynext/buyNextView';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useSymbolHistory } from '../dashboard/data/usePortfolioHistory';
import { SignedPct } from '../dashboard/Signed';
import { readPrefs, savePref } from '../../lib/prefs';
import type { PlanModel } from '../plan/usePlanModel';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { TickerLink } from '../stock/TickerLink';
import { monthAfter, monthName, movers, riskTrend, wrapMonth } from './wrapMath';
import '../../theme/overview.css';

// without the consent to store preferences, a closed recap stays closed until the page is reloaded
let closedMonth: string | null = null;

const Part = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

const Wrap = ({ month, model, onClose }: { month: string; model: PlanModel; onClose: () => void }) => {
  const { positions, monthLog } = usePortfolio();
  const { currency, convert, format } = useCurrency();
  const { histories } = useSymbolHistory(positions.items.map((p) => p.ticker), '3m'); // reaches back before the month, also on its follow-up days
  const { input, text, directive, loading, status } = model;

  const { logged, planned, currency: code, done } = monthProgress(monthLog.rows.find((r) => r.month === month), input.monthly, currency, convert);
  const moved = movers(positions.items, histories, month);
  const trend = riskTrend(monthLog.rows, month);
  const focus = loading || status === 'error' || (!(input.monthly > 0) && directive.buffer.state === 'unsized') ? null : text.short;
  if (logged === 0 && !moved && !trend) return null; // nothing to look back on
  return (
    <section className="glass-card lg dash-card" aria-labelledby="wrap-title">
      <div className="dash-sec-head">
        <h2 id="wrap-title" className="dash-h">Your {monthName(month)} in 30 seconds</h2>
        <button type="button" className="dash-icon" aria-label={`Close the ${monthName(month)} recap`} onClick={onClose}><Icon name="close" /></button>
      </div>
      <dl className="wrap">
        {logged > 0 && <Part name={done ? 'Put in, plan met' : 'Put in'}>{format(logged, code)}{planned !== null && <span className="dash-muted"> of {format(planned, code)}</span>}</Part>}
        {moved && <Part name={moved.worst ? 'Best mover' : 'Mover'}><TickerLink ticker={moved.best.ticker} /> <SignedPct value={moved.best.pct} /></Part>}
        {moved?.worst && <Part name="Worst mover"><TickerLink ticker={moved.worst.ticker} /> <SignedPct value={moved.worst.pct} /></Part>}
        {trend && <Part name="Risk score">{trend.from}<span aria-hidden="true"> &rarr; </span><span className="sr"> to </span>{trend.to} <span className="dash-muted">{trend.word}</span></Part>}
      </dl>
      {focus && (
        <p className="wrap-focus">
          <span className="dash-muted">Focus for {monthName(monthAfter(month))}:</span> {focus}
        </p>
      )}
    </section>
  );
};

export const MonthWrap = ({ now, model }: { now: Date; model: PlanModel }) => {
  const [closed, setClosed] = useState(() => closedMonth ?? readPrefs().wrapSeen ?? null);
  const month = wrapMonth(now);
  if (!month || month === closed) return null;
  return <Wrap month={month} model={model} onClose={() => { closedMonth = month; savePref('wrapSeen', month); setClosed(month); }} />;
};
