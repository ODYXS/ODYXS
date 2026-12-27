// Buy Next maths: what one purchase would change (weights, splits, risk score, safety buffer), and how to split a new contribution towards
// the My Plan targets without ever selling. Pure; every amount is in one display currency.
import type { StressSide } from '../../lib/apiTypes';
import type { PortfolioRow, Region } from '../../lib/portfolio';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { portfolioRisk } from '../dashboard/riskMath';
import type { Kind, RiskHistory } from '../dashboard/riskMath';

export type SimHolding = { ticker: string; value: number | null; region: Region; currency: string; kind?: Kind | null }; // value null = no price

export type SimPortfolio = {
  holdings: SimHolding[];
  displayCurrency: string;
  cash: number | null; // null = not known
  bufferTarget?: number | null; // essential expenses x buffer months
  history?: RiskHistory;
};

export type SimBuy = { ticker: string; region: Region; kind: Kind | null; amount: number; currency?: string }; // currency: the ticker's own

export type Simulation = {
  before: StressSide; // percentages and scores only: safe to send
  after: StressSide;
  currencies: { before: Record<string, number>; after: Record<string, number> }; // percent by trading currency
  buffer: { before: number; after: number } | null; // percent full; null when cash or target is unknown
  unpriced: string[]; // holdings left out for lack of a price
};

const round1 = (n: number) => Math.round(n * 10) / 10;

type Priced = SimHolding & { value: number };

const toRow = (h: Priced): PortfolioRow => ({
  position: { id: h.ticker, ticker: h.ticker, region: h.region, currency: h.currency, quantity: 1, buy_price: 0, buy_date: '', created_at: '' },
  valuation: { stale: false, marketValue: h.value, cost: h.value, gain: 0, gainPct: 0, dayChange: 0 },
});

const sideOf = (holdings: Priced[], ticker: string, { displayCurrency, history }: SimPortfolio) => {
  const rows = holdings.map(toRow);
  const merged = pricedHoldings(rows);
  const total = merged.reduce((s, h) => s + h.value, 0);
  const share = (v: number) => (total > 0 ? round1((v / total) * 100) : 0);
  const sum = (list: { value: number }[]) => list.reduce((s, h) => s + h.value, 0);
  const kinds = Object.fromEntries(holdings.flatMap((h) => (h.kind ? [[h.ticker, h.kind] as const] : [])));
  // shortcut: volatility and drawdown use the same past series before and after (the new asset's own swings are not modelled), upgrade with per-ticker history
  const { score } = portfolioRisk({ rows, displayCurrency, history, kinds });
  const currencies: Record<string, number> = {};
  for (const code of new Set(holdings.map((h) => h.currency))) currencies[code] = share(sum(holdings.filter((h) => h.currency === code)));
  const side: StressSide = {
    weight: share(merged.find((h) => h.ticker === ticker)?.value ?? 0),
    score,
    topTicker: merged[0]?.ticker ?? null,
    topWeight: share(merged[0]?.value ?? 0),
    us: share(sum(merged.filter((h) => h.region === 'US'))),
    eu: share(sum(merged.filter((h) => h.region === 'EU'))),
  };
  return { side, currencies };
};

const paid = (buy: SimBuy) => (Number.isFinite(buy.amount) && buy.amount > 0 ? buy.amount : 0);

// the portfolio once the buy is made, paid from the recorded cash. An amount of 0 or less changes nothing.
const applyBuy = (portfolio: SimPortfolio, buy: SimBuy): SimPortfolio => {
  const amount = paid(buy);
  if (amount === 0) return portfolio;
  const ticker = buy.ticker.trim().toUpperCase();
  const held = portfolio.holdings.find((h) => h.ticker.toUpperCase() === ticker && h.value !== null && h.value > 0);
  const currency = buy.currency ?? held?.currency ?? (buy.region === 'US' ? 'USD' : 'EUR');
  return {
    ...portfolio,
    holdings: [...portfolio.holdings, { ticker, region: buy.region, currency, kind: buy.kind ?? held?.kind, value: amount }],
    cash: portfolio.cash === null ? null : portfolio.cash - amount,
  };
};

// The buy is assumed to be paid from the recorded cash, so it lowers the safety buffer. An amount of 0 or less changes nothing.
export const simulateBuy = (portfolio: SimPortfolio, buy: SimBuy): Simulation => {
  const ticker = buy.ticker.trim().toUpperCase();
  const bought = applyBuy(portfolio, buy);
  const priced = ({ holdings }: SimPortfolio) =>
    holdings.map((h) => ({ ...h, ticker: h.ticker.toUpperCase() })).filter((h): h is Priced => h.value !== null && Number.isFinite(h.value) && h.value > 0);
  const unpriced = [...new Set(portfolio.holdings.filter((h) => h.value === null).map((h) => h.ticker.toUpperCase()))];
  const before = sideOf(priced(portfolio), ticker, portfolio);
  const after = sideOf(priced(bought), ticker, portfolio);
  const { cash, bufferTarget } = portfolio;
  const full = (c: number) => round1(Math.min(100, (Math.max(0, c) / (bufferTarget as number)) * 100));
  return {
    before: before.side,
    after: after.side,
    currencies: { before: before.currencies, after: after.currencies },
    buffer: cash !== null && bufferTarget != null && bufferTarget > 0 ? { before: full(cash), after: full(bought.cash as number) } : null,
    unpriced,
  };
};

// The Buy Next queue in order: each buy starts from the portfolio the ones above it leave. null (no amount or no price) is left out of the chain.
export const simulateQueue = (portfolio: SimPortfolio, buys: (SimBuy | null)[]): (Simulation | null)[] => {
  let from = portfolio;
  return buys.map((buy) => {
    if (!buy) return null;
    const sim = simulateBuy(from, buy);
    from = applyBuy(from, buy);
    return sim;
  });
};

// ---- where the next contribution goes ----

export type ContributionHolding = { ticker: string; value: number | null; kind?: Kind | null };

export type ContributionTargets = {
  corePct: number; // share of broad funds (ETFs) in invested money, from My Plan (CORE_PCT)
  bufferGap?: number; // still missing from the safety buffer: filled first, as in the plan
  queue?: { ticker: string; kind: Kind | null }[]; // Buy Next, in order
};

export type ContributionLine = {
  bucket: 'buffer' | 'core' | 'conviction';
  ticker: string | null; // null: the buffer, or no fitting ticker held or queued
  amount: number;
  gap: number; // money this bucket was short of its target (after this contribution is counted in the total)
  reason: string; // percentages only, never an amount
};

export type ContributionPlan = {
  lines: ContributionLine[]; // amounts add up to the contribution, to the cent
  unpriced: string[]; // no price: not counted
  unknownKind: string[]; // neither known ETF nor known stock: not counted
};

export const planContribution = (amount: number, holdings: ContributionHolding[], targets: ContributionTargets): ContributionPlan => {
  const unpriced = [...new Set(holdings.filter((h) => h.value === null).map((h) => h.ticker))];
  const unknownKind = [...new Set(holdings.filter((h) => h.value !== null && !h.kind).map((h) => h.ticker))];
  const lines: ContributionLine[] = [];
  const cents = Number.isFinite(amount) ? Math.round(amount * 100) : 0;
  if (cents <= 0) return { lines, unpriced, unknownKind };

  const bufferGap = Math.max(0, Math.round((targets.bufferGap ?? 0) * 100) || 0);
  const toBuffer = Math.min(cents, bufferGap);
  if (toBuffer > 0) {
    lines.push({ bucket: 'buffer', ticker: null, amount: toBuffer / 100, gap: bufferGap / 100, reason: 'Your safety buffer is not full yet, so it is filled first.' });
  }
  const rest = cents - toBuffer;
  if (rest === 0) return { lines, unpriced, unknownKind };

  const corePct = Math.min(100, Math.max(0, targets.corePct));
  const byKind = (kind: Kind) => holdings.filter((h): h is ContributionHolding & { value: number } => h.kind === kind && h.value !== null && h.value > 0);
  const valueOf = (kind: Kind) => Math.round(byKind(kind).reduce((s, h) => s + h.value, 0) * 100);
  const core = valueOf('ETF');
  const invested = core + valueOf('Stock');
  const total = invested + rest;
  const coreTarget = (total * corePct) / 100;
  const coreGap = Math.max(0, coreTarget - core);
  const convictionGap = Math.max(0, total - coreTarget - (invested - core));
  // the two gaps add up to at least `rest`, so splitting in proportion never needs a sale
  const coreCents = Math.round((rest * coreGap) / (coreGap + convictionGap));

  const coreNow = invested > 0 ? (core / invested) * 100 : null;
  const reasonFor = (bucket: 'core' | 'conviction') => {
    const name = bucket === 'core' ? 'Broad funds' : 'Individual stocks';
    const target = Math.round(bucket === 'core' ? corePct : 100 - corePct);
    if (coreNow === null) return `Nothing invested is counted yet, so this follows your plan: ${target}% ${name.toLowerCase()}.`;
    const now = Math.round(bucket === 'core' ? coreNow : 100 - coreNow);
    return now >= target ? `${name} are at ${now}% against a target of ${target}%: this keeps your plan's split.` : `${name} are at ${now}% of your invested money, under your plan's ${target}%.`;
  };

  // queued first, else the smallest one held, which spreads the money
  const pick = (kind: Kind) =>
    targets.queue?.find((q) => q.kind === kind)?.ticker ?? [...byKind(kind)].sort((a, b) => a.value - b.value)[0]?.ticker ?? null;

  if (coreCents > 0) lines.push({ bucket: 'core', ticker: pick('ETF'), amount: coreCents / 100, gap: Math.round(coreGap) / 100, reason: reasonFor('core') });
  if (rest - coreCents > 0) lines.push({ bucket: 'conviction', ticker: pick('Stock'), amount: (rest - coreCents) / 100, gap: Math.round(convictionGap) / 100, reason: reasonFor('conviction') });
  return { lines, unpriced, unknownKind };
};
