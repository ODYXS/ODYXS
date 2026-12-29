// Watchlist: inline add form (ticker only, checked against the market before it is added) and one calm row per item: name, month sparkline, price in
// the display currency, day change, and a pill when the price is near the target. The whole row opens the Stock Deep-Dive, where the item is
// removed and its target set. Separate from positions. The ticker field suggests matches while typing.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { Sparkline } from '../../components/charts/Sparkline';
import type { SparklineTone } from '../../components/charts/Sparkline';
import type { Quote, SearchResult } from '../../lib/apiTypes';
import { validateWatchlistTicker } from '../../lib/portfolio';
import type { WatchlistItem } from '../../lib/portfolio';
import '../../theme/watchlist.css';
import { shownPrice, targetPill, targetState } from '../stock/stockMath';
import { useStockSheet } from '../stock/useStockSheet';
import { useCurrency } from './data/CurrencyContext';
import { useMarketCheck } from './data/useMarketCheck';
import { seedName, useNames } from './data/useNames';
import type { MutationResult, RowsStatus } from './data/useOwnedRows';
import { useSymbolHistory } from './data/usePortfolioHistory';
import { SEARCH_MAX } from './data/useSymbolSearch';
import { toneOf } from './dashboardMath';
import { NOT_FOUND_MESSAGE, OFFLINE_MESSAGE } from './marketCheck';
import { previewHint, Spin } from './MarketHint';
import { SignedPct } from './Signed';
import { TickerCombobox } from './TickerCombobox';

// the curve takes the colour of the day change printed beside it, rounded the same way; no figure, no colour
const TONES = { gain: 'success', loss: 'danger', flat: 'neutral' } as const;
const dayTone = (pct: number | null | undefined): SparklineTone => (typeof pct === 'number' && Number.isFinite(pct) ? TONES[toneOf(pct)] : 'neutral');

type WatchlistSectionProps = {
  items: WatchlistItem[];
  quotes: Record<string, Quote>;
  status: RowsStatus;
  error: string | null;
  onAdd: (ticker: string) => Promise<MutationResult>;
  onRemove?: (id: string) => Promise<MutationResult>; // not used here any more: removing is in the Stock Deep-Dive
};

export const WatchlistSection = ({ items, quotes, status, error, onAdd }: WatchlistSectionProps) => {
  const [ticker, setTicker] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'add' | null>(null); // asking the market, or saving
  const { open } = useStockSheet();
  const { convert, currency } = useCurrency();
  const [listOpen, setListOpen] = useState(false); // the suggestion panel is on screen: the preview line waits
  const { lookup, preview, onBlur } = useMarketCheck(ticker);
  const names = useNames([...items.map((i) => i.ticker), ...(preview !== null && preview !== 'checking' && preview.kind === 'found' ? [ticker] : [])]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // one month of closes for the row sparklines: one request, no polling; a failure just leaves the sparklines out
  const { histories } = useSymbolHistory(status === 'ready' ? items.map((i) => i.ticker) : [], '1m');

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    const v = validateWatchlistTicker(ticker);
    if (!v.ok) return setProblem(v.errors.ticker);
    setBusy('check');
    const found = await lookup(v.value.ticker);
    if (!alive.current) return;
    if (found.kind !== 'found') {
      setBusy(null);
      return setProblem(found.kind === 'failed' ? OFFLINE_MESSAGE : NOT_FOUND_MESSAGE);
    }
    setBusy('add');
    const result = await onAdd(ticker);
    setBusy(null);
    if (result.ok) setTicker('');
    else setProblem(result.fieldErrors?.ticker ?? result.message);
  };

  const { node: hint, bad } = problem || listOpen ? { node: null, bad: false } : previewHint(preview, names[ticker.trim().toUpperCase()]);

  const pickSuggestion = (r: SearchResult) => {
    seedName(r.symbol, r.name);
    setTicker(r.symbol);
    setProblem(null);
  };

  return (
    <section className="glass-card lg dash-card" aria-labelledby="watch-title">
      <h2 id="watch-title" className="dash-h">Watchlist</h2>
      <form className="dash-watch-form" noValidate onSubmit={(e) => void add(e)}>
        <div className="dash-field">
          <label htmlFor="watch-ticker" className="sr">Ticker to watch</label>
          <TickerCombobox id="watch-ticker" value={ticker} readOnly={busy !== null} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="Ticker or company name"
            aria-invalid={problem ? true : undefined} aria-describedby={[problem && 'watch-err', 'watch-hint'].filter(Boolean).join(' ')} onChange={(v) => { setTicker(v); setProblem(null); }} onPick={pickSuggestion} onOpenChange={setListOpen} onBlur={onBlur} />
        </div>
        <Pill variant="primary" type="submit" disabled={busy !== null}>{busy === 'check' ? 'Checking...' : 'Add'}</Pill>
      </form>
      <p id="watch-hint" className={`dash-hint${bad ? ' bad' : ''}`} role="status">{busy === 'check' ? <><Spin />Checking the market</> : hint}</p>
      {problem && <p id="watch-err" className="dash-err" role="alert">{problem}</p>}

      {status === 'loading' && <div className="dash-skel-list" role="status" aria-busy="true" aria-label="Loading watchlist"><i /><i /></div>}
      {status === 'error' && <p className="dash-err" role="alert">{error ?? 'Could not load your watchlist.'}</p>}
      {status === 'ready' && items.length === 0 && <p className="dash-empty-line">Nothing on your watchlist yet. Add a ticker to follow its price.</p>}
      {status === 'ready' && items.length > 0 && Object.keys(histories).length > 0 && <p className="dash-note-sm wl-cap">Curves: last month &middot; Change: today</p>}
      {status === 'ready' && items.length > 0 && (
        <ul className="wl">
          {items.map((item) => {
            const q = quotes[item.ticker];
            const price = q && shownPrice(q.price, q.currency, currency, convert);
            const target = targetPill(targetState(q?.price, item.target_price)); // both in the ticker's own currency
            const closes = histories[item.ticker.toUpperCase()]?.points.map((pt) => pt.c);
            return (
              <li key={item.id} className="wl-row">
                <button type="button" className="wl-open" aria-haspopup="dialog" onClick={(e) => open(item.ticker, e.currentTarget)}>
                  <b>{item.ticker}</b>
                  <span className="wl-name">{names[item.ticker.toUpperCase()]}</span>
                  <span className="wl-tag">{item.region}{q && ` · ${q.currency}`}</span>
                  {target && <span className="wl-target">{target}</span>}
                </button>
                <span className="wl-spark" aria-hidden="true">
                  {closes && closes.length > 1 && <Sparkline data={closes} label={`${item.ticker} over the last month`} tone={dayTone(q?.changePct)} height={28} area={false} interactive={false} />}
                </span>
                <span className="wl-fig">
                  {q && price ? (
                    <>
                      <b>{price.text}</b>
                      {price.native && <span className="wl-native">{price.native}</span>}
                      <span className="wl-pct"><SignedPct value={q.changePct} /></span>
                    </>
                  ) : <span className="dash-na">&mdash;<span className="sr"> no live price</span></span>}
                </span>
                <svg className="wl-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
