// The view of the market sheet: an index, a macro gauge or a sector ETF in depth. Header, the chart, the figures worked out from its price history,
// then what is known about it: the largest companies and sectors of the fund that stands in for an index (named and dated), the state of a gauge,
// and what it has to do with the holdings (MarketFit.tsx, signed-in users with positions only). What no source gives is said in one line.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import type { MarketDetail } from '../../lib/apiTypes';
import { formatPct } from '../../lib/currency';
import { readPrefs, STOCK_RANGES, useRemember } from '../../lib/prefs';
import type { StockRange } from '../../lib/prefs';
import '../../theme/financials.css';
import '../../theme/deep-dive.css';
import '../../theme/market-sheet.css';
import { toneOf } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { Signed } from '../dashboard/Signed';
import { indexOf } from '../plan/fundLookThrough';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { LISTINGS } from '../stock/fitMath';
import { PriceChart } from '../stock/PriceChart';
import { SheetShell } from '../stock/SheetShell';
import { rangePct } from '../stock/stockMath';
import { TickerLink } from '../stock/TickerLink';
import { useStockSeries } from '../stock/useStockData';
import { hasFit, MarketFit } from './MarketFit';
import { amount, bpsOf, bpsText, GAUGES, regimeOf, YIELD } from './marketMath';
import type { MarketPanelProps } from './MarketSheet';
import { absoluteTime } from './newsletterMath';
import { fetchMarketSeries, useMarketDetail } from './useMarketDetail';
import { marketOpener, useMarketSheet } from './useMarketSheet';

const RANGE_OPTIONS = STOCK_RANGES.map((value) => ({ value, label: value.toUpperCase() }));
const KIND = { index: 'Index', gauge: 'Macro gauge', sector: 'S&P 500 sector ETF' } as const;
const NA = <span className="fin-na">n/a</span>;
const pct = (n: number, digits = 1) => `${amount(n, digits)}%`;

// General readings, true or false of any portfolio: what the user holds is in MarketFit.
const MEANING: Record<string, string> = {
  '^TNX': 'Higher yields make distant profits worth less today, which usually weighs on growth shares and real estate; lower yields do the opposite.',
  '^VIX': 'It is the swing option prices expect of the S&P 500 over the next 30 days. It tends to jump when shares fall.',
  'EURUSD=X': 'When the euro rises against the dollar, holdings priced in dollars are worth less in euros, and the other way round.',
  'GC=F': 'Gold pays no income, so it tends to do better when real yields and the dollar fall. Only a gold fund or a miner you hold would follow it.',
  'BZ=F': 'Dearer oil helps energy producers and costs airlines, transport and chemicals.',
  'BTC-USD': 'It swings several times more than share indices. Only a bitcoin fund or a company tied to it would follow it.',
};

const Section = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="st-sec">
    <div className="st-sec-h"><h3>{title}</h3>{note && <span className="st-sub">{note}</span>}</div>
    {children}
  </section>
);

const Metric = ({ name, children, sub }: { name: string; children: ReactNode; sub?: ReactNode }) => (
  <div><dt>{name}</dt><dd>{children}{sub && <span className="st-sub">{sub}</span>}</dd></div>
);

const Range = ({ name, value, low, high, show }: { name: string; value: number; low: number | null; high: number | null; show: (n: number) => string }) => {
  const at = rangePct(value, low, high);
  return (
    <Metric name={name}>
      {low === null || high === null ? NA : (
        <>
          {at !== null && <span className="st-bar" role="img" aria-label={`${Math.round(at)}% of the way from the low to the high`}><i style={{ left: `${at}%` }} /></span>}
          <span className="st-ends"><span><span className="sr">Low </span>{show(low)}</span><span><span className="sr">High </span>{show(high)}</span></span>
        </>
      )}
    </Metric>
  );
};

// a change in the figure's own way: basis points for the yield, percent for the rest
const Move = ({ detail: d, value }: { detail: MarketDetail; value: number | null }) => {
  if (value === null) return NA;
  const bps = bpsOf(d.value, value);
  return d.symbol === YIELD ? <Signed tone={toneOf(bps, 1)}>{bpsText(bps)}</Signed> : <Signed tone={toneOf(value)}>{formatPct(value)}</Signed>;
};

const showOf = ({ symbol, kind }: { symbol: string; kind?: MarketDetail['kind'] }) => GAUGES[symbol]?.show ?? ((n: number) => `${kind === 'sector' ? '$' : ''}${amount(n)}`);

const Stats = ({ detail: d }: { detail: MarketDetail }) => {
  const show = showOf(d);
  const level = (n: number | null) => (n === null ? NA : show(n));
  return (
    <dl className="st-metrics">
      <Metric name="Open">{level(d.opened)}</Metric>
      <Metric name="Previous close">{level(d.previous)}</Metric>
      <Range name="Day range" value={d.value} low={d.dayLow} high={d.dayHigh} show={show} />
      <Range name="52-week range" value={d.value} low={d.low52} high={d.high52} show={show} />
      <Metric name="Year to date"><Move detail={d} value={d.ytd} /></Metric>
      <Metric name="One year"><Move detail={d} value={d.y1} /></Metric>
      <Metric name="Realised volatility" sub={d.volatility !== null && 'a year, from the last year of daily changes'}>{d.volatility === null ? NA : d.symbol === YIELD ? `${amount(d.volatility, 0)} bps` : pct(d.volatility)}</Metric>
      {d.kind === 'gauge' ? (
        <Metric name="52-week percentile" sub={d.percentile !== null && `higher than ${Math.round(d.percentile)}% of the year's closes`}>
          {d.percentile === null ? NA : <span className="st-bar" aria-hidden="true"><i style={{ left: `${d.percentile}%` }} /></span>}
        </Metric>
      ) : <Metric name="Dividend yield" sub={d.dividend && `last 12 months, paid by ${d.dividend.of}`}>{d.dividend ? pct(d.dividend.pct, 2) : NA}</Metric>}
    </dl>
  );
};

const Regime = ({ detail: d }: { detail: MarketDetail }) => {
  const regime = regimeOf(d.symbol, d.value, d.percentile);
  return (
    <Section title="What it says">
      {regime && <p className="ms-regime"><b>{d.name} {showOf(d)(d.value)}</b><span className="fin-tag">{regime.label}</span></p>}
      <p>{MEANING[d.symbol]}</p>
      {regime && <p className="st-note">{regime.rule}</p>}
    </Section>
  );
};

const Companies = ({ rows, note }: { rows: [string, number][]; note: string }) => {
  const most = rows[0]?.[1] || 1;
  return (
    <Section title="Ten largest companies" note={note}>
      <ul className="fin-hold">
        {rows.map(([name, weight]) => {
          const ticker = LISTINGS[name]?.[0];
          const cells = <><span>{name}</span><span className="fin-track" aria-hidden="true"><i style={{ width: `${(weight / most) * 100}%` }} /></span><b>{pct(weight, 2)}</b></>;
          return <li key={name}>{ticker ? <TickerLink ticker={ticker} className="ms-row" label={`${name}, ${pct(weight, 2)}, open ${ticker}`}>{cells}<Icon name="chevronRight" /></TickerLink> : <div>{cells}</div>}</li>;
        })}
      </ul>
    </Section>
  );
};

const Inside = ({ detail: d }: { detail: MarketDetail }) => {
  const { fund } = d;
  if (d.kind === 'sector') {
    return (
      <>
        <Section title="In the S&P 500">
          {d.inIndex ? <p>This sector is <b>{pct(d.inIndex.pct)}</b> of the S&amp;P 500, by the weights SPY published for {fullDate(d.inIndex.asOf)}.</p> : <p>Its weight in the S&amp;P 500 is not available.</p>}
          {fund?.pe && <p>Price/earnings of {d.symbol} on next year&rsquo;s forecast: <b>{amount(fund.pe.value, 1)}</b>, published by State Street for {fullDate(fund.pe.asOf)}.</p>}
          <p><TickerLink ticker={d.symbol}>Open {d.symbol} as a fund</TickerLink></p>
          {!fund && <p className="st-note">Not available from a source open to ODYXS: its P/E, its largest companies and their weights.</p>}
        </Section>
        {fund && (
          <>
            <Companies rows={fund.holdings.rows} note={`${fund.symbol}, ${fullDate(fund.holdings.asOf)}`} />
            <p className="st-note">{fund.name} holds the S&amp;P 500 companies of this sector. Weights copied by hand on the date shown.</p>
          </>
        )}
      </>
    );
  }
  const us = fund && indexOf(fund.symbol)?.us;
  const missing = ['its P/E', ...(d.dividend ? [] : ['dividend yield']), ...(fund ? [] : ['largest companies', 'sectors']), ...(us === 100 ? [] : ['country weights'])];
  const none = <p className="st-note">Not available from a source open to ODYXS: {missing.join(', ')}.</p>;
  if (!fund) return <Section title="What is inside">{none}</Section>;
  const about = (asOf: string) => `${fund.symbol}, ${fullDate(asOf)}`;
  const widest = Math.max(...(fund.sectors?.rows.map(([, p]) => p) ?? [1]));
  return (
    <>
      <Companies rows={fund.holdings.rows} note={about(fund.holdings.asOf)} />
      {fund.sectors && (
        <Section title="Sectors" note={about(fund.sectors.asOf)}>
          <dl className="fin-bars">
            {fund.sectors.rows.map(([name, weight]) => <div key={name}><dt>{name}</dt><dd className="fin-track" aria-hidden="true"><i style={{ width: `${(weight / widest) * 100}%` }} /></dd><dd>{pct(weight)}</dd></div>)}
          </dl>
        </Section>
      )}
      <p className="st-note">{fund.name} ({fund.symbol}) tracks this index and stands in for it: these are the {fund.ofIndex ? "index's weights as its issuer publishes them" : "fund's own weights"}, copied by hand on the dates shown.{us === 100 && ' All of it is in US companies.'}</p>
      {none}
    </>
  );
};

export const MarketDetailView = ({ detail, fit }: { detail: MarketDetail; fit?: ReactNode }) => (
  <>
    <Stats detail={detail} />
    {detail.kind === 'gauge' ? <Regime detail={detail} /> : <Inside detail={detail} />}
    {fit}
    <p className="st-note">
      {detail.symbol.endsWith('=F') && 'A futures price: the series moves to the next contract when one ends, which can add a jump to the longer figures. '}
      {detail.asOf && `${detail.open ? 'Open' : 'Closed'}, as of ${absoluteTime(detail.asOf)}. `}Price changes, without dividends. Source: Yahoo Finance, an unofficial feed; quotes can be delayed. Informational, not financial advice.
    </p>
  </>
);

const Body = ({ symbol }: { symbol: string }) => {
  const { signedIn, positions } = usePortfolio();
  const { detail, failed, retry } = useMarketDetail(symbol);
  const [range, setRange] = useState<StockRange>(() => readPrefs().stockRange ?? '1d');
  useRemember('stockRange', range);
  const chart = useStockSeries(symbol, range, true, fetchMarketSeries);
  const show = showOf({ symbol, kind: detail?.kind });
  const name = detail?.name ?? symbol;
  const unit = GAUGES[symbol]?.unit;
  return (
    <>
      <header className="st-head">
        <p className="st-id"><b>{symbol}</b>{detail && ` · ${KIND[detail.kind]}`}</p>
        <h2 id="market-title">{name}</h2>
        {detail ? (
          <p className="st-price"><b>{show(detail.value)}</b>{unit && <span className="st-native">{unit}</span>}<Move detail={detail} value={detail.day} /></p>
        ) : !failed && <p className="st-price" role="status" aria-label="Loading the price"><i className="dash-bone dash-bone-lg" aria-hidden="true" /></p>}
      </header>
      <section className="st-sec" aria-label="Chart">
        <RadioGroup label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
        <PriceChart key={range} name={name} series={chart.series} range={range} loading={chart.loading} failed={chart.failed} retry={chart.retry}
          quote={detail?.asOf ? { price: detail.value, asOf: detail.asOf } : null} show={show} move={symbol === YIELD ? (value, moved) => bpsText(bpsOf(value, moved)) : undefined} />
      </section>
      {detail ? <MarketDetailView detail={detail} fit={signedIn && positions.items.length > 0 && hasFit(detail) && <MarketFit detail={detail} />} />
        : failed ? <div className="st-empty fin-none"><p role="alert">These figures could not be loaded.</p><Pill size="compact" onClick={retry}>Try again</Pill></div>
          : <div className="st-metrics st-metrics-skel" role="status" aria-label="Loading the figures">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} aria-hidden="true"><i className="dash-bone dash-bone-sm" /><i className="dash-bone" /></div>)}</div>}
    </>
  );
};

export const MarketPanel = ({ symbol, open, onGone }: MarketPanelProps) => {
  const { close } = useMarketSheet();
  return (
    <SheetShell open={open} onGone={onGone} onClose={close} titleId="market-title" back="Back" view={symbol} opener={marketOpener}>
      <Body key={symbol} symbol={symbol} />
    </SheetShell>
  );
};

export default MarketPanel;
