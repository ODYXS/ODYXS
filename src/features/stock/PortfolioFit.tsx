// The part of the Deep Dive tab about the user: what an example purchase would change (the plan's simulateBuy, so the same risk score as the
// dashboard), and for a fund how much of it is already owned. All worked out here in the browser; visitors and empty portfolios get one line.
import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePhone } from '../../components/usePhone';
import type { DeepDiveResponse, FundDeepDive } from '../../lib/apiTypes';
import { regionOfTicker, summarise } from '../../lib/portfolio';
import { readPrefs } from '../../lib/prefs';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { usePortfolioSeries } from '../dashboard/data/usePortfolioHistory';
import { DEFAULT_RANGE } from '../dashboard/evolutionMath';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { holdingKinds } from '../dashboard/ideas';
import { simulateBuy } from '../plan/buyNextMath';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { EXAMPLE_PCT, overlapWith, sectorShare } from './fitMath';
import type { Owned } from './fitMath';
import { Facts, More } from './parts';

const share = (n: number) => `${n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

const Section = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="st-sec">
    <div className="st-sec-h"><h3>{title}</h3>{note && <span className="st-sub">{note}</span>}</div>
    {children}
  </section>
);

const MAX_SHARED = 5;

export type FitLine = { name: string; before: number; after: number }; // shares of the portfolio, percent

const change = (before: ReactNode, after: ReactNode) => <>{before}<span aria-hidden="true"> → </span><span className="sr"> to </span>{after}</>;

// what was held in grey, what the purchase adds in the accent colour (or outlined, what it takes away)
const Pair = ({ name, before, after }: FitLine) => (
  <div className="dd-pair">
    <p><span>{name}</span><b>{change(share(before), share(after))}</b></p>
    <span className="fin-track fin-scale" aria-hidden="true">
      <i className="dd-held" style={{ width: `${Math.min(before, after)}%` }} />
      {share(before) !== share(after) && <i className={after > before ? 'dd-more' : 'dd-less'} style={{ left: `${Math.min(before, after)}%`, width: `${Math.abs(after - before)}%` }} />}
    </span>
  </div>
);

// Phones: the score and this ticker's weight first, then the concentrations that move; the ones that read the same are folded away.
export const FitFigures = ({ symbol, score, weight, lines }: { symbol: string; score: [string, string]; weight: FitLine; lines: FitLine[] }) => {
  const same = lines.filter((l) => share(l.before) === share(l.after));
  return (
    <>
      <Facts kind="tiles" rows={[
        { name: 'Risk score', caption: '0 to 100, lower is less risk', value: <span>{change(score[0], score[1])}</span> },
        { name: `${symbol} weight`, value: <span>{change(share(weight.before), share(weight.after))}</span> },
      ]} />
      {lines.filter((l) => !same.includes(l)).map((l) => <Pair key={l.name} {...l} />)}
      {same.length > 0 && <More summary={`${same.length} unchanged ${same.length === 1 ? 'figure' : 'figures'}`}>{same.map((l) => <Pair key={l.name} {...l} />)}</More>}
    </>
  );
};

const OverlapSection = ({ data, owned }: { data: FundDeepDive; owned: Owned[] }) => {
  const found = overlapWith(data.symbol, owned, data.holdings);
  const holds = owned.some((h) => h.ticker === data.symbol);
  if (!found) {
    return (
      <Section title="Overlap with your holdings">
        <p>{data.holdings[data.symbol] ? `${data.symbol} is your only holding with a price, so there is nothing to compare it with.` : 'Not available: ODYXS does not have the holdings of this fund.'}</p>
      </Section>
    );
  }
  return (
    <Section title="Overlap with your holdings" note={holds && `Not counting the ${data.symbol} you hold`}>
      <p>{found.pct > 0 ? <>At least <b>{share(found.pct)}</b> of {data.symbol} is already in your portfolio.</> : `None of the ten largest holdings of ${data.symbol} was found in your portfolio.`}
        {found.sameIndex.length > 0 && ` ${found.sameIndex.join(', ')} ${found.sameIndex.length === 1 ? 'tracks' : 'track'} the same index.`}</p>
      {found.shared.length > 0 && (
        <table className="dd-table">
          <thead><tr><th scope="col">Company</th><th scope="col">In {data.symbol}</th><th scope="col">In your portfolio</th></tr></thead>
          <tbody>{found.shared.slice(0, MAX_SHARED).map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td>{share(r.fund)}</td><td>{share(r.mine)}</td></tr>)}</tbody>
        </table>
      )}
      <p className="st-note">For each company, the smaller of the two weights, added up. Only the ten largest holdings of a fund are known, and only for the funds ODYXS lists, so the real overlap can be higher.</p>
    </Section>
  );
};

const Fit = ({ data }: { data: DeepDiveResponse }) => {
  const { symbol, listing } = data;
  const fund = data.kind === 'fund';
  const { positions, quotes, quotesStatus } = usePortfolio();
  const { currency, rates, ratesStatus, format } = useCurrency();
  const phone = usePhone();
  // the same history as the Risk check (the remembered range), so the score before matches the one on the dashboard
  const { series, status } = usePortfolioSeries(positions.items, readPrefs().range ?? DEFAULT_RANGE);
  const { rows } = useMemo(() => summarise(positions.items, quotes, rates ?? {}, currency), [positions.items, quotes, rates, currency]);
  const owned = useMemo<Owned[]>(() => pricedHoldings(rows).map((h) => ({ ticker: h.ticker.toUpperCase(), value: h.value })), [rows]);
  const kinds = holdingKinds(null, quotes, rows);
  const { sectors } = useCompanyInfo(fund ? [] : [symbol, ...owned.filter((h) => kinds[h.ticker] !== 'ETF').map((h) => h.ticker)]);
  const region = regionOfTicker(symbol);
  const total = owned.reduce((s, h) => s + h.value, 0);
  const amount = (total * EXAMPLE_PCT) / 100;

  if ((ratesStatus === 'error' && !rates) || (quotesStatus === 'error' && !(total > 0))) return <Section title="Your portfolio fit"><p>Live prices or exchange rates are missing right now, so this cannot be worked out.</p></Section>;
  if (quotesStatus === 'idle' || quotesStatus === 'loading' || ratesStatus === 'loading' || status === 'loading') {
    return <Section title="Your portfolio fit"><div className="fin-skel" role="status" aria-label="Working out your portfolio fit"><i className="dash-bone" aria-hidden="true" /></div></Section>;
  }
  if (!(total > 0) || !region) return <Section title="Your portfolio fit"><p>None of your holdings has a live price right now, so this cannot be worked out.</p></Section>;

  const sim = simulateBuy(
    {
      holdings: rows.map(({ position: p, valuation: v }) => ({ ticker: p.ticker, value: v.stale ? null : v.marketValue, region: p.region, currency: p.currency, kind: kinds[p.ticker.toUpperCase()] ?? null })),
      displayCurrency: currency,
      cash: null,
      history: status === 'idle' ? undefined : { points: series.points, status },
    },
    { ticker: symbol, region, kind: fund ? 'ETF' : 'Stock', amount, currency: listing },
  );
  const sector = fund ? undefined : sectors[symbol];
  const inSector = sector ? sectorShare(owned, sectors, sector, amount) : null;
  const unknown = owned.filter((h) => h.ticker !== symbol && kinds[h.ticker] !== 'ETF' && !sectors[h.ticker]).map((h) => h.ticker);
  const score = (n: number | null) => (n === null ? 'n/a' : String(n));
  const weight: FitLine = { name: `${symbol} in your portfolio`, before: sim.before.weight, after: sim.after.weight };
  const rest: FitLine[] = [
    { name: sim.before.topTicker === sim.after.topTicker ? `Largest holding, ${sim.after.topTicker}` : 'Largest holding', before: sim.before.topWeight, after: sim.after.topWeight },
    ...(inSector ? [{ name: `${sector} companies`, ...inSector }] : []),
    ...[...new Set(['USD', 'EUR', ...Object.keys(sim.currencies.after)])].map((code) => ({ name: `Traded in ${code}`, before: sim.currencies.before[code] ?? 0, after: sim.currencies.after[code] ?? 0 })),
  ];
  const lines: [string, string, string][] = [
    ['Risk score, 0 to 100', score(sim.before.score), score(sim.after.score)],
    ...[weight, ...rest].map((l): [string, string, string] => [l.name, share(l.before), share(l.after)]),
  ];
  const method = (
    <>
      Worked out in your browser: no amount, quantity or weight is sent. A lower score is less risk. The past swings of {symbol} are not in it.
      {inSector && ' Funds are not looked through for the sector.'}
      {!fund && !inSector && ' Its sector is not known, so the sector share is left out.'}
      {inSector && unknown.length > 0 && ` No sector is known for ${unknown.join(', ')}.`}
    </>
  );
  const unpriced = sim.unpriced.length > 0 && ` ${sim.unpriced.join(', ')} left out: no live price.`;
  return (
    <>
      <Section title="Your portfolio fit" note="An example, not advice">
        <p>If you bought {format(amount)} of {symbol}, {EXAMPLE_PCT}% of what you hold today:</p>
        {phone ? (
          <>
            <FitFigures symbol={symbol} score={[score(sim.before.score), score(sim.after.score)]} weight={weight} lines={rest} />
            {unpriced && <p className="st-note">{unpriced}</p>}
            <More summary="How this is calculated"><p className="st-note">{method}</p></More>
          </>
        ) : (
          <>
            <table className="dd-table">
              <thead><tr><th scope="col"><span className="sr">Figure</span></th><th scope="col">Now</th><th scope="col">After</th></tr></thead>
              <tbody>{lines.map(([name, before, after]) => <tr key={name}><th scope="row">{name}</th><td>{before}</td><td>{after}</td></tr>)}</tbody>
            </table>
            <p className="st-note">{method}{unpriced}</p>
          </>
        )}
      </Section>
      {data.kind === 'fund' && <OverlapSection data={data} owned={owned} />}
    </>
  );
};

export const PortfolioFit = ({ data }: { data: DeepDiveResponse }) => {
  const { signedIn, positions } = usePortfolio();
  const what = data.kind === 'fund' ? 'how much of this fund you already own and what buying it would change' : 'what buying this stock would change in your risk score, sectors and currencies';
  if (signedIn && positions.items.length > 0) return <Fit data={data} />;
  if (signedIn && positions.status === 'loading') return <Section title="Your portfolio fit"><div className="fin-skel" role="status" aria-label="Loading your positions"><i className="dash-bone" aria-hidden="true" /></div></Section>;
  return (
    <Section title="Your portfolio fit">
      <p>{signedIn ? (positions.status === 'error' ? 'Your positions could not be loaded.' : `Add a position to see ${what}.`) : <><Link to="/dashboard">Sign in</Link> to see {what}.</>}</p>
    </Section>
  );
};
