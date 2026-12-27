// Fake portfolios for the dev pages (DevPortfolioProvider), one per scenario. Everything is built inside functions: a call at module level would
// stay in the production bundle even with the dev pages tree-shaken. The marker below is what the build check greps for.
import type { BuyNextItem, Position, WatchlistItem } from '../../lib/portfolio';
import { DEFAULT_PLAN } from '../plan/planData';
import type { Plan } from '../plan/planData';
import { monthOf } from './monthLog';
import type { MonthLog } from './monthLog';

export const FAKE = 'fh-dev-fake-data-7f3a';
const STAMP = '2025-01-02T00:00:00Z';

export type DevSeed = { positions: Position[]; watchlist: WatchlistItem[]; buyNext: BuyNextItem[]; monthLog: MonthLog[]; plan: Plan };

const seedPositions = (): Position[] => [
  { id: `${FAKE}-p1`, ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 12, buy_price: 150, buy_date: '2024-03-04', created_at: STAMP },
  { id: `${FAKE}-p2`, ticker: 'MSFT', region: 'US', currency: 'USD', quantity: 5, buy_price: 310.5, buy_date: '2023-11-20', created_at: STAMP },
  { id: `${FAKE}-p3`, ticker: 'MC.PA', region: 'EU', currency: 'EUR', quantity: 4, buy_price: 820, buy_date: '2024-06-10', created_at: STAMP },
  { id: `${FAKE}-p4`, ticker: 'ASML.AS', region: 'EU', currency: 'EUR', quantity: 3, buy_price: 640.25, buy_date: '2024-09-15', created_at: STAMP },
];
const seedWatch = (): WatchlistItem[] => [
  { id: `${FAKE}-w1`, ticker: 'NVDA', region: 'US', created_at: STAMP },
  { id: `${FAKE}-w2`, ticker: 'SAP.DE', region: 'EU', created_at: STAMP },
];

// Risk check scenarios: quantities sized for the usual prices of these tickers (the weights follow the live quotes, so they are approximate)
const lot = (n: number, ticker: string, quantity: number, buy_price: number, buy_date = '2024-03-04'): Position => {
  const eu = ticker.includes('.');
  return { id: `${FAKE}-s${n}-${ticker}-${buy_date}-${buy_price}`, ticker, region: eu ? 'EU' : 'US', currency: eu ? 'EUR' : 'USD', quantity, buy_price, buy_date, created_at: STAMP };
};

// everything the database can hold: notes, fees, a chosen type, target prices, a queue, four months of log and a plan
const filled = (): DevSeed => {
  const month = (back: number) => monthOf(new Date(new Date().getFullYear(), new Date().getMonth() - back, 1));
  const [apple, msft, lvmh, asml] = seedPositions();
  return {
    positions: [
      { ...apple, fees: 4.5, note: 'Services keep growing: reassess if iPhone sales fall two years in a row.' },
      { ...msft, note: 'Cloud and office software I use every day.' },
      { ...lvmh, fees: 9.9 },
      { ...asml, note: 'The only maker of the machines every advanced chip needs.' },
      { ...lot(7, 'CW8.PA', 6, 480, '2024-02-05'), asset_type: 'ETF' },
    ],
    watchlist: [
      { id: `${FAKE}-w1`, ticker: 'NVDA', region: 'US', created_at: STAMP, target_price: 120 },
      { id: `${FAKE}-w2`, ticker: 'SAP.DE', region: 'EU', created_at: STAMP, target_price: 10_000 },
      { id: `${FAKE}-w3`, ticker: 'KO', region: 'US', created_at: STAMP, target_price: null },
    ],
    buyNext: [
      { id: `${FAKE}-b1`, ticker: 'CW8.PA', region: 'EU', amount: 150, currency: 'EUR', created_at: STAMP, position: null },
      { id: `${FAKE}-b2`, ticker: 'NVDA', region: 'US', amount: null, currency: null, created_at: STAMP, position: null },
    ],
    monthLog: [
      { month: month(3), contributed: 200, currency: 'EUR', risk_score: 87 },
      { month: month(2), contributed: 150, currency: 'EUR', risk_score: 82 },
      { month: month(1), contributed: 200, currency: 'EUR', risk_score: 74 },
      { month: month(0), contributed: 120, currency: 'EUR', risk_score: null },
    ],
    plan: { ...DEFAULT_PLAN, cash: 3456, monthly_saving: 200, monthly_expenses: 1234, goal: 'purchase', goal_amount: 34567, goal_year: new Date().getFullYear() + 5 },
  };
};

const SCENARIOS: Record<string, () => Partial<DevSeed>> = {
  seed: () => ({}),
  filled,
  balanced: () => ({ positions: [lot(1, 'VT', 50, 100), lot(1, 'CW8.PA', 10, 500), lot(1, 'MSFT', 14, 380), lot(1, 'ASML.AS', 8, 650), lot(1, 'VOO', 11, 480), lot(1, 'MC.PA', 9, 600)] }),
  one80: () => ({ positions: [lot(2, 'AAPL', 200, 150), lot(2, 'MSFT', 20, 380), lot(2, 'VOO', 3, 480), lot(2, 'CW8.PA', 2, 500)] }),
  oneRegion: () => ({ positions: [lot(3, 'VT', 20, 100), lot(3, 'VOO', 10, 480), lot(3, 'MSFT', 12, 380), lot(3, 'AAPL', 25, 150), lot(3, 'QQQ', 8, 420)] }),
  highVol: () => ({ positions: [lot(4, 'NVDA', 30, 90), lot(4, 'TSLA', 25, 200), lot(4, 'AMD', 40, 120), lot(4, 'QQQ', 10, 420)] }),
  single: () => ({ positions: [lot(5, 'AAPL', 10, 150)] }),
  // grouping: three lots (a gain, a loss, a small one), two lots, and singles
  lots: () => ({
    positions: [
      lot(6, 'AAPL', 12, 150, '2023-03-12'), lot(6, 'TSLA', 6, 210), lot(6, 'AAPL', 5, 260, '2024-09-02'), lot(6, 'MSFT', 4, 300, '2024-01-15'),
      lot(6, 'AAPL', 2.5, 190.4, '2025-02-20'), lot(6, 'MC.PA', 3, 820, '2024-06-10'), lot(6, 'MSFT', 3, 520, '2025-05-05'), lot(6, 'NVDA', 20, 60, '2024-02-01'),
    ],
  }),
  empty: () => ({ positions: [] }),
  // the Daily Brief dev page: one name it knows, one it does not
  news: () => ({ positions: [lot(8, 'TSLA', 6, 210), lot(8, 'NVDA', 20, 60)], watchlist: [{ id: `${FAKE}-w4`, ticker: 'SPCX', region: 'US', created_at: STAMP }] }),
};

export const devSeed = (scenario: string): DevSeed => ({ positions: seedPositions(), watchlist: seedWatch(), buyNext: [], monthLog: [], plan: DEFAULT_PLAN, ...SCENARIOS[scenario]() });
