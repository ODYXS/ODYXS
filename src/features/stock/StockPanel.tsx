// The Stock Deep-Dive view: a panel that slides over from the right, the whole screen on a phone. Header, chart, six market figures, then what the
// rest of the site knows about this stock (StockContext.tsx). Tab stays inside, Escape and the scrim close it, the page behind does not scroll,
// and the focus goes back to whatever opened it.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import type { Quote, StockDetail } from '../../lib/apiTypes';
import { regionOfTicker } from '../../lib/portfolio';
import { readPrefs, STOCK_RANGES, useRemember } from '../../lib/prefs';
import type { StockRange } from '../../lib/prefs';
import '../../theme/stock.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useNames } from '../dashboard/data/useNames';
import { publicPrice, toneOf } from '../dashboard/dashboardMath';
import { fullDate } from '../dashboard/evolutionMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { Signed, SignedPct } from '../dashboard/Signed';
import { positionDialogOpen, usePositionDialog } from '../dashboard/usePositionDialog';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { StockChart } from './StockChart';
import { StockContext } from './StockContext';
import type { StockPanelProps } from './StockSheet';
import { chartSpan, compactCount, compactMoney, HOUR_TEXT, isIntraday, pointLabel, RANGE_WORDS, rangePct, scrubAt, shownPrice, volumeMultiple, withLatest, zoneLabel } from './stockMath';
import { useStockDetail, useStockSeries } from './useStockData';
import type { StockSeries } from './useStockData';
import { stockOpener, useStockSheet } from './useStockSheet';

const RANGE_OPTIONS = STOCK_RANGES.map((value) => ({ value, label: value.toUpperCase() }));
const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),[tabindex="0"]';

const NA = ({ why = 'not available' }: { why?: string }) => <span className="dash-na">&mdash;<span className="sr"> {why}</span></span>;

const Chart = ({ ticker, series, range, loading, failed, retry, target, quote }: { ticker: string; series: StockSeries | null; range: StockRange; loading: boolean; failed: boolean; retry: () => void; target: number | null; quote: Pick<Quote, 'price' | 'asOf'> | null }) => {
  const { convert, currency } = useCurrency();
  const [active, setActive] = useState<number | null>(null);
  const rate = series ? convert(1, series.currency) : null;
  const shown = rate === null ? series?.currency ?? currency : currency;
  const points = useMemo(() => withLatest(series, quote).map((p) => ({ t: p.t, c: p.c * (rate ?? 1) })), [series, rate, quote?.price, quote?.asOf]);
  const drawn = series?.range ?? range;
  const previous = drawn === '1d' && series?.previousClose != null ? series.previousClose * (rate ?? 1) : null;
  const goal = target === null ? null : target * (rate ?? 1);
  const at = scrubAt(points, active, previous);

  if (failed) {
    return (
      <div className="st-chart st-empty">
        <p role="alert">No chart for this range right now.</p>
        <Pill size="compact" onClick={retry}>Try again</Pill>
      </div>
    );
  }
  if (!series || !at) {
    return (
      <div className="st-chart" role="status" aria-label={loading ? 'Loading the chart' : undefined}>
        <p className="st-read">{loading ? <i className="dash-bone" aria-hidden="true" /> : 'No prices for this range.'}</p>
        <div className="st-plot st-plot-skel" aria-hidden="true"><i className="dash-bone" /></div>
      </div>
    );
  }
  const when = pointLabel(at.t, drawn, series.timeZone);
  const since = previous === null ? `since ${isIntraday(drawn) ? pointLabel(points[0].t, drawn, series.timeZone) : fullDate(points[0].t)}` : 'since the previous close';
  const change = at.pct === null ? '' : `, ${at.pct >= 0 ? 'up' : 'down'} ${Math.abs(at.pct).toFixed(2)}% ${since}`;
  const notes = [
    isIntraday(drawn) ? zoneLabel(series.timeZone) : drawn === '5y' ? 'Weekly closes' : 'Daily closes',
    shown !== series.currency && "converted at today's rate",
    goal !== null && !chartSpan(points, previous, goal).targetFits && `your target, ${publicPrice(goal, shown)}, is outside this chart`,
  ].filter(Boolean).join(' · ');
  return (
    <div className="st-chart" aria-busy={loading}>
      <p className="st-read">
        <b>{publicPrice(at.price, shown)}</b>
        {at.pct !== null && <SignedPct value={at.pct} />}
        <span>{active === null ? since : when}</span>
      </p>
      <StockChart points={points} range={drawn} timeZone={series.timeZone} previousClose={previous} target={goal} tone={toneOf(at.pct ?? 0)} active={active} onActive={setActive} dim={loading}
        label={`${ticker} price over ${RANGE_WORDS[drawn]}. Use the arrow keys to move between points.`} valueText={`${when}: ${publicPrice(at.price, shown)}${change}`} />
      <p className="st-note">{notes}</p>
    </div>
  );
};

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
            <span className="st-ends"><span>{money(low)}</span><span className="sr"> to </span><span>{money(high)}</span></span>
            {at !== null && <span className="st-bar" role="img" aria-label={`The price is ${Math.round(at)}% of the way up`}><i style={{ left: `${at}%` }} /></span>}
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
      <Metric name="Market cap">{detail.marketCap === null ? <NA why={fund ? 'not available for a fund' : undefined} /> : cap === null ? compactMoney(detail.marketCap, detail.currency) : compactMoney(cap, currency)}</Metric>
      {bar('52-week range', detail.week52Low, detail.week52High)}
      {fund
        ? <Metric name="Dividend yield" sub={detail.dividendYield !== null && 'last 12 months'}>{detail.dividendYield === null ? <NA why="no dividend found over the last 12 months" /> : `${detail.dividendYield.toFixed(2)}%`}</Metric>
        : <Metric name="P/E ratio">{detail.pe === null ? <NA /> : detail.pe.toFixed(1)}</Metric>}
      <Metric name="Next earnings" sub={next && [next.hour && HOUR_TEXT[next.hour], next.epsEstimate !== null && `EPS estimate ${next.epsEstimate.toFixed(2)}`].filter(Boolean).join(' · ')}>
        {next ? fullDate(next.date) : <NA why={fund ? 'a fund has no earnings date' : undefined} />}
      </Metric>
    </dl>
  );
};

const Body = ({ ticker }: { ticker: string }) => {
  const { signedIn, watchlist, buyNext, quotes, extras8 } = usePortfolio();
  useLivePrices();
  const { convert, currency } = useCurrency();
  const { status, detail, retry } = useStockDetail(ticker);
  const [range, setRange] = useState<StockRange>(() => readPrefs().stockRange ?? '1d');
  useRemember('stockRange', range);
  const chart = useStockSeries(ticker, range, status !== 'unknown');
  const known = useNames([])[ticker]; // a name some list already asked for: shown while the rest loads
  const positionDialog = usePositionDialog();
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
    setSaid(result.ok ? { bad: false, text: queued ? 'Removed from Buy Next.' : 'Added to Buy Next. See what it would change in My Plan.' } : { bad: true, text: result.fieldErrors?.ticker ?? result.message });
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
  return (
    <>
      <header className="st-head">
        <h2 id="stock-title">{name ?? ticker}</h2>
        <p className="st-id"><b>{ticker}</b>{[detail?.exchange, quote?.currency].filter(Boolean).map((x) => ` · ${x}`).join('')}</p>
        {quote && price && moved !== null ? (
          <p className="st-price">
            <b>{price.text}</b>
            {price.native && <span className="st-native">{price.native}</span>}
            <Signed tone={toneOf(quote.changePct)}>
              {quote.changePct > 0 ? '+' : ''}{publicPrice(moved, price.native === null ? quote.currency : currency)} ({Math.abs(quote.changePct).toFixed(2)}%) <span className="sr">on the day</span>
            </Signed>
          </p>
        ) : <p className="st-price" role="status" aria-label="Loading the price"><i className="dash-bone dash-bone-lg" aria-hidden="true" /></p>}
        <div className="st-actions">
          <Pill variant="primary" size="compact" aria-haspopup="dialog" onClick={(e) => (signedIn ? positionDialog.open({ ticker, kind: quote?.type, opener: e.currentTarget as HTMLElement }) : setPrompt(true))}>+ Add position</Pill>
          <Pill size="compact" aria-pressed={!!item} disabled={busy || (signedIn && watchlist.status === 'loading')} title={item ? 'Remove from your watchlist' : undefined} onClick={() => void watch()}>
            {item ? 'Watching' : 'Watch'}
          </Pill>
          <Pill size="compact" aria-pressed={!!queued} disabled={busy || (signedIn && buyNext.status === 'loading')} title={queued ? 'Remove from Buy Next' : undefined} onClick={() => void queue()}>
            {queued ? 'In Buy Next' : 'Add to Buy Next'}
          </Pill>
        </div>
        <p className={`st-said${said?.bad ? ' bad' : ''}`} role="status">
          {prompt && !signedIn ? <>Sign in to keep {ticker} in your portfolio or lists. <Link to="/dashboard">Sign in</Link></> : said?.text}
        </p>
      </header>

      <section className="st-sec" aria-label="Price chart">
        <RadioGroup label="Time range" value={range} options={RANGE_OPTIONS} onChange={setRange} />
        <Chart key={range} ticker={ticker} series={chart.series} range={range} loading={chart.loading} failed={chart.failed} retry={chart.retry} target={target} quote={quote} />
      </section>

      {detail && quote ? <Metrics detail={detail} price={quote.price} /> : (
        status === 'loading' ? <div className="st-metrics st-metrics-skel" role="status" aria-label="Loading the figures">{RANGE_OPTIONS.map((o) => <div key={o.value} aria-hidden="true"><i className="dash-bone dash-bone-sm" /><i className="dash-bone" /></div>)}</div>
          : <p className="st-said">The market figures could not be loaded. <button type="button" className="st-link" onClick={retry}>Try again</button></p>
      )}

      <StockContext ticker={ticker} item={item} currency={quote?.currency ?? null} price={quote?.price ?? null} />

      {quote && <p className="st-note">Price of {new Date(quote.asOf).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, your time. Not financial advice.</p>}
    </>
  );
};

export const StockPanel = ({ ticker, open, onGone }: StockPanelProps) => {
  const { close } = useStockSheet();
  const [params] = useSearchParams();
  const panel = useRef<HTMLElement>(null);
  const latest = useRef(close);
  latest.current = close;
  const fromWatchlist = params.get('tab') === 'watchlist' || !!stockOpener()?.closest('#dash-panel-watchlist');
  const [back, setBack] = useState(''); // fixed on opening: the address has already changed while the panel slides out
  if (open && !back) setBack(fromWatchlist ? 'Back to Watchlist' : 'Back');

  useEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    // pin the page behind; on the way out it is put back, unless a link of the sheet has gone to another page
    const root = document.documentElement;
    const [y, path] = [window.scrollY, window.location.pathname];
    document.body.style.top = `${-y}px`;
    root.classList.add('st-lock');
    el.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || positionDialogOpen()) return; // the chart, or the dialog above, took this key
      if (e.key === 'Escape') {
        e.preventDefault();
        return latest.current();
      }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null && x.tabIndex >= 0);
      const [first, last] = [items[0], items[items.length - 1]];
      const now = document.activeElement;
      if (!el.contains(now)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && (now === first || now === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('keydown', keys);
      root.classList.remove('st-lock');
      document.body.style.top = '';
      if (window.location.pathname === path) window.scrollTo({ top: y, behavior: 'instant' });
      const opener = stockOpener();
      (opener?.isConnected ? opener : document.getElementById('main'))?.focus({ preventScroll: true });
    };
  }, [open]);

  // without motion there is no animationend to wait for
  useEffect(() => {
    if (!open && panel.current && getComputedStyle(panel.current).animationName === 'none') onGone();
  }, [open, onGone]);

  return createPortal(
    <div className="st-ov" data-open={open || undefined} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section ref={panel} className="st-panel" role="dialog" aria-modal="true" aria-labelledby="stock-title" tabIndex={-1} onAnimationEnd={(e) => e.target === e.currentTarget && !open && onGone()}>
        <div className="st-bar-top">
          <button type="button" className="st-back" onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>{back}
          </button>
          <button type="button" className="st-close" aria-label="Close" onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <Body key={ticker} ticker={ticker} />
      </section>
    </div>,
    document.body,
  );
};

export default StockPanel;
