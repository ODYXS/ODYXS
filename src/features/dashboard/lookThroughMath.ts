// What is behind the portfolio once the funds are opened: companies, sectors and regions, each as a percent of the priced holdings. Pure, runs in
// the browser. A fund's companies are its ten largest only; what is not known is left in the rest, never scaled up to fill 100%.
import type { FundFacts } from '../../lib/apiTypes';
import { regionOfTicker } from '../../lib/portfolio';
import { indexOf } from '../plan/fundLookThrough';
import { LISTINGS } from '../stock/fitMath';
import type { Holding } from './holdingsMath';
import type { Kind } from './riskMath';

export const REST = 'Other / not itemised';
const SHOWN = 10;

type Area = 'US' | 'Europe' | 'Asia';
const AREAS: readonly Area[] = ['US', 'Europe', 'Asia'];

// Both Alphabet share classes are the same company: one line.
const companyName = (name: string) => name.replace(/^Alphabet [AC]$/, 'Alphabet').replace(/ B$/, '');
// shortcut: a company is recognised by the listings in LISTINGS; another listing of it (APC.DE for Apple) stays a line of its own
const BY_TICKER = Object.fromEntries(Object.entries(LISTINGS).flatMap(([name, tickers]) => tickers.map((t) => [t, name])));
// where a company of the fund table has its head office: the euro-area listings are the European ones, TSMC is the one in Asia
const homeOf = (name: string): Area => (name === 'Taiwan Semiconductor' ? 'Asia' : regionOfTicker(LISTINGS[name]?.[0] ?? '') === 'EU' ? 'Europe' : 'US');

const EUROPE = 'AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MT NL NO PL PT RO SE SI SK'.split(' ');
const ASIA = 'CN HK ID IN JP KR MY PH SG TH TW VN'.split(' ');
const areaOfCountry = (code: string): Area | null => (code === 'US' ? 'US' : EUROPE.includes(code) ? 'Europe' : ASIA.includes(code) ? 'Asia' : null);

// one vocabulary for Yahoo's sector names, the issuers' GICS names and Invesco's ICB ones; anything else (Other, Cash) stays in the rest
export const SECTOR_NAMES: Record<string, string> = {
  'information technology': 'Information Technology', technology: 'Information Technology',
  financials: 'Financials', 'financial services': 'Financials',
  'health care': 'Health Care', healthcare: 'Health Care',
  'consumer discretionary': 'Consumer Discretionary', 'consumer cyclical': 'Consumer Discretionary',
  'consumer staples': 'Consumer Staples', 'consumer defensive': 'Consumer Staples',
  'communication services': 'Communication Services', telecommunications: 'Communication Services',
  materials: 'Materials', 'basic materials': 'Materials',
  industrials: 'Industrials', energy: 'Energy', utilities: 'Utilities', 'real estate': 'Real Estate',
};
const sectorName = (label: string) => SECTOR_NAMES[label.trim().toLowerCase()];

// indexes made of European companies only, next to the US shares in fundLookThrough.ts
const ALL_EUROPE = ['CAC.PA'];

export type LookInput = {
  holdings: Holding[]; // priced, one per ticker, in one currency
  kinds: Record<string, Kind>;
  funds: Record<string, FundFacts>;
  names: Record<string, string>;
  sectors: Record<string, string>; // /api/names: a fund reads "ETF"
  countries: Record<string, string>; // head office of US listings, /api/profiles
};
export type Company = { name: string; pct: number; direct: number; inFunds: number };
export type Slice = { name: string; pct: number };

export const lookInside = ({ holdings, kinds, funds, names, sectors, countries }: LookInput) => {
  const total = holdings.reduce((s, h) => s + h.value, 0);
  const companies = new Map<string, Company>();
  const bySector = new Map<string, number>();
  const byArea = new Map<Area, number>();
  const looked: string[] = []; // held funds with data
  const unknown: string[] = []; // held funds (or tickers of unknown type) without data: nothing inside them is counted
  const add = <K>(map: Map<K, number>, key: K, n: number) => map.set(key, (map.get(key) ?? 0) + n);
  const hold = (key: string, name: string, direct: number, inFunds: number) => {
    const c = companies.get(key) ?? { name, pct: 0, direct: 0, inFunds: 0 };
    c.direct += direct;
    c.inFunds += inFunds;
    c.pct += direct + inFunds;
    companies.set(key, c);
  };

  for (const h of total > 0 ? holdings : []) {
    const ticker = h.ticker.toUpperCase();
    const share = (h.value / total) * 100;
    const facts = Object.hasOwn(funds, ticker) ? funds[ticker] : null;
    if (facts) {
      looked.push(ticker);
      for (const [name, pct] of facts.holdings.rows) hold(companyName(name), companyName(name), 0, (share * pct) / 100);
      for (const [label, pct] of facts.sectors?.rows ?? []) if (sectorName(label)) add(bySector, sectorName(label), (share * pct) / 100);
      const us = indexOf(ticker)?.us ?? null; // the index's US share, when known, stands for the US names of the top ten
      if (ALL_EUROPE.includes(ticker)) add(byArea, 'Europe', share);
      else {
        if (us !== null) add(byArea, 'US', (share * us) / 100);
        for (const [name, pct] of facts.holdings.rows) if (us === null || homeOf(name) !== 'US') add(byArea, homeOf(name), (share * pct) / 100);
      }
      continue;
    }
    const listed = BY_TICKER[ticker];
    const fund = kinds[ticker] === 'ETF' || sectors[ticker] === 'ETF';
    if (fund || (!listed && kinds[ticker] !== 'Stock')) {
      unknown.push(ticker);
      continue;
    }
    const name = listed ? companyName(listed) : names[ticker] ?? ticker;
    hold(listed ? name : ticker, name, share, 0);
    const sector = sectorName(sectors[ticker] ?? '');
    if (sector) add(bySector, sector, share);
    const area = listed ? homeOf(listed) : countries[ticker] ? areaOfCountry(countries[ticker]) : h.region === 'EU' ? 'Europe' : null;
    if (area) add(byArea, area, share);
  }

  const rest = (slices: Slice[]): Slice => ({ name: REST, pct: Math.max(0, 100 - slices.reduce((s, x) => s + x.pct, 0)) });
  const top = [...companies.values()].sort((a, b) => b.pct - a.pct);
  const shown = top.slice(0, SHOWN);
  const sectorRows = [...bySector].map(([name, pct]) => ({ name, pct })).sort((a, b) => b.pct - a.pct);
  const areaRows = AREAS.map((name) => ({ name, pct: byArea.get(name) ?? 0 }));
  return {
    companies: shown,
    companiesRest: rest(shown),
    named: Math.min(100, top.reduce((s, c) => s + c.pct, 0)), // percent of the portfolio whose company is known
    sectors: [...sectorRows, rest(sectorRows)],
    regions: [...areaRows, rest(areaRows)],
    looked,
    unknown,
    unknownPct: total > 0 ? (holdings.filter((h) => unknown.includes(h.ticker.toUpperCase())).reduce((s, h) => s + h.value, 0) / total) * 100 : 0,
  };
};
