// Macro dates, the personal calendar, the fund look-through, the buy simulation and the contribution split.
import { describe, expect, it } from 'vitest';
import { MACRO_DATES, nextMacroDates, parisDay } from '../src/lib/macroDates';
import { planContribution, simulateBuy, simulateQueue } from '../src/features/plan/buyNextMath';
import type { SimPortfolio } from '../src/features/plan/buyNextMath';
import { calendarEntries } from '../src/features/plan/calendarMath';
import { INDEXES, lookThrough } from '../src/features/plan/fundLookThrough';

describe('macro dates', () => {
  it('holds the published 2027 dates, sorted, without the October Fed meeting', () => {
    const of = (k: string) => MACRO_DATES.filter((m) => m.kind === k).map((m) => m.date);
    expect([of('fed').length, of('ecb').length, of('cpi').length]).toEqual([7, 8, 12]);
    expect(of('fed')).not.toContain('2027-10-27');
    expect(MACRO_DATES.map((m) => m.date)).toEqual(MACRO_DATES.map((m) => m.date).sort());
  });
  it('keeps today in Paris, drops the past, and ends empty', () => {
    expect(nextMacroDates(new Date('2027-01-13T22:00:00Z'), 1)[0].date).toBe('2027-01-13');
    expect(nextMacroDates(new Date('2027-01-13T23:30:00Z'), 1)[0].date).toBe('2027-01-27'); // already the 14th in Paris
    expect(nextMacroDates(new Date('2027-12-17T12:00:00Z'), 3)).toEqual([]);
  });
});

describe('calendar', () => {
  const now = new Date('2027-01-31T23:30:00Z'); // 1 February in Paris
  const earnings = [
    { symbol: 'AAPL', date: '2027-02-04' }, { symbol: 'AAPL', date: '2027-05-04' }, { symbol: 'NVDA', date: '2027-01-31' },
    { symbol: 'TSLA', date: '2027-02-02' }, { symbol: 'MSFT', date: '2027-02-04' },
  ].map((e) => ({ ...e, epsEstimate: null }));
  const list = calendarEntries({ now, earnings, tickers: ['aapl', 'NVDA', 'MSFT'], contribution: 'due' });
  it('merges, sorts, keeps same-day entries, drops past and foreign ones', () => {
    expect(parisDay(now)).toBe('2027-02-01');
    expect(list.map((e) => `${e.date} ${e.label} ${e.days}`)).toEqual([
      '2027-02-04 AAPL earnings 3', '2027-02-04 MSFT earnings 3', '2027-02-04 ECB rate decision 3', '2027-02-11 US inflation (CPI) 10', '2027-02-28 Monthly contribution 27',
    ]);
  });
  it('is due by the last day of this month until logged, then of next month', () => {
    const due = (at: string, contribution: 'due' | 'logged') => calendarEntries({ now: new Date(at), earnings: [], tickers: [], contribution, count: 9 }).find((e) => e.kind === 'contribution');
    expect(due('2027-02-10T12:00:00Z', 'due')?.date).toBe('2027-02-28');
    expect(due('2027-02-28T12:00:00Z', 'due')).toMatchObject({ date: '2027-02-28', days: 0 });
    expect(due('2027-01-10T12:00:00Z', 'logged')?.date).toBe('2027-02-28');
    expect(due('2026-12-31T23:30:00Z', 'due')?.date).toBe('2027-01-31'); // already January in Paris
    expect(due('2026-12-05T12:00:00Z', 'logged')?.date).toBe('2027-01-31');
    expect(due('2026-12-05T12:00:00Z', 'due')?.label).toBe('Monthly contribution');
    expect(calendarEntries({ now, earnings: [], tickers: [], contribution: null }).every((e) => e.kind === 'macro')).toBe(true);
  });
});

describe('look-through', () => {
  it('weighs funds and direct stocks over the covered part only', () => {
    const r = lookThrough([
      { ticker: 'VOO', value: 50, kind: 'ETF' },
      { ticker: 'MC.PA', value: 25, kind: 'Stock', region: 'EU', sector: 'Consumer Cyclical' },
      { ticker: 'XYZ.DE', value: 25, kind: 'ETF', region: 'EU', sector: 'Technology' },
    ]);
    expect(r.us.covered).toBe(75);
    expect(r.us.share).toBeCloseTo(66.667, 2);
    expect(r.tech.share).toBeCloseTo((50 * 34.9) / 75, 2);
    expect(r.us.asOf).toEqual(['2026-11-30']);
  });
  it('leaves unknown figures out: VT tech, Nasdaq US, unpriced', () => {
    const r = lookThrough([{ ticker: 'VT', value: 50, kind: 'ETF' }, { ticker: 'QQQ', value: 50, kind: 'ETF' }, { ticker: 'VOO', value: null, kind: 'ETF' }]);
    expect(r.us).toEqual({ share: 62.9, covered: 50, asOf: ['2026-11-30'] });
    expect(r.tech).toEqual({ share: 68.01, covered: 50, asOf: ['2026-09-30'] });
    expect(lookThrough([{ ticker: 'ABC', value: 10, kind: null, region: 'US' }]).us).toEqual({ share: null, covered: 0, asOf: [] });
    expect(lookThrough([]).tech.share).toBeNull();
    expect(INDEXES.every((i) => i.asOf)).toBe(true);
  });
});

describe('simulate a buy', () => {
  const portfolio: SimPortfolio = {
    displayCurrency: 'EUR', cash: 1000, bufferTarget: 2000,
    holdings: [{ ticker: 'NVDA', value: 300, region: 'US', currency: 'USD', kind: 'Stock' }, { ticker: 'OLD', value: null, region: 'US', currency: 'USD' }],
  };
  const buy = { ticker: 'cw8.pa', region: 'EU', kind: 'ETF', amount: 700 } as const;
  it('gives before and after weights, splits, score and buffer', () => {
    const s = simulateBuy(portfolio, buy);
    expect(s.before).toMatchObject({ weight: 0, topTicker: 'NVDA', topWeight: 100, us: 100, eu: 0 });
    expect(s.after).toMatchObject({ weight: 70, topTicker: 'CW8.PA', topWeight: 70, us: 30, eu: 70 });
    expect(s.after.score as number).toBeLessThan(s.before.score as number);
    expect(s.currencies).toEqual({ before: { USD: 100 }, after: { USD: 30, EUR: 70 } });
    expect(s.buffer).toEqual({ before: 50, after: 15 });
    expect(s.unpriced).toEqual(['OLD']);
    expect(Object.keys(s.after).sort()).toEqual(['eu', 'score', 'topTicker', 'topWeight', 'us', 'weight']);
  });
  it('adds up in queue order, and leaves out a buy it knows nothing about', () => {
    const second = { ticker: 'AIR.PA', region: 'EU', kind: 'Stock', amount: 100 } as const;
    const [a, none, b] = simulateQueue(portfolio, [buy, null, second]);
    expect(none).toBeNull();
    expect(a).toEqual(simulateBuy(portfolio, buy));
    expect(b?.before).toMatchObject({ score: a?.after.score, topTicker: 'CW8.PA', topWeight: 70, us: 30 });
    expect(b?.buffer).toEqual({ before: 15, after: 10 }); // cash 1000 - 700 - 100, of 2000
    const [first, then] = simulateQueue(portfolio, [second, buy]); // the order changes what each row says
    expect(then?.after).toMatchObject({ score: b?.after.score, us: b?.after.us });
    expect(first?.after.score).not.toBe(a?.after.score);
  });
  it('handles an empty portfolio, a zero amount and unknown cash', () => {
    const empty = simulateBuy({ holdings: [], displayCurrency: 'EUR', cash: null }, buy);
    expect(empty.before).toEqual({ weight: 0, score: null, topTicker: null, topWeight: 0, us: 0, eu: 0 });
    expect(empty.after.weight).toBe(100);
    expect(empty.buffer).toBeNull();
    const zero = simulateBuy(portfolio, { ...buy, amount: 0 });
    expect(zero.after).toEqual(zero.before);
  });
});

describe('contribution split', () => {
  const sum = (p: ReturnType<typeof planContribution>) => Math.round(p.lines.reduce((s, l) => s + l.amount, 0) * 100);
  const holdings = [{ ticker: 'VOO', value: 400, kind: 'ETF' as const }, { ticker: 'NVDA', value: 600, kind: 'Stock' as const }];
  it('sends everything to the short side without selling', () => {
    const p = planContribution(200, holdings, { corePct: 80 });
    expect(p.lines).toEqual([{ bucket: 'core', ticker: 'VOO', amount: 200, gap: 560, reason: "Broad funds are at 40% of your invested money, under your plan's 80%." }]);
  });
  it('sums to the cent, fills the buffer first and uses the queue', () => {
    for (const amount of [0.01, 0.03, 33.33, 100.07, 999.99]) {
      const p = planContribution(amount, [], { corePct: 70, bufferGap: 0.02 });
      expect(sum(p)).toBe(Math.round(amount * 100));
      expect(p.lines.every((l) => l.amount > 0 && l.reason.length > 0)).toBe(true);
    }
    const p = planContribution(100, holdings, { corePct: 50, bufferGap: 30, queue: [{ ticker: 'CW8.PA', kind: 'ETF' }] });
    expect(p.lines.map((l) => [l.bucket, l.ticker, l.amount])).toEqual([['buffer', null, 30], ['core', 'CW8.PA', 70]]);
  });
  it('keeps the split when targets are met, and handles zero, empty and unpriced', () => {
    const met = planContribution(100, [{ ticker: 'VOO', value: 800, kind: 'ETF' }, { ticker: 'NVDA', value: 200, kind: 'Stock' }], { corePct: 80 });
    expect(met.lines.map((l) => l.amount)).toEqual([80, 20]);
    expect(met.lines[0].reason).toContain("keeps your plan's split");
    expect(planContribution(0, holdings, { corePct: 80 }).lines).toEqual([]);
    expect(planContribution(Number.NaN, holdings, { corePct: 80 }).lines).toEqual([]);
    expect(planContribution(100, [], { corePct: 80 }).lines.map((l) => [l.ticker, l.amount])).toEqual([[null, 80], [null, 20]]);
    const missing = planContribution(100, [{ ticker: 'A', value: null, kind: 'ETF' }, { ticker: 'B', value: 5 }], { corePct: 80 });
    expect([missing.unpriced, missing.unknownKind, sum(missing)]).toEqual([['A'], ['B'], 10000]);
  });
});
