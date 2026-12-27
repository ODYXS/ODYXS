// What is useful on a day without stories: the next results of the reader's own tickers. The last brief's time is printed by BriefView.
// QuietEarnings asks /api/earnings only when it is mounted, which is only on a quiet day.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { EarningsEvent } from '../../lib/apiTypes';
import { localToday } from '../dashboard/dashboardMath';
import { TickerLink } from '../stock/TickerLink';
import '../../theme/earnings.css';
import { timePill } from './earningsRows';
import { earningsTickers, formatDay, nextReports } from './newsletterMath';
import type { FeedStatus } from './useBrief';
import { useEarnings } from './useEarnings';

const DAYS = 31; // the longest window the server answers
const MAX_SYMBOLS = 40;

export const NextEarnings = ({ status, events }: { status: FeedStatus | 'unconfigured'; events: readonly EarningsEvent[] }) => {
  const today = localToday();
  const next = nextReports(events, today);
  return (
    <section className="bf-next" aria-labelledby="bf-next-h">
      <h3 id="bf-next-h" className="bf-h">Your next earnings</h3>
      {status === 'loading' ? <i className="dash-bone" role="status" aria-label="Loading earnings dates" />
        : status === 'error' ? <p className="dash-empty-line">Earnings dates are unavailable right now.</p>
        : status === 'unconfigured' ? <p className="dash-empty-line">Earnings dates are not available yet.</p>
        : next.length === 0 ? <p className="dash-empty-line">None of your US tickers reports in the next {DAYS} days.</p>
        : (
          <ul>
            {next.map((e) => {
              const time = timePill([e]);
              return (
                <li key={e.symbol}>
                  <TickerLink ticker={e.symbol} />
                  <span>{formatDay(e.date, today)}</span>
                  <span className="nl-when" title={time.label}><span aria-hidden="true">{time.text}</span><span className="sr">{time.label}</span></span>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
};

const Live = ({ symbols }: { symbols: string[] }) => {
  const range = useMemo(() => {
    const now = new Date();
    return { from: localToday(now), to: localToday(new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS)) };
  }, []);
  const { status, data } = useEarnings({ scope: 'mine', symbols, ...range });
  return <NextEarnings status={status === 'ready' && data?.status === 'unconfigured' ? 'unconfigured' : status} events={data?.events ?? []} />;
};

export const QuietEarnings = ({ signedIn, ready, tickers }: { signedIn: boolean; ready: boolean; tickers: readonly string[] }) => {
  const us = useMemo(() => earningsTickers([...tickers]).us.slice(0, MAX_SYMBOLS), [tickers]);
  if (!signedIn) return <p className="dash-muted nl-hint"><Link to="/dashboard" viewTransition>Sign in and add tickers</Link> to see their next earnings here.</p>;
  if (!ready) return <NextEarnings status="loading" events={[]} />;
  if (us.length === 0) return <p className="dash-muted nl-hint"><Link to="/dashboard" viewTransition>Add US tickers</Link> to see their next earnings here.</p>;
  return <Live symbols={us} />;
};
