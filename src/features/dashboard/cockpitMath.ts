// The words of the Overview: how fresh the prices really are (status pill), what happened today in one line (daily pulse), the first sentence of
// the Risk check, and the My Plan step an address points at. Pure: no DOM, no React, no network.
import { formatPct } from '../../lib/currency';
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow, Region } from '../../lib/portfolio';
import { regionOfTicker } from '../../lib/portfolio';
import { toneOf } from './dashboardMath';
import type { QuotesStatus } from './data/useLiveQuotes';
import type { Factor } from './riskMath';

// ---- how fresh the prices are ----

// regular sessions in the market's own time. shortcut: no holiday calendar; on a holiday the quotes are from an earlier day, which reads "Last close".
const SESSION: Record<Region, { zone: string; open: number; close: number }> = {
  US: { zone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 },
  EU: { zone: 'Europe/Paris', open: 9 * 60, close: 17 * 60 + 30 },
};
const LIVE_MS = 5 * 60_000; // older than this while the market is open is a delayed price

const clockIn = (zone: string, at: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, weekend: p.weekday === 'Sat' || p.weekday === 'Sun', minutes: Number(p.hour) * 60 + Number(p.minute) };
};

export type PriceState = 'live' | 'delayed' | 'closed' | 'loading' | 'error';
export type PriceStatus = { state: PriceState; label: string; at: string | null }; // at: ISO time of the prices behind the label

// Never kinder than the data: "Live" only when every market that is open now has a price of the last few minutes. With nothing open, or only prices
// of an earlier day, it is the last close. null = there is no price to speak about.
export const priceStatus = (quotes: Record<string, Pick<Quote, 'symbol' | 'asOf'>>, status: QuotesStatus, now: Date, locale?: string): PriceStatus | null => {
  const newest: Partial<Record<Region, number>> = {};
  for (const q of Object.values(quotes)) {
    const [region, t] = [regionOfTicker(q.symbol), Date.parse(q.asOf)];
    if (region && Number.isFinite(t)) newest[region] = Math.max(newest[region] ?? 0, t);
  }
  const seen = Object.entries(newest) as [Region, number][];
  if (status === 'error') return { state: 'error', label: 'Prices unavailable', at: null };
  if (seen.length === 0) return status === 'loading' ? { state: 'loading', label: 'Updating', at: null } : null;

  const stamp = (state: PriceState, word: string, t: number): PriceStatus => {
    const at = new Date(t);
    // a source that only knows the day says midnight UTC: show the day, not a made-up time
    const time = at.toDateString() === now.toDateString() && !at.toISOString().endsWith('T00:00:00.000Z');
    return { state, label: `${word} · ${at.toLocaleString(locale, time ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })}`, at: at.toISOString() };
  };
  const trading = seen.filter(([region, t]) => {
    const { zone, open, close } = SESSION[region];
    const clock = clockIn(zone, now);
    return !clock.weekend && clock.minutes >= open && clock.minutes < close && clockIn(zone, new Date(t)).day === clock.day;
  });
  if (trading.length === 0) return stamp('closed', 'Last close', Math.max(...seen.map(([, t]) => t)));
  const oldest = Math.min(...trading.map(([, t]) => t));
  return now.getTime() - oldest <= LIVE_MS ? stamp('live', 'Live', oldest) : stamp('delayed', 'Delayed', oldest);
};

// ---- the daily pulse ----

const BIG_MOVE_PCT = 2; // a holding moves this much before it is worth a mention

export type Watched = { ticker: string; target_price?: number | null }; // target: in the ticker's own currency
export type Pulse = { change: string | null; events: string[] }; // change: the day's money, apart because a phone already shows it in the hero

// What happened today, in short parts; null when nothing did. Only prices of today count, so a weekend or an early morning never repeats the
// last session as if it were today's. A target counts on the day the price crosses it, not every day it stays under.
export const dailyPulse = (rows: PortfolioRow[], watched: Watched[], quotes: Record<string, Quote>, now: Date, format: (n: number) => string): Pulse | null => {
  const isToday = (ticker: string) => new Date(quotes[ticker]?.asOf ?? NaN).toDateString() === now.toDateString();
  const today = rows.filter((r) => !r.valuation.stale && isToday(r.position.ticker));
  const change = today.reduce((sum, { valuation: v }) => sum + (v.stale ? 0 : v.dayChange), 0);
  const moved = today.map((r) => quotes[r.position.ticker]).sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0];
  const tickers = new Set(today.map((r) => r.position.ticker)).size;
  const tone = toneOf(change);
  const reached = watched.filter(({ ticker, target_price: target }) => {
    const q = quotes[ticker];
    return isToday(ticker) && !!target && q.price <= target && q.price - q.change > target;
  });
  const pulse: Pulse = {
    change: tone === 'flat' ? null : `${tone === 'gain' ? '+' : ''}${format(change)} today`,
    events: [
      moved && Math.abs(moved.changePct) >= BIG_MOVE_PCT && `${moved.symbol}${tickers > 1 ? ' moved most,' : ''} ${formatPct(moved.changePct)}`,
      reached.length === 1 ? `${reached[0].ticker} reached your target` : reached.length > 1 && `${reached.length} watchlist stocks reached your target`,
    ].filter((s): s is string => Boolean(s)),
  };
  return pulse.change || pulse.events.length > 0 ? pulse : null;
};

// ---- the Risk check's first sentence ----

// the factors a one-line verdict is written from: the worst flag alone (alerts first, then by weight), or all of them when none is raised
export const leadFactor = (factors: Factor[]): Factor[] => {
  const worst = factors.filter((f) => f.clause !== null).sort((a, b) => Number(b.status === 'alert') - Number(a.status === 'alert') || b.weight - a.weight)[0];
  return worst ? [worst] : factors;
};

// ---- the step of My Plan an address points at (?tab=plan&focus=rule) ----

export const PLAN_STEPS = ['priority', 'rule', 'path'] as const;
export type PlanStep = (typeof PLAN_STEPS)[number];
export const planFocus = (param: string | null): PlanStep | null => PLAN_STEPS.find((s) => s === param) ?? null;
// where a Risk check alert sends its reader: the monthly rule is the step that changes the mix of the portfolio
export const ADDRESS_RISK = '?tab=plan&focus=rule';
