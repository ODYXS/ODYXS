// Pure maths of the portfolio part of the Deep Dive tab: the share of one sector before and after an example purchase, and how much of a fund
// the user already owns. Runs in the browser only: nothing about the portfolio is sent.
import type { FundWeights } from '../../lib/apiTypes';
import { indexOf } from '../plan/fundLookThrough';

export const EXAMPLE_PCT = 10; // the example purchase, as a share of the portfolio's value today

export type Owned = { ticker: string; value: number }; // one entry per ticker, all in one currency, priced ones only
const sum = (list: Owned[]) => list.reduce((s, h) => s + h.value, 0);

// Percent of the portfolio in shares of companies of `sector`. Funds are not looked through.
export const sectorShare = (owned: Owned[], sectors: Record<string, string>, sector: string, amount: number): { before: number; after: number } | null => {
  const total = sum(owned);
  if (!(total > 0)) return null;
  const inside = sum(owned.filter((h) => sectors[h.ticker] === sector));
  return { before: (inside / total) * 100, after: ((inside + amount) / (total + amount)) * 100 };
};

// The names used in functions/_lib/funds.ts, with the listings the app follows (tests/deep-dive-view.test.tsx checks that none is missing).
export const LISTINGS: Record<string, readonly string[]> = {
  Apple: ['AAPL'], NVIDIA: ['NVDA'], Microsoft: ['MSFT'], Amazon: ['AMZN'], 'Alphabet A': ['GOOGL'], 'Alphabet C': ['GOOG'], Broadcom: ['AVGO'], 'Meta Platforms': ['META'], Tesla: ['TSLA'],
  'Eli Lilly': ['LLY'], 'Taiwan Semiconductor': ['TSM'], 'Berkshire Hathaway B': ['BRK-B', 'BRK-A'], 'Space Exploration Technologies': ['SPCX'], 'Micron Technology': ['MU'], 'Advanced Micro Devices': ['AMD'],
  TotalEnergies: ['TTE.PA', 'TTE'], 'Schneider Electric': ['SU.PA'], Airbus: ['AIR.PA'], 'Air Liquide': ['AI.PA'], Sanofi: ['SAN.PA', 'SNY'], "L'Oréal": ['OR.PA'], Safran: ['SAF.PA'], 'BNP Paribas': ['BNP.PA'], LVMH: ['MC.PA'], AXA: ['CS.PA'],
  // the sector funds' companies
  'Cisco Systems': ['CSCO'], Palantir: ['PLTR'], 'Palo Alto Networks': ['PANW'], Intel: ['INTC'], 'JPMorgan Chase': ['JPM'], Visa: ['V'],
  Mastercard: ['MA'], 'Bank of America': ['BAC'], 'Wells Fargo': ['WFC'], 'Goldman Sachs': ['GS'], 'Morgan Stanley': ['MS'], Citigroup: ['C'],
  BlackRock: ['BLK'], 'Johnson & Johnson': ['JNJ'], AbbVie: ['ABBV'], Merck: ['MRK'], UnitedHealth: ['UNH'], 'Thermo Fisher Scientific': ['TMO'],
  Amgen: ['AMGN'], 'Gilead Sciences': ['GILD'], 'Abbott Laboratories': ['ABT'], Pfizer: ['PFE'], ExxonMobil: ['XOM'], Chevron: ['CVX'],
  ConocoPhillips: ['COP'], 'Valero Energy': ['VLO'], Williams: ['WMB'], 'Phillips 66': ['PSX'], 'Marathon Petroleum': ['MPC'], 'EOG Resources': ['EOG'],
  SLB: ['SLB'], 'Targa Resources': ['TRGP'], 'Home Depot': ['HD'], "McDonald's": ['MCD'], TJX: ['TJX'], "Lowe's": ['LOW'],
  Starbucks: ['SBUX'], 'Booking Holdings': ['BKNG'], Marriott: ['MAR'], Hilton: ['HLT'], 'GE Aerospace': ['GE'], RTX: ['RTX'],
  Caterpillar: ['CAT'], 'GE Vernova': ['GEV'], 'Union Pacific': ['UNP'], Deere: ['DE'], Eaton: ['ETN'], Boeing: ['BA'],
  'Lockheed Martin': ['LMT'], Uber: ['UBER'], Walmart: ['WMT'], Costco: ['COST'], 'Procter & Gamble': ['PG'], 'Coca-Cola': ['KO'],
  'Philip Morris': ['PM'], PepsiCo: ['PEP'], Altria: ['MO'], 'Colgate-Palmolive': ['CL'], Mondelez: ['MDLZ'], Target: ['TGT'],
  'NextEra Energy': ['NEE'], 'Southern Company': ['SO'], 'Duke Energy': ['DUK'], 'Constellation Energy': ['CEG'], 'American Electric Power': ['AEP'], 'Dominion Energy': ['D'],
  Sempra: ['SRE'], 'Xcel Energy': ['XEL'], Entergy: ['ETR'], Vistra: ['VST'], Welltower: ['WELL'], Prologis: ['PLD'],
  Equinix: ['EQIX'], 'American Tower': ['AMT'], 'Simon Property': ['SPG'], 'Vivmark Residential': ['?'], Ventas: ['VTR'], 'Digital Realty': ['DLR'],
  'Realty Income': ['O'], 'Public Storage': ['PSA'], Linde: ['LIN'], Newmont: ['NEM'], Nucor: ['NUE'], 'Martin Marietta': ['MLM'],
  'Sherwin-Williams': ['SHW'], Ecolab: ['ECL'], 'Steel Dynamics': ['STLD'], 'Vulcan Materials': ['VMC'], 'Air Products': ['APD'], 'PPG Industries': ['PPG'],
  AppLovin: ['APP'], 'AT&T': ['T'], Netflix: ['NFLX'], Verizon: ['VZ'], 'T-Mobile US': ['TMUS'], Disney: ['DIS'],
  Comcast: ['CMCSA'],
};

export type Overlap = {
  pct: number; // at least this much of the fund is already in the rest of the portfolio
  shared: { name: string; fund: number; mine: number }[]; // percent of the fund, percent of the rest of the portfolio, largest overlap first
  sameIndex: string[]; // held funds that track the same index
};

// The usual measure: for each company, the smaller of its two weights, added up. Only the ten largest holdings of a fund are known, so this is a
// floor. A held fund on the same index also shares everything below the top ten. The fund itself, when held, is left out.
// index: the one `fund` tracks, for a caller whose `fund` is an index itself.
export const overlapWith = (fund: string, owned: Owned[], table: Record<string, FundWeights>, index = indexOf(fund)?.name): Overlap | null => {
  const top = table[fund]?.rows;
  const rest = owned.filter((h) => h.ticker !== fund && h.value > 0);
  const total = sum(rest);
  if (!top || !(total > 0)) return null;
  const sameIndex = rest.filter((h) => index !== undefined && indexOf(h.ticker)?.name === index);
  const mine = (name: string) => rest.reduce((s, h) => {
    if (LISTINGS[name]?.includes(h.ticker)) return s + h.value;
    const pct = table[h.ticker]?.rows.find(([n]) => n === name)?.[1] ?? 0;
    return s + (h.value * pct) / 100;
  }, 0) / total * 100;
  const shared = top.map(([name, weight]) => ({ name, fund: weight, mine: mine(name) })).filter((r) => r.mine > 0).sort((a, b) => Math.min(b.fund, b.mine) - Math.min(a.fund, a.mine));
  const below = 100 - top.reduce((s, [, weight]) => s + weight, 0);
  return {
    pct: shared.reduce((s, r) => s + Math.min(r.fund, r.mine), 0) + (sum(sameIndex) / total) * below,
    shared,
    sameIndex: sameIndex.map((h) => h.ticker),
  };
};
