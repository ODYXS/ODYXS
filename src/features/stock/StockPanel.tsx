// The Stock Deep-Dive view, in the shared sheet (SheetShell.tsx). Header, then three tabs: the chart, the market figures and what the rest of the site knows about this stock (StockContext.tsx);
// its accounts (Financials.tsx) and a closer look (DeepDive.tsx), each asked for when first opened.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { LiquidTabs } from '../../components/LiquidTabs';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import { formatPct } from '../../lib/currency';
import type { StockDetail } from '../../lib/apiTypes';
import { regionOfTicker } from '../../lib/portfolio';
import { readPrefs, STOCK_RANGES, useRemember } from '../../lib/prefs';
import type { StockRange } from '../../lib/prefs';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useNames } from '../dashboard/data/useNames';
import { publicPrice, toneOf } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { Signed } from '../dashboard/Signed';
import { usePositionDialog } from '../dashboard/usePositionDialog';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { DeepDive } from './DeepDive';
import { Financials } from './Financials';
import { PriceChart } from './PriceChart';
import { SheetShell } from './SheetShell';
import { StockContext } from './StockContext';
import type { StockPanelProps } from './StockSheet';
import { compactCount, compactMoney, HOUR_TEXT, rangePct, shownPrice, volumeMultiple } from './stockMath';
import { useStockDetail, useStockSeries } from './useStockData';
import { stockOpener, useStockSheet } from './useStockSheet';
import type { SheetState } from './useStockSheet';

const RANGE_OPTIONS = STOCK_RANGES.map((value) => ({ value, label: value.toUpperCase() }));

const NA = ({ why = 'not available' }: { why?: string }) => <span className="dash-na">&mdash;<span className="sr"> {why}</span></span>;

const Metric = ({ name, children, sub }: { name: string; children: ReactNode; sub?: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}{sub && <span className="st-sub">{sub}</span>}</dd>
  </div>
);

const Metrics = ({ detail, price }: { detail: StockDetail; price: number }) => {
  const { convert, currency } = useCurrency();
  const money = (n: number) => shownPrice(n, detail.currency, currency, convert).text;
  const bar = (name: string, low: number | null, high: number | null) => {
    const at = rangePct(price, low, high);
    return (
      <Metric name={name}>
        {low === null || high === null ? <NA /> : (
          <>
            {at !== null && <span className="st-bar" role="img" aria-label={`The price is ${Math.round(at)}% of the way up`}><i style={{ left: `${at}%` }} /></span>}
            <span className="st-ends"><span><span className="sr">Low </span>{money(low)}</span><span><span className="sr">High </span>{money(high)}</span></span>
          </>
        )}
      </Metric>
    );
  };
  const times = volumeMultiple(detail.volume, detail.avgVolume);
  const cap = detail.marketCap === null ? null : convert(detail.marketCap, detail.currency);
  const next = detail.nextEarnings;
  const fund = detail.type === 'ETF';
  return (
    <dl className="st-metrics">
      <Metric name="Volume" sub={detail.volume !== null && times && `${times} average`}>{detail.volume === null ? <NA /> : compactCount(detail.volume)}</Metric>
      {bar('Day range', detail.dayLow, detail.dayHigh)}
      {!(fund && detail.marketCap === null) && <Metric name="Market cap">{detail.marketCap === null ? <NA /> : cap === null ? compactMoney(detail.marketCap, detail.currency) : compactMoney(cap, currency)}</Metric>}
      {bar('52-week range', detail.week52Low, detail.week52High)}
      {fund
        ? <Metric name="Dividend yield" sub={detail.dividendYield !== null && 'last 12 months'}>{detail.dividendYield === null ? <NA why="no dividend found over the last 12 months" /> : `${detail.dividendYield.toFixed(2)}%`}</Metric>
        : <Metric name="P/E ratio">{detail.pe === null ? <NA /> : detail.pe.toFixed(1)}</Metric>}
      {!(fund && !next) && <Metric name="Next earnings" sub={next && [next.hour && HOUR_TEXT[next.hour], next.epsEstimate !== null && `EPS estimate ${next.epsEstimate.toFixed(2)}`].filter(Boolean).join(' · ')}>
        {next ? fullDate(next.date) : <NA />}
      </Metric>}
    </dl>
  );
};

type StockTab = 'overview' | 'more' | 'deep';

const Body = ({ ticker }: { ticker: string }) => {
  const { signedIn, watchlist, buyNext, quotes, extras8 } = usePortfolio();
  useLivePrices();
  const phone = usePhone();
  const { convert, currency } = useCurrency();
  const { status, detail, retry } = useStockDetail(ticker);
  const [range, setRange] = useState<StockRange>(() => readPrefs().stockRange ?? '1d');
  useRemember('stockRange', range);
  const chart = useStockSeries(ticker, range, status !== 'unknown');
  const known = useNames([])[ticker]; // a name some list already asked for: shown while the rest loads
  const positionDialog = usePositionDialog();
  const first = (useLocation().state as SheetState)?.tab ?? 'overview'; // back from a holding: the fund's details again
  const [tab, setTab] = useState<StockTab>(first);
  const [opened, setOpened] = useState<StockTab[]>(first === 'overview' ? [] : [first]); // the second and third tabs ask for their figures the first time they are opened
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState(false); // signed out and asked for something that needs an account
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);

  const item = watchlist.items.find((w) => w.ticker === ticker);
  const quote = quotes[ticker] ?? detail;
  const name = detail?.name ?? known;
  const target = extras8 ? item?.target_price ?? null : null;

  const watch = async () => {
    if (busy) return;
    if (!signedIn) return setPrompt(true);
    setBusy(true);
    setSaid(null);
    const result = item ? await watchlist.remove(item.id) : await watchlist.add(ticker);
    setBusy(false);
    setSaid(result.ok ? { bad: false, text: item ? 'Removed from your watchlist.' : 'Added to your watchlist.' } : { bad: true, text: result.fieldErrors?.ticker ?? result.message });
  };

  const queued = buyNext.items.find((b) => b.ticker === ticker);
  const queue = async () => {
    if (busy) return;
    if (!signedIn) return setPrompt(true);
    setBusy(true);
    setSaid(null);
    const result = queued ? await buyNext.remove(queued.id) : await buyNext.add({ ticker, amount: null, currency: null });
    setBusy(false);
    setSaid(result.ok ? { bad: false, text: queued ? 'Removed from Buy Next.' : 'Added to the bottom of Buy Next. See what it would change in My Plan.' } : { bad: true, text: result.fieldErrors?.ticker ?? result.message });
  };

  if (status === 'unknown') {
    return (
      <div className="st-empty st-whole">
        <h2 id="stock-title">{ticker}</h2>
        <p role="alert">{regionOfTicker(ticker) ? 'We could not find this ticker on the market. Check the symbol.' : 'This market is not covered yet. ODYXS follows US listings and euro-area exchanges.'}</p>
        {item && <Pill size="compact" onClick={() => void watch()} disabled={busy}>Remove from watchlist</Pill>}
      </div>
    );
  }
  if (status === 'error' && !quote) {
    return (
      <div className="st-empty st-whole">
        <h2 id="stock-title">{ticker}</h2>
        <p role="alert">Could not load {ticker}. Check your connection.</p>
        <Pill onClick={() => { retry(); chart.retry(); }}>Try again</Pill>
      </div>
    );
  }

  const price = quote && shownPrice(quote.price, quote.currency, currency, convert);
  const moved = quote && (convert(quote.change, quote.currency) ?? quote.change);
  const fund = (detail?.type ?? quote?.type) === 'ETF';
  return (
    <>
      <header className="st-head">
        <p className="st-id"><b>{ticker}</b>{detail?.exchange && ` · ${detail.exchange}`}</p>
        <h2 id="stock-title">{name ?? ticker}</h2>
        {quote && price && moved !== null ? (
          <p className="st-price">
            <b>{price.text}</b>
            {price.native && <span className="st-native">{price.native}</span>}
            <Signed tone={toneOf(quote.changePct)}>
              {formatPct(quote.changePct)}<span className="sr">, {quote.changePct > 0 ? '+' : ''}{publicPrice(moved, price.native === null ? quote.currency : currency)} on the day</span>
            </Signed>
          </p>
        ) : <p className="st-price" role="status" aria-label="Loading the price"><i className="dash-bone dash-bone-lg" aria-hidden="true" /></p>}
        <div className="st-actions">
          <Pill variant="primary" size="compact" aria-haspopup="dialog" aria-label={phone ? 'Add position' : undefined} onClick={(e) => (signedIn ? positionDialog.open({ ticker, kind: quote?.type, opener: e.currentTarget as HTMLElement }) : setPrompt(true))}>{phone ? <><Icon name="plus" />Add</> : '+ Add position'}</Pill>
          <Pill size="compact" aria-pressed={!!item} disabled={busy || (signedIn && watchlist.status === 'loading')} title={item ? 'Remove from your watchlist' : undefined} onClick={() => void watch()}>
            {item ? 'Watching' : 'Watch'}
          </Pill>
          <Pill size="compact" aria-pressed={!!queued} disabled={busy || (signedIn && buyNext.status === 'loading')} title={queued ? 'Remove from Buy Next' : undefined} aria-label={phone && !queued ? 'Queue Buy Next' : undefined} onClick={() => void queue()}>
            {queued ? 'In Buy Next' : phone ? 'Buy Next' : 'Queue Buy Next'}
          </Pill>
        </div>
        <p className={`st-said${said?.bad ? ' bad' : ''}`} role="status">
          {prompt && !signedIn ? <>Sign in to keep {ticker} in your portfolio or lists. <Link to="/dashboard">Sign in</Link></> : said?.text}
        </p>
      </header>

      <LiquidTabs kind="tab" label="About this ticker" className="st-tabs" value={tab} onChange={(next) => { setTab(next); if (!opened.includes(next)) setOpened([...opened, next]); }}
        items={[{ value: 'overview', label: 'Overview', id: 'stock-tab-overview', controls: 'stock-panel-overview' }, { value: 'more', label: fund ? 'Fund Details' : 'Financials', id: 'stock-tab-more', controls: 'stock-panel-more' }, { value: 'deep', label: 'Deep Dive', id: 'stock-tab-deep', controls: 'stock-panel-deep' }]} />

      <div role="tabpanel" id="stock-panel-overview" aria-labelledby="stock-tab-overview" className="st-tab" data-enter={opened.length > 0 || undefined} hidden={tab !== 'overview'}>
        <section className="st-sec" aria-label="Price chart">
          <RadioGroup label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
          <PriceChart key={range} name={ticker} series={chart.series} range={range} loading={chart.loading} failed={chart.failed} retry={chart.retry} target={target} quote={quote} />
        </section>

        {detail && quote ? <Metrics detail={detail} price={quote.price} /> : (
          status === 'loading' ? <div className="st-metrics st-metrics-skel" role="status" aria-label="Loading the figures">{RANGE_OPTIONS.map((o) => <div key={o.value} aria-hidden="true"><i className="dash-bone dash-bone-sm" /><i className="dash-bone" /></div>)}</div>
            : <p className="st-said">The market figures could not be loaded. <button type="button" className="st-link" onClick={retry}>Try again</button></p>
        )}

        <StockContext ticker={ticker} item={item} currency={quote?.currency ?? null} price={quote?.price ?? null} />

        {quote && <p className="st-note">Price of {new Date(quote.asOf).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, your time. Not financial advice.</p>}
      </div>
      <div role="tabpanel" id="stock-panel-more" aria-labelledby="stock-tab-more" className="st-tab" data-enter hidden={tab !== 'more'}>{opened.includes('more') && <Financials ticker={ticker} />}</div>
      <div role="tabpanel" id="stock-panel-deep" aria-labelledby="stock-tab-deep" className="st-tab" data-enter hidden={tab !== 'deep'}>{opened.includes('deep') && <DeepDive ticker={ticker} />}</div>
    </>
  );
};

export const StockPanel = ({ ticker, open, onGone }: StockPanelProps) => {
  const { close, open: show } = useStockSheet();
  const from = (useLocation().state as SheetState)?.from; // the fund whose holdings led here
  const [params] = useSearchParams();
  const fromWatchlist = params.get('tab') === 'watchlist' || !!stockOpener()?.closest('#dash-panel-watchlist');
  const [back, setBack] = useState(''); // fixed on opening: the address has already changed while the panel slides out
  if (open && !back) setBack(fromWatchlist ? 'Back to Watchlist' : 'Back');
  return (
    <SheetShell open={open} onGone={onGone} onClose={close} titleId="stock-title" view={ticker} opener={stockOpener}
      back={from ? `Back to ${from}` : back} onBack={from ? () => show(from, stockOpener(), { tab: 'more' }) : undefined}>
      <Body key={ticker} ticker={ticker} />
    </SheetShell>
  );
};

export default StockPanel;
