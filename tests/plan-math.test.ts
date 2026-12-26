// The personal plan: the three-step directive, its plain sentences, the risk comfort check, the planned lines after the history, the form
// (other currency, bad input) and the numbers carried over from the savings calculator.
import { describe, expect, it } from 'vitest';
import { lerpValues } from '../src/components/charts/chartMath';
import { toLinePoints } from '../src/features/dashboard/evolutionMath';
import { DEFAULT_PLAN, validPlan } from '../src/features/plan/planData';
import { editsInCurrency, formFrom, parseForm, parseHandoff, planInCurrency } from '../src/features/plan/planForm';
import { bufferOf, directive, directiveText, planOverlay, riskWarning, trajectory } from '../src/features/plan/planMath';
import type { PlanInput } from '../src/features/plan/planMath';

const money = (n: number) => `€${Math.round(n)}`;
const base: PlanInput = {
  invested: 1000, cash: 1800, monthly: 150, expenses: 1000, bufferMonths: 3, goal: 'wealth', goalAmount: null, goalYear: null, risk: 'balanced',
  holdings: [{ ticker: 'TSLA', value: 870 }, { ticker: 'NVDA', value: 130 }], year: 2026,
};
const read = (patch: Partial<PlanInput> = {}) => {
  const input = { ...base, ...patch };
  const d = directive(input);
  return { d, t: directiveText(d, input, money) };
};

describe('safety buffer', () => {
  it('counts the months to the target, the last one partial', () => {
    expect(bufferOf(base)).toEqual({ state: 'building', target: 3000, gap: 1200, perMonth: 150, months: 8 });
    expect(read().t.priority).toBe('Build your emergency cash buffer to €3000 first: €150 a month for 8 months.');
    expect(bufferOf({ ...base, monthly: 500 })).toMatchObject({ months: 3 });
    expect(read({ monthly: 5000 }).t.priority).toContain('set aside €1200 this month');
  });
  it('says complete, unsized with no expenses, and stuck with nothing saved', () => {
    expect(read({ cash: 3000 }).t.priority).toMatch(/^Safety buffer complete/);
    expect(read({ expenses: 0 }).d.buffer.state).toBe('unsized');
    expect(read({ monthly: 0 }).d.buffer.state).toBe('stuck');
    expect(read({ monthly: 0 }).t.rule).toMatch(/^Enter a monthly amount/);
    expect(read({ monthly: 0, expenses: 0 }).t.next).toMatch(/^Tell My Plan/);
    // step 2 asks for the amount and nothing else, step 3 promises nothing: no alert, no projection, no goal date
    const empty = read({ monthly: 0, goalAmount: 10_000, holdings: [{ ticker: 'AAPL', value: 9 }, { ticker: 'KO', value: 1 }] }).t;
    expect(empty.rule).toBe('Enter a monthly amount to get your investing rule.');
    expect(empty.path).not.toMatch(/\d/);
    expect([empty.goal, empty.shortEnd]).toEqual([null, '']);
  });
});

describe('investing rule', () => {
  it('splits by risk profile and shows the real concentration coming down', () => {
    const { d, t } = read({ cash: 3000, monthly: 200 });
    expect(d.invest).toMatchObject({ core: 160, conviction: 40, corePct: 80 });
    expect(d.concentration?.now).toBeCloseTo(87);
    expect(d.concentration?.after).toBeCloseTo((870 / 3400) * 100);
    expect(t.rule).toContain('Invest €200 a month: €160 into broad core ETFs (80%) and €40 into conviction picks (20%).');
    expect(t.rule).toContain('This brings TSLA down from 87% of your portfolio toward under 25%');
    expect(read({ risk: 'cautious' }).d.invest.corePct).toBe(90);
    expect(read({ risk: 'growth' }).d.invest.corePct).toBe(70);
  });
  it('waits for the buffer, and handles no holdings, a fund on top and an even spread', () => {
    expect(read().t.rule).toContain('Once the buffer is built (in 8 months)');
    expect(read({ holdings: [] }).t.rule).toContain('no priced holdings yet');
    expect(read({ holdings: [{ ticker: 'CW8.PA', value: 1000, kind: 'ETF' }] }).t.rule).toContain('is an ETF');
    expect(read({ holdings: ['A', 'B', 'C', 'D', 'E'].map((ticker) => ({ ticker, value: 1 })) }).t.rule).toContain('under the 25% watch level');
  });
});

describe('trajectory', () => {
  it('fills the buffer first, then invests; 0% is just the money put in', () => {
    const run = trajectory({ start: 1000, cash: 1800, monthly: 150, gap: 1200, months: 10, rate: 0 });
    expect(run[8]).toMatchObject({ value: 1000, added: 0, cash: 3000 });
    expect(run[10]).toMatchObject({ value: 1300, added: 300, cash: 3000 });
  });
  it('orders low, base and high and uses the goal year as the horizon', () => {
    const { d, t } = read({ goalYear: 2031 });
    expect(d.years).toBe(5);
    expect(d.end.low).toBeCloseTo(1000 + 1800 + 150 * 60);
    expect(d.end.base).toBeGreaterThan(d.end.low);
    expect(d.end.high).toBeGreaterThan(d.end.base);
    expect(t.path).toContain('In 5 years (2031)');
    expect(read({ goalYear: 2020 }).d.years).toBe(10); // a year gone by: the default horizon
  });
  it('says reached, how long, or not within the search', () => {
    expect(read({ goalAmount: 2000 }).t.goal).toBe('Goal already reached: you have €2000 today.');
    expect(read({ goalAmount: 10_000 }).t.goal).toMatch(/^In the base case you reach €10000 in about/);
    expect(read({ goalAmount: 100_000, goalYear: 2030 }).t.goal).toContain('does not reach €100000 by 2030');
    expect(read({ goalAmount: 1e9, monthly: 1, invested: 0, holdings: [] }).t.goal).toContain('within 60 years');
    // a purchase sits above the buffer: 2800 in hand is not enough for 2000 + 3000
    expect(read({ goal: 'purchase', goalAmount: 2000 }).d.goal?.reached).toBe(false);
  });
});

describe('risk comfort against the Risk check', () => {
  it('warns only when they disagree', () => {
    expect(riskWarning('cautious', 'high', 80)).toContain('more risk than you said');
    expect(riskWarning('growth', 'low', 10)).toContain('calmer');
    expect(riskWarning('balanced', 'moderate', 30)).toBeNull();
    expect(riskWarning('balanced', 'unknown', 0)).toBeNull();
  });
});

describe('planned lines on the history', () => {
  const history = [
    { t: '2026-10-01', value: 1000, invested: 900 },
    { t: '2026-11-01', value: 1100, invested: 900 },
    { t: '2026-12-01', value: 1200, invested: 900 },
  ];
  it('starts at the last close and never invents history', () => {
    const out = planOverlay(history, 100, 0);
    expect(out[0]).toEqual(history[0]);
    expect(out[2]).toEqual({ ...history[2], planned: 900, low: 1200, base: 1200, high: 1200 });
    const end = out[out.length - 1];
    expect(end.value).toBeUndefined();
    expect(end.t > history[2].t).toBe(true);
    expect(end.planned).toBeCloseTo(900 + 100 * (91 / (365.25 / 12)), 0); // 3 months ahead at least
    expect(end.low!).toBeLessThan(end.base!);
    expect(end.base!).toBeLessThan(end.high!);
    const chart = toLinePoints(out);
    expect(chart[0].values).toEqual({ value: 1000, invested: 900 });
    expect(chart[chart.length - 1].values.value).toBeUndefined();
  });
  it('draws nothing extra without a monthly amount or with one point', () => {
    expect(planOverlay(history, 0, 0)).toBe(history);
    expect(planOverlay(history.slice(0, 1), 100, 0)).toHaveLength(1);
  });
  it('morphs a gap without turning numbers into NaN', () => {
    expect(lerpValues([NaN, 2], [4, 4], 0.5)).toEqual([4, 3]);
  });
});

describe('form', () => {
  const rates: Record<string, number> = { EUR: 1, USD: 2 };
  const convert = (n: number, from: string, to: string) => (rates[from] && rates[to] ? (n * rates[to]) / rates[from] : null);

  it('moves every amount to another currency, or nothing at all', () => {
    const plan = { ...DEFAULT_PLAN, cash: 10, monthly_saving: 5, monthly_expenses: 4, goal_amount: 100 };
    expect(planInCurrency(plan, 'USD', convert)).toMatchObject({ currency: 'USD', cash: 20, monthly_saving: 10, monthly_expenses: 8, goal_amount: 200 });
    expect(planInCurrency(plan, 'GBP', convert)).toBeNull();
    expect(planInCurrency(DEFAULT_PLAN, 'GBP', convert)).toMatchObject({ currency: 'GBP', cash: 0, goal_amount: null }); // zero needs no rate
    expect(editsInCurrency({ monthly: '10', mode: 'direct' }, 'EUR', 'USD', convert)).toEqual({ monthly: '20', mode: 'direct' });
  });
  it('round-trips a saved row and computes the monthly amount from income', () => {
    const plan = { ...DEFAULT_PLAN, cash: 500, monthly_saving: 200, monthly_expenses: 800, goal_year: 2030 };
    expect(parseForm(formFrom(plan), 'EUR', 2026)).toEqual({ plan, errors: {}, note: null });
    const worked = parseForm({ ...formFrom(plan), mode: 'income', income: '1 500,50' }, 'EUR', 2026);
    expect(worked.plan.monthly_saving).toBe(700.5);
    const short = parseForm({ ...formFrom(plan), mode: 'income', income: '500' }, 'EUR', 2026);
    expect(short.plan.monthly_saving).toBe(0);
    expect(short.note).toContain('higher than your income');
  });
  it('flags bad input but still returns a plan that can be computed', () => {
    const r = parseForm({ ...formFrom(DEFAULT_PLAN), cash: '-5', monthly: 'abc', goalYear: '2026' }, 'EUR', 2026);
    expect(Object.keys(r.errors).sort()).toEqual(['cash', 'goalYear', 'monthly']);
    expect(validPlan(r.plan)).toBe(true);
  });
});

describe('numbers from the savings calculator', () => {
  const now = 1_000_000_000;
  const good = { currency: 'EUR', initial: 1000, monthly: 200, years: 20, rate: 7, at: now - 1000 };
  it('accepts only a fresh, well formed entry', () => {
    expect(parseHandoff(JSON.stringify(good), now)).toEqual(good);
    for (const bad of [{ currency: 'XXX' }, { monthly: -1 }, { monthly: '200' }, { years: 2.5 }, { rate: 99 }, { at: now - 25 * 3600 * 1000 }, { at: now + 5000 }]) {
      expect(parseHandoff(JSON.stringify({ ...good, ...bad }), now)).toBeNull();
    }
    for (const raw of [null, '', 'nope', '1', 'null', '{}']) expect(parseHandoff(raw, now)).toBeNull();
  });
});
