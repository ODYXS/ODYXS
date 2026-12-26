// The Overview's words: the price pill never says more than the quotes do, the pulse only speaks on a day something happened, the risk verdict is one
// clause, and ?focus= only names real steps.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import type { PortfolioRow } from '../src/lib/portfolio';
import { ADDRESS_RISK, dailyPulse, leadFactor, planFocus, priceStatus } from '../src/features/dashboard/cockpitMath';
import type { Factor } from '../src/features/dashboard/riskMath';

const OPEN = new Date('2026-12-23T15:45:00Z'); // a Wednesday, New York and Paris both trading
const quote = (symbol: string, asOf: string, changePct = 0, price = 100): Quote => ({ symbol, price, change: (price * changePct) / (100 + changePct), changePct, currency: 'USD', asOf, source: 't' }) as Quote;
const label = (asOf: Record<string, string>, now = OPEN) => priceStatus(Object.fromEntries(Object.entries(asOf).map(([s, t]) => [s, { symbol: s, asOf: t }])), 'ready', now, 'en-GB');

describe('priceStatus', () => {
  it('is live only when every open market has a price of the last minutes', () => {
    expect(label({ AAPL: '2026-12-23T15:44:00Z' })?.state).toBe('live');
    expect(label({ AAPL: '2026-12-23T15:44:00Z', 'MC.PA': '2026-12-23T15:30:00Z' })?.state).toBe('delayed');
    expect(label({ AAPL: '2026-12-23T15:44:00Z' })?.label).toMatch(/^Live · \d\d:\d\d$/);
  });

  it('says last close on a weekend, after hours, and for prices of an earlier day', () => {
    expect(label({ AAPL: '2026-12-24T18:00:00Z' }, new Date('2026-12-26T15:45:00Z'))?.label).toBe('Last close · 24 Dec');
    expect(label({ AAPL: '2026-12-23T21:00:00Z' }, new Date('2026-12-23T22:30:00Z'))?.state).toBe('closed');
    expect(label({ AAPL: '2026-12-22T21:00:00Z' })?.state).toBe('closed'); // open now, but the source has no price of today
  });

  it('leaves a closed market out while another one trades', () => {
    const evening = new Date('2026-12-23T19:00:00Z'); // Paris is closed, New York is not
    expect(label({ 'MC.PA': '2026-12-23T16:35:00Z', AAPL: '2026-12-23T18:59:00Z' }, evening)?.state).toBe('live');
  });

  it('shows the day, not a made-up time, for a source that only knows the day', () => {
    expect(label({ AAPL: '2026-12-23T00:00:00.000Z' }, new Date('2026-12-23T22:30:00Z'))?.label).toBe('Last close · 23 Dec');
  });

  it('says so when there is nothing to show', () => {
    expect(priceStatus({}, 'idle', OPEN)).toBeNull();
    expect(priceStatus({}, 'loading', OPEN)?.state).toBe('loading');
    expect(priceStatus({ AAPL: { symbol: 'AAPL', asOf: '2026-12-23T15:44:00Z' } }, 'error', OPEN)?.state).toBe('error');
  });
});

describe('dailyPulse', () => {
  const row = (ticker: string, dayChange: number) => ({ position: { ticker }, valuation: { stale: false, dayChange } }) as unknown as PortfolioRow;
  const money = (n: number) => `€${n.toFixed(2)}`;
  const today = '2026-12-23T15:30:00Z';
  const yesterday = '2026-12-22T21:00:00Z';

  it('adds up the holdings priced today and names a big move', () => {
    const quotes = { A: quote('A', today, 4.1), B: quote('B', today, 0.2), C: quote('C', yesterday, 9) };
    expect(dailyPulse([row('A', 12), row('B', 0.4), row('C', 500)], [], quotes, OPEN, money)).toEqual({ change: '+€12.40 today', events: [expect.stringMatching(/^A moved most, \+4[.,]10%$/)] });
  });

  it('says nothing on a day without prices or without a move', () => {
    expect(dailyPulse([row('A', 12)], [], { A: quote('A', yesterday, 4) }, OPEN, money)).toBeNull();
    expect(dailyPulse([row('A', 0)], [], { A: quote('A', today) }, OPEN, money)).toBeNull();
  });

  it('counts a target on the day it is crossed only', () => {
    const at = (target_price: number) => dailyPulse([], [{ ticker: 'A', target_price }], { A: quote('A', today, -5) }, OPEN, money);
    expect(at(102)?.events).toEqual(['A reached your target']); // from about 105 to 100
    expect(at(110)).toBeNull(); // already under it yesterday
    expect(at(90)).toBeNull();
  });
});

describe('leadFactor and planFocus', () => {
  const f = (id: string, status: string, weight: number) => ({ id, status, weight, clause: status === 'ok' ? null : id }) as unknown as Factor;

  it('takes the worst flag, an alert before a heavier watch, and every factor when none is raised', () => {
    expect(leadFactor([f('region', 'watch', 30), f('volatility', 'alert', 10), f('currency', 'ok', 40)]).map((x) => x.id)).toEqual(['volatility']);
    expect(leadFactor([f('region', 'ok', 30), f('currency', 'ok', 40)])).toHaveLength(2);
  });

  it('knows the steps of the plan and nothing else', () => {
    expect(planFocus('rule')).toBe('rule');
    expect(planFocus('<b>')).toBeNull();
    expect(planFocus(new URLSearchParams(ADDRESS_RISK).get('focus'))).toBe('rule');
  });
});
