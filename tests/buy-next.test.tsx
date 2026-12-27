// The Buy Next screens: what the stress test request may hold, how failures read, when a bought idea leaves the queue, the before and after lines, this
// month's progress, the monthly recap, the look-through sentence, the split of the next amount and the order of the queue. Run: npx vitest run tests/buy-next.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BuyNextCard, QueueImpact } from '../src/features/buynext/BuyNextCard';
import { buyingStep, changesOf, leadChange, monthProgress, plannedAmount, progressText, queueLine } from '../src/features/buynext/buyNextView';
import { NextMoneyCard } from '../src/features/buynext/NextMoneyCard';
import { askStressTest, headlinesFor, metricsOf, stressBody } from '../src/features/buynext/stressTest';
import type { Facts } from '../src/features/buynext/stressTest';
import { CurrencyContext } from '../src/features/dashboard/data/CurrencyContext';
import type { CurrencyValue } from '../src/features/dashboard/data/CurrencyContext';
import type { Evolution } from '../src/features/dashboard/data/usePortfolioHistory';
import { MonthWrap } from '../src/features/overview/MonthWrap';
import { movers, riskTrend, wrapMonth } from '../src/features/overview/wrapMath';
import { simulateBuy } from '../src/features/plan/buyNextMath';
import { exposureText, lookThrough } from '../src/features/plan/fundLookThrough';
import { DEFAULT_PLAN } from '../src/features/plan/planData';
import { directive, directiveText } from '../src/features/plan/planMath';
import type { PlanInput } from '../src/features/plan/planMath';
import type { PlanModel } from '../src/features/plan/usePlanModel';
import type { MonthLog } from '../src/features/portfolio/monthLog';
import { PortfolioContext } from '../src/features/portfolio/PortfolioContext';
import type { Portfolio } from '../src/features/portfolio/PortfolioContext';
import type { Brief, StockDetail } from '../src/lib/apiTypes';
import { formatMoney, maskMoney } from '../src/lib/currency';
import { summarise } from '../src/lib/portfolio';
import type { BuyNextItem, Position } from '../src/lib/portfolio';

// the server's own check of the body. A glob and not an import: the server files are typed for the Worker, not for the browser project
const { parseStressBody } = Object.values(import.meta.glob<{ parseStressBody: (raw: unknown) => unknown }>('../functions/_lib/stressTest.ts', { eager: true }))[0];

// both read a browser store that cannot be read while rendering to a string
vi.mock('../src/features/dashboard/data/useNames', () => ({ useNames: () => ({}), seedName: () => {} }));
vi.mock('../src/features/dashboard/usePositionDialog', () => ({ usePositionDialog: () => ({ open: () => {}, close: () => {} }), usePositionRequest: () => null }));

// amounts chosen so none of them can appear in the body by chance
const [HELD, OTHER, CASH, TARGET, PLANNED] = [73_519.37, 26_841.11, 4_211.83, 9_377.29, 1_653.47];
const sim = simulateBuy(
  { displayCurrency: 'EUR', cash: CASH, bufferTarget: TARGET, holdings: [{ ticker: 'NVDA', value: HELD, region: 'US', currency: 'USD', kind: 'Stock' }, { ticker: 'MC.PA', value: OTHER, region: 'EU', currency: 'EUR', kind: 'Stock' }] },
  { ticker: 'CW8.PA', region: 'EU', kind: 'ETF', amount: PLANNED },
);
const NONE: Facts = { metrics: { changePct1y: null, from52High: null, pe: null, volatility: null, daysToEarnings: null }, briefHeadlines: [] };
const idea = { ticker: 'CW8.PA', kind: 'ETF' as const, sim, corePct: 80, comfort: 'balanced' as const };

describe('stress test request', () => {
  it('sends exactly the fields of the contract, and never an amount', async () => {
    const send = vi.fn(async () => new Response('{}', { status: 502 }));
    // even when more travels with the simulation, only the named fields leave
    const dirty = { ...idea, sim: { ...sim, before: { ...sim.before, value: HELD }, after: { ...sim.after, quantity: 12 }, cash: CASH } };
    await askStressTest(stressBody(dirty, { ...NONE, briefHeadlines: ['Funds see calm flows'] }), async () => 'jwt', new AbortController().signal, send as unknown as typeof fetch);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    const text = init.body as string;
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(url).toBe('/api/stress-test');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt');
    expect(Object.keys(body).sort()).toEqual(['after', 'before', 'briefHeadlines', 'bufferPct', 'comfort', 'corePct', 'kind', 'metrics', 'ticker']);
    for (const side of ['before', 'after']) expect(Object.keys(body[side] as object).sort()).toEqual(['eu', 'score', 'topTicker', 'topWeight', 'us', 'weight']);
    for (const amount of [HELD, OTHER, CASH, TARGET, PLANNED, HELD + OTHER, HELD + OTHER + PLANNED]) expect(text).not.toContain(String(Math.floor(amount)));
    const numbers = [...Object.values(body.before as object), ...Object.values(body.after as object), body.corePct, body.bufferPct].filter((v): v is number => typeof v === 'number');
    expect(numbers.every((n) => n >= 0 && n <= 100)).toBe(true);
    expect(text).not.toMatch(/EUR|USD|€|\$|quantity|amount|cash|value/i);
    expect(parseStressBody(body)).not.toBeNull(); // the server takes it as it is
  });

  it('turns market data into percentages the server accepts, and unknown into null', () => {
    const points = Array.from({ length: 366 }, (_, i) => ({ t: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), c: 100 + i / 10 }));
    const detail = { price: 90, week52High: 120, pe: 31.27, nextEarnings: { date: '2027-01-11', epsEstimate: null } } as StockDetail;
    const m = metricsOf(detail, points, '2027-01-01');
    expect(m).toMatchObject({ changePct1y: 36.5, from52High: -25, pe: 31.3, daysToEarnings: 10 });
    expect(m.volatility).toBeGreaterThanOrEqual(0);
    expect(parseStressBody(stressBody(idea, { ...NONE, metrics: m }))).not.toBeNull();
    expect(metricsOf(detail, points.slice(-200), '2027-01-01').changePct1y).toBeNull(); // listed for less than a year
    expect(metricsOf(null, [], '2027-01-01')).toEqual(NONE.metrics);
    expect(metricsOf({ ...detail, pe: -4, nextEarnings: { date: '2026-12-01', epsEstimate: null } }, [], '2027-01-01')).toMatchObject({ pe: null, daysToEarnings: null });
  });

  it('takes at most 3 headlines that name the ticker', () => {
    const story = (id: number, tickers: string[]) => ({ id: String(id), group: 'tech', headline: `Head\n${id} ${'x'.repeat(300)}`, what: '', why: '', tickers, sources: [] });
    const now = Date.parse('2027-01-05T12:00:00Z');
    const brief = { generatedAt: '2027-01-04T13:00:00Z', stories: [story(0, ['AAPL']), ...[1, 2, 3, 4].map((n) => story(n, ['nvda']))] } as unknown as Brief;
    const heads = headlinesFor(brief, 'NVDA', now);
    // an older brief (the server keeps one up to 96 h) is not today's news; neither is one without a date
    for (const generatedAt of ['2027-01-04T11:00:00Z', '2027-01-01T13:00:00Z', '']) expect(headlinesFor({ ...brief, generatedAt }, 'NVDA', now), generatedAt).toEqual([]);
    expect(heads.map((h) => h.slice(0, 6))).toEqual(['Head 1', 'Head 2', 'Head 3']);
    expect(parseStressBody(stressBody(idea, { ...NONE, briefHeadlines: heads }))).not.toBeNull();
    expect(headlinesFor(null, 'NVDA')).toEqual([]);
  });

  it('has a calm fixed text for each failure, and asks nothing when signed out', async () => {
    const ask = (send: () => Promise<Response>, jwt: string | null = 'jwt') => askStressTest(stressBody(idea, NONE), async () => jwt, new AbortController().signal, send as unknown as typeof fetch);
    const status = (n: number) => ask(async () => new Response(JSON.stringify({ error: 'upstream jwt' }), { status: n }));
    expect(await status(429)).toEqual({ ok: false, message: expect.stringContaining('several checks'), retry: true });
    expect(await status(502)).toMatchObject({ message: expect.stringContaining('busy'), retry: true });
    expect(await status(503)).toMatchObject({ message: expect.stringContaining('not set up yet'), retry: false });
    for (const n of [400, 401, 403, 500]) expect(JSON.stringify(await status(n))).not.toContain('upstream');
    expect(await ask(async () => { throw new TypeError('failed'); })).toMatchObject({ message: expect.stringContaining('connection') });
    expect(await ask(async () => new Response('{"good":[]}'))).toMatchObject({ ok: false });
    const send = vi.fn();
    expect(await ask(send, null)).toMatchObject({ message: 'Sign in to check this idea.' });
    expect(send).not.toHaveBeenCalled();
    const answer = { good: ['a', 'b'], bad: ['c', 'd'], verdict: 'v', provider: 'gemini', disclaimer: 'x' };
    expect(await ask(async () => new Response(JSON.stringify(answer)))).toEqual({ ok: true, answer });
  });
});

describe('queue', () => {
  const lot = (id: string, ticker: string) => ({ id, ticker });
  const request = { ticker: 'NVDA', opener: null };
  const buying = { itemId: 'b1', ticker: 'NVDA', known: new Set(['p1']), request };

  it('takes an idea off only once a new lot of it is saved', () => {
    expect(buyingStep(buying, request, [lot('p1', 'NVDA')])).toBe('wait'); // dialog open, an older lot
    expect(buyingStep(buying, request, [lot('p1', 'NVDA'), lot('p2', 'AAPL')])).toBe('wait'); // another ticker
    expect(buyingStep(buying, null, [lot('p1', 'NVDA')])).toBe('wait'); // cancelled: stays queued
    expect(buyingStep(buying, { ticker: 'NVDA', opener: null }, [lot('p1', 'NVDA')])).toBe('dropped'); // a later dialog is not this purchase
    expect(buyingStep(buying, request, [lot('p1', 'NVDA'), lot('p3', 'NVDA')])).toBe('saved');
    expect(buyingStep(buying, null, [lot('p1', 'NVDA'), lot('p3', 'NVDA')])).toBe('saved'); // the lot arrives just after the dialog closed
  });

  it('plans the own amount, else the monthly one, else nothing', () => {
    const convert = (n: number, from: string, to = 'EUR') => (from === to ? n : from === 'USD' ? n / 2 : null);
    expect(plannedAmount({ amount: 150, currency: 'USD' }, 200, 'EUR', convert)).toBe(75);
    expect(plannedAmount({ amount: null, currency: null }, 200, 'EUR', convert)).toBe(200);
    expect(plannedAmount({ amount: null, currency: null }, 0, 'EUR', convert)).toBeNull();
    expect(plannedAmount({ amount: 5, currency: 'JPY' }, 200, 'EUR', convert)).toBeNull(); // no rate: not guessed
  });

  it('leads with the risk score when it moves, else with the weight', () => {
    const changes = changesOf(sim, 'CW8.PA', 'EU', 'EUR');
    expect(changes.weight).toEqual({ label: 'Share of CW8.PA', before: '0%', after: '1.6%' });
    expect(changes.region.label).toBe('Europe share');
    expect(changes.buffer).toMatchObject({ before: '45%', after: '27%' });
    const score = (before: number | null, after: number | null) => leadChange(changesOf({ ...sim, before: { ...sim.before, score: before }, after: { ...sim.after, score: after } }, 'CW8.PA', 'EU', 'EUR')).label;
    expect([score(80, 71), score(80, 80), score(null, 60)]).toEqual(['Risk score', 'Share of CW8.PA', 'Share of CW8.PA']);
    expect(queueLine(['A'])).toBe('1 idea in Buy Next: A');
    expect(queueLine(['A', 'B', 'C', 'D', 'E'])).toBe('5 ideas in Buy Next: A, B, C and 2 more');
  });
});

describe('month', () => {
  const row = (month: string, contributed: number, risk_score: number | null, currency = 'EUR'): MonthLog => ({ month, contributed, currency, risk_score });
  const same = (n: number, from: string, to = 'EUR') => (from === to ? n : n * 2);
  const money = (n: number, c: string) => `${n} ${c}`;

  it('says how far this month is, in the currency it is logged in', () => {
    const at = (r: MonthLog | undefined, monthly: number) => monthProgress(r, monthly, 'EUR', same);
    expect(progressText(at(row('2027-01-01', 150, null), 200), money)).toBe('150 EUR of 200 EUR this month');
    expect(progressText(at(row('2027-01-01', 150, null, 'USD'), 200), money)).toBe('150 USD of 400 USD this month');
    expect(progressText(at(undefined, 200), money)).toBe('Nothing logged yet of 200 EUR this month');
    expect(progressText(at(row('2027-01-01', 0, 60), 0), money)).toBe('Nothing logged this month');
    expect([at(row('2027-01-01', 200, null), 200).done, at(row('2027-01-01', 199, null), 200).done, at(undefined, 0).done]).toEqual([true, false, false]);
  });

  it('opens the recap in the last 3 and first 5 days, Paris time', () => {
    const at = (iso: string) => wrapMonth(new Date(iso));
    expect(at('2026-12-28T12:00:00Z')).toBeNull();
    expect(at('2026-12-28T23:30:00Z')).toBe('2026-12-01'); // already the 29th in Paris
    expect(at('2026-12-31T12:00:00Z')).toBe('2026-12-01');
    expect(at('2027-01-01T12:00:00Z')).toBe('2026-12-01');
    expect(at('2027-01-05T12:00:00Z')).toBe('2026-12-01');
    expect(at('2027-01-06T12:00:00Z')).toBeNull();
    expect([at('2027-02-25T12:00:00Z'), at('2027-02-26T12:00:00Z')]).toEqual([null, '2027-02-01']);
  });

  it('names the movers held all month, and leaves out what it cannot know', () => {
    const series = (symbol: string, closes: [string, number][]) => ({ symbol, currency: 'EUR', points: closes.map(([t, c]) => ({ t, c })) });
    const histories = {
      A: series('A', [['2026-11-27', 100], ['2026-12-30', 110], ['2027-01-04', 500]]),
      B: series('B', [['2026-11-27', 100], ['2026-12-30', 80]]),
      NEW: series('NEW', [['2026-11-27', 1], ['2026-12-30', 9]]),
      SHORT: series('SHORT', [['2026-12-10', 1], ['2026-12-30', 9]]),
    };
    const held = (ticker: string, buy_date = '2026-01-01') => ({ ticker, buy_date });
    const all = movers([held('A'), held('B'), held('NEW', '2026-12-15'), held('SHORT'), held('GONE')], histories, '2026-12-01');
    expect(all?.best.ticker).toBe('A');
    expect(all?.best.pct).toBeCloseTo(10);
    expect(all?.worst?.ticker).toBe('B');
    expect(movers([held('A')], histories, '2026-12-01')?.worst).toBeNull();
    expect(movers([held('GONE')], histories, '2026-12-01')).toBeNull();
  });

  it('reads the risk trend only from two noted scores', () => {
    const rows = [row('2026-10-01', 0, 87), row('2026-11-01', 0, null), row('2026-12-01', 0, 74)];
    expect(riskTrend(rows, '2026-12-01')).toEqual({ from: 87, to: 74, word: 'improving' });
    expect(riskTrend(rows, '2026-11-01')).toBeNull();
    expect(riskTrend(rows, '2026-10-01')).toBeNull();
  });
});

describe('look-through sentence', () => {
  it('always gives the covered share and the month, once when both agree', () => {
    const world = { ticker: 'CW8.PA', value: 82, kind: 'ETF' as const };
    const other = { ticker: 'XYZ.DE', value: 18, kind: 'ETF' as const };
    expect(exposureText(lookThrough([world, other]))).toBe('Funds looked through: about 73% US, 28% tech (covers 82% of your portfolio, fund data of Nov 2026).');
    expect(exposureText(lookThrough([world, { ticker: 'QQQ', value: 18, kind: 'ETF' }]))).toBe('Funds looked through: about 73% US (covers 82% of your portfolio), 35% tech (covers 100% of your portfolio), fund data of Sep to Nov 2026.');
    expect(exposureText(lookThrough([{ ...world, ticker: 'VT' }, other]))).toBe('Funds looked through: about 63% US (covers 82% of your portfolio, fund data of Nov 2026).');
  });
  it('does not round up to a full cover, and is silent without a known fund', () => {
    expect(exposureText(lookThrough([{ ticker: 'CW8.PA', value: 999, kind: 'ETF' }, { ticker: 'X.DE', value: 1, kind: 'ETF' }]))).toContain('covers 99% of');
    expect(exposureText(lookThrough([]))).toBeNull();
    expect(exposureText(lookThrough([{ ticker: 'X.DE', value: 1, kind: 'ETF' }]))).toBeNull();
    expect(exposureText(lookThrough([{ ticker: 'AAPL', value: 1, kind: 'Stock', region: 'US', sector: 'Technology' }]))).toBeNull();
  });
});

// ---- the cards themselves ----

const position: Position = { id: 'p1', ticker: 'NVDA', region: 'US', currency: 'EUR', quantity: 5, buy_price: 90, buy_date: '2024-01-02', created_at: '' };
const quotes = { NVDA: { symbol: 'NVDA', price: 120, change: 0, changePct: 0, currency: 'EUR', asOf: '2026-12-26T10:00:00Z', source: 't', type: 'Stock' as const } };
const { rows } = summarise([position], quotes, { EUR: 1 }, 'EUR');
const input: PlanInput = { invested: 600, cash: 0, monthly: 200, expenses: 0, bufferMonths: 3, goal: 'wealth', goalAmount: null, goalYear: null, risk: 'balanced', holdings: [{ ticker: 'NVDA', value: 600, kind: 'Stock' }], year: 2026 };
const ok = async () => ({ ok: true as const });

const show = (ui: ReactNode, { hidden = false, ...over }: Partial<Portfolio> & { hidden?: boolean } = {}) => {
  const currency = { currency: 'EUR', setCurrency: () => {}, rates: { EUR: 1 }, ratesStatus: 'ready', convert: (n: number) => n, format: (n: number, c = 'EUR') => (hidden ? maskMoney : formatMoney)(n, c, hidden ? undefined : ('en-GB' as never)), hidden, setHidden: () => {} } as CurrencyValue;
  const portfolio = {
    signedIn: true, positions: { items: [position], status: 'ready' }, watchlist: { items: [], status: 'ready' }, buyNext: { items: [], status: 'ready', add: ok, remove: ok }, monthLog: { rows: [], status: 'ready' },
    plan: { plan: DEFAULT_PLAN, status: 'ready' }, extras: true, extras8: true, quotes, quotesStatus: 'ready', ...over,
  } as unknown as Portfolio;
  return renderToStaticMarkup(<MemoryRouter><CurrencyContext.Provider value={currency}><PortfolioContext.Provider value={portfolio}>{ui}</PortfolioContext.Provider></CurrencyContext.Provider></MemoryRouter>);
};
const model = (money: (n: number) => string = String) => ({ input, directive: directive(input), text: directiveText(directive(input), input, money), loading: false, status: 'ready' }) as unknown as PlanModel;
const evo = { series: null, status: 'error' } as unknown as Evolution;

describe('next money helper', () => {
  it('fills in the monthly amount, explains each line and promises nothing', () => {
    const html = show(<NextMoneyCard model={model()} rows={rows} kinds={{ NVDA: 'Stock' }} />);
    expect(html).toContain('value="200"');
    expect(html).toContain('€200.00');
    expect(html).toContain('Broad funds are at 0% of your invested money, under your plan&#x27;s 80%.');
    expect(html).toContain('Next €200.00 split');
    expect(html).toContain('without selling anything');
    expect(html).toContain('Informational, not advice.');
    expect(html).not.toMatch(/\btax|\bPEA\b|you should|guarantee/i);
  });
  it('shows no amount while amounts are hidden', () => {
    expect(show(<NextMoneyCard model={model()} rows={rows} kinds={{ NVDA: 'Stock' }} />, { hidden: true })).not.toMatch(/200/);
  });
  it('keeps the buffer as its own part, with real shares that add up to 100, and tags rank 1 only where the split names it', () => {
    const short = { ...input, expenses: 100, cash: 250 }; // 50 still missing from a buffer of 300
    const m = { ...model(), input: short, directive: directive(short) } as PlanModel;
    const queued = (ticker: string): BuyNextItem => ({ id: ticker, ticker, region: 'US', amount: null, currency: null, created_at: '' });
    const render = (first: string) => show(<NextMoneyCard model={m} rows={rows} kinds={{ NVDA: 'Stock', VOO: 'ETF' }} />, { buyNext: { items: [queued(first), queued('VOO')], status: 'ready' } } as unknown as Partial<Portfolio>);
    const html = render('MYSTERY'); // rank 1 is of no known type: no part names it, so nothing is tagged
    expect(html).toContain('Safety buffer: keep it as cash');
    const shares = [...html.matchAll(/\((\d+)%\)/g)].map((x) => Number(x[1]));
    expect(shares[0]).toBe(25);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    expect(html).not.toContain('Next up');
    expect(render('VOO')).toContain('Next up');
  });
  it('says when the first idea starts while all of it goes to the buffer, with figures only when they are known', () => {
    const first = { buyNext: { items: [{ id: 'v', ticker: 'VOO', region: 'US', amount: null, currency: null, created_at: '' }], status: 'ready' } } as unknown as Partial<Portfolio>;
    const render = (over: Partial<PlanInput>, hidden = false) => {
      const i = { ...input, expenses: 1000, ...over };
      return show(<NextMoneyCard model={{ ...model(), input: i, directive: directive(i) } as PlanModel} rows={rows} kinds={{ NVDA: 'Stock' }} />, { ...first, hidden });
    };
    const html = render({ cash: 2000 });
    expect(html).toContain('starts once your safety buffer is full.');
    expect(html).toContain('€1,000.00 left to fill, about 5 months at €200.00 a month.');
    expect(render({ cash: 2000 }, true)).not.toMatch(/1,000|200\.00/);
    expect(render({ cash: 0 })).toContain('Add your cash balance to see what is left to fill.');
    expect(render({ cash: 0 })).not.toContain('left to fill,');
    expect(render({ cash: 2900 })).not.toContain('starts once'); // part of this amount is already invested
  });
});

describe('Buy Next card', () => {
  const item: BuyNextItem = { id: 'b1', ticker: 'CW8.PA', region: 'EU', amount: 150, currency: 'EUR', created_at: '' };
  const priced = { ...quotes, 'CW8.PA': { ...quotes.NVDA, symbol: 'CW8.PA', type: 'ETF' as const } };
  const card = (over: Parameters<typeof show>[1]) => show(<BuyNextCard model={model()} rows={rows} kinds={{ NVDA: 'Stock' }} evo={evo} ready />, over);
  it('works out before and after without any AI, and hides the amount when asked', () => {
    const queue = { buyNext: { items: [item], status: 'ready' }, quotes: priced } as unknown as Partial<Portfolio>;
    const html = card(queue);
    expect(html).toContain('€150.00');
    expect(html).toContain('Share of CW8.PA');
    expect(html).toContain('20%');
    expect(html).toContain('Check this idea');
    expect(card({ ...queue, hidden: true })).not.toContain('150');
  });
  it('adds up the queue into one line, and says which idea is not counted', () => {
    const items = [item, { ...item, id: 'b2', ticker: 'NOPRICE' }];
    const over = { buyNext: { items, status: 'ready' }, quotes: priced } as unknown as Partial<Portfolio>;
    expect(card(over)).toContain('No live price: not counted');
    const line = show(<QueueImpact model={model()} rows={rows} kinds={{ NVDA: 'Stock' }} evo={evo} ready />, over);
    expect(line).toMatch(/After Buy Next queue: Risk <b>\d+<span aria-hidden="true"> \u2192 <\/span><span class="sr"> to <\/span>\d+/);
    expect(line).toContain('1 not counted');
    expect(show(<QueueImpact model={model()} rows={rows} kinds={{}} evo={evo} ready />, {})).toBe('');
  });
  it('numbers the queue, and moves it only once the position column is there', () => {
    const queue = (over: Partial<BuyNextItem>) => ({ buyNext: { items: [{ ...item, ...over }, { ...item, ...over, id: 'b2', ticker: 'NVDA' }], status: 'ready' } }) as unknown as Partial<Portfolio>;
    const before = card(queue({})); // no key: the migration has not run
    expect(before).not.toMatch(/bn-grip|Move CW8\.PA/);
    expect(before.match(/class="bn-rank"[^>]*>\d</g)).toHaveLength(2);
    expect(before.match(/Next up/g)).toHaveLength(1);
    const after = card(queue({ position: null }));
    expect(after).toContain('bn-grip');
    expect(after).toContain('aria-label="Move CW8.PA down"');
    expect(after).toContain('aria-label="Move NVDA up"');
    expect(after.match(/aria-disabled="true"/g)).toHaveLength(2); // the first cannot go up, the last cannot go down
  });
  it('says so calmly before the migration has run', () => {
    const html = card({ buyNext: { items: [], status: 'unavailable' } } as unknown as Partial<Portfolio>);
    expect(html).toContain('Not available yet.');
    expect(html).not.toContain('Add an idea');
  });
});

describe('monthly recap card', () => {
  const rowsOf = (month: string, contributed: number, risk_score: number | null): MonthLog => ({ month, contributed, currency: 'EUR', risk_score });
  const log = { monthLog: { rows: [rowsOf('2026-11-01', 200, 87), rowsOf('2026-12-01', 120, 74)], status: 'ready' } } as unknown as Partial<Portfolio>;
  const wrap = (at: string, over: Parameters<typeof show>[1]) => show(<MonthWrap now={new Date(at)} model={model((n) => maskMoney(n, 'EUR'))} />, over);
  it('shows only the parts it has data for', () => {
    const html = wrap('2026-12-30T12:00:00Z', log);
    expect(html).toContain('Your December in 30 seconds');
    expect(html).toContain('€120.00');
    expect(html).toContain('improving');
    expect(html).toContain('Focus for January');
    expect(html).not.toMatch(/mover/i); // no price history yet
    expect(wrap('2026-12-30T12:00:00Z', { ...log, hidden: true })).not.toMatch(/120|200/);
  });
  it('is not there outside its days, or with nothing to look back on', () => {
    expect(wrap('2026-12-20T12:00:00Z', log)).toBe('');
    expect(wrap('2026-12-30T12:00:00Z', {})).toBe('');
  });
});
