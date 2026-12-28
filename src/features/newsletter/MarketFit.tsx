// What an index, a sector or a gauge has to do with the user's holdings. Rendered only for a signed-in user with positions, and worked out here in the
// browser: company tickers may be sent to look up their sector, never an amount, a quantity or a weight. Amounts go through `format`, which masks them.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { MarketDetail } from '../../lib/apiTypes';
import { summarise } from '../../lib/portfolio';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { holdingKinds } from '../dashboard/ideas';
import { indexOf } from '../plan/fundLookThrough';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { overlapWith, sectorShare } from '../stock/fitMath';
import { SECTOR_NAMES, amount, euroUp1 } from './marketMath';

const share = (n: number) => `${amount(n, 1)}%`;
const MAX_SHARED = 5;
const OIL = 'BZ=F';
const EURO = 'EURUSD=X';

// the gauges and indices that say something about the holdings
export const hasFit = (d: MarketDetail): boolean => d.kind === 'sector' || d.fund !== null || d.symbol === EURO || d.symbol === OIL;

const Section = ({ children }: { children: ReactNode }) => (
  <section className="st-sec"><h3>Your portfolio</h3>{children}</section>
);

export const MarketFit = ({ detail }: { detail: MarketDetail }) => {
  useLivePrices();
  const { positions, quotes, quotesStatus } = usePortfolio();
  const { currency, rates, ratesStatus, format } = useCurrency();
  const { rows } = useMemo(() => summarise(positions.items, quotes, rates ?? {}, currency), [positions.items, quotes, rates, currency]);
  const owned = useMemo(() => pricedHoldings(rows).map((h) => ({ ticker: h.ticker.toUpperCase(), value: h.value })), [rows]);
  const kinds = holdingKinds(null, quotes, rows);
  const sector = detail.symbol === OIL ? 'Energy' : SECTOR_NAMES[detail.symbol];
  const companies = owned.filter((h) => kinds[h.ticker] !== 'ETF').map((h) => h.ticker);
  const { sectors, pending } = useCompanyInfo(sector ? companies : []);

  if (owned.length === 0) {
    const waiting = quotesStatus === 'idle' || quotesStatus === 'loading' || ratesStatus === 'loading';
    return <Section>{waiting ? <div className="fin-skel" role="status" aria-label="Working out your part"><i className="dash-bone" aria-hidden="true" /></div> : <p>None of your holdings has a live price right now, so this cannot be worked out.</p>}</Section>;
  }
  const left = rows.filter((r) => r.valuation.stale).map((r) => r.position.ticker);
  const partial = left.length > 0 && ` Left out, no live price: ${[...new Set(left)].join(', ')}.`;

  if (detail.symbol === EURO) {
    const held = rows.flatMap(({ position: p, valuation: v }) => (v.stale ? [] : [{ value: v.marketValue, currency: quotes[p.ticker]?.currency ?? p.currency }]));
    const effect = euroUp1(held, currency);
    return (
      <Section>
        {effect ? (
          <p><b>{share(effect.share)}</b> of your portfolio trades in {effect.traded}.{effect.share > 0 && <> If the euro gained 1% against the dollar and prices did not move, that part would {effect.move < 0 ? 'lose' : 'gain'} about <b>{format(Math.abs(effect.move))}</b> in {currency}.</>}</p>
        ) : <p>You view your portfolio in {currency}, so EUR/USD alone does not say what a move does to it.</p>}
        <p className="st-note">By the currency each holding trades in: a fund in euros that owns US shares follows the dollar too, and is not counted here. Cash is not counted.{partial}</p>
      </Section>
    );
  }

  if (sector) {
    if (companies.some((t) => pending.has(t))) return <Section><div className="fin-skel" role="status" aria-label="Working out your part"><i className="dash-bone" aria-hidden="true" /></div></Section>;
    const mine = sectorShare(owned, sectors, sector, 0);
    const unknown = companies.filter((t) => !sectors[t]);
    const itself = owned.find((h) => h.ticker === detail.symbol);
    const total = owned.reduce((s, h) => s + h.value, 0);
    return (
      <Section>
        {mine && mine.before > 0
          ? <p><b>{share(mine.before)}</b> of your portfolio is in {sector} companies you hold directly{detail.symbol === OIL ? ', the holdings an oil move tends to reach first' : ''}.</p>
          : <p>You hold no {sector} company directly.</p>}
        {itself && <p><b>{share((itself.value / total) * 100)}</b> is in {detail.symbol} itself.</p>}
        <p className="st-note">Sectors as Yahoo Finance names them. Funds are not looked through.{unknown.length > 0 && ` No sector is known for ${unknown.join(', ')}.`}{partial}</p>
      </Section>
    );
  }

  const fund = detail.fund;
  // the index stands in the table under its own symbol, so a held fund on it still counts
  const found = fund && overlapWith(detail.symbol, owned, { ...detail.weights, [detail.symbol]: fund.holdings }, indexOf(fund.symbol)?.name);
  if (!fund || !found) return null;
  return (
    <Section>
      <p>{found.pct > 0 ? <>At least <b>{share(found.pct)}</b> of the {detail.name} is already in your portfolio.</> : `None of the ten largest companies of the ${detail.name} was found in your portfolio.`}
        {found.sameIndex.length > 0 && ` ${found.sameIndex.join(', ')} ${found.sameIndex.length === 1 ? 'tracks' : 'track'} this index.`}</p>
      {found.shared.length > 0 && (
        <table className="dd-table">
          <thead><tr><th scope="col">Company</th><th scope="col">In the index</th><th scope="col">In your portfolio</th></tr></thead>
          <tbody>{found.shared.slice(0, MAX_SHARED).map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{share(r.fund)}</td><td>{share(r.mine)}</td></tr>)}</tbody>
        </table>
      )}
      <p className="st-note">For each company, the smaller of the two weights, added up. Only the ten largest holdings are known, with {fund.symbol} standing in for the index, so the real overlap can be higher.{partial}</p>
    </Section>
  );
};
