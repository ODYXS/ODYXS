// The lower part of the Stock Deep-Dive: only what applies to this ticker. The user's position and the note "Why I bought this", the target entry
// price of a watched ticker, the stories of today's brief that mention it, and a link that takes a question about it to Ask AI.
import { useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import { MASKED } from '../../lib/currency';
import { NOTE_MAX, summarise } from '../../lib/portfolio';
import type { Position, WatchlistItem } from '../../lib/portfolio';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { currencyLabel } from '../dashboard/entryMath';
import { formatBuyDate, groupPositions } from '../dashboard/positionGroups';
import { SignedPct } from '../dashboard/Signed';
import { useBrief } from '../newsletter/useBrief';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { openQuickJump } from '../search/quickJumpStore';
import { askQuestion, parsePrice, targetState } from './stockMath';

const NA = <span className="dash-na">&mdash;<span className="sr"> not available</span></span>;

const Note = ({ lot, dated }: { lot: Position; dated: boolean }) => {
  const { positions } = usePortfolio();
  const phone = usePhone();
  const id = useId();
  const [text, setText] = useState<string | null>(null); // null = reading
  const [edited, setEdited] = useState(false); // the form has been open: its button takes the keyboard back
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || text === null) return;
    setBusy(true);
    const { id: lotId, created_at: _created, ...rest } = lot;
    const result = await positions.update(lotId, { ...rest, note: text });
    setBusy(false);
    setProblem(result.ok ? null : result.fieldErrors?.note ?? result.message);
    if (result.ok) setText(null);
  };

  if (text === null) {
    return (
      <p className="st-why">
        {lot.note && <q>{lot.note}</q>}
        {lot.note && dated && <span className="st-sub">Bought {formatBuyDate(lot.buy_date)}</span>}
        <button type="button" className="st-link" autoFocus={edited} aria-label={phone && !lot.note ? 'Add why I bought this' : undefined} onClick={() => { setEdited(true); setText(lot.note ?? ''); }}>{lot.note ? <>Edit<span className="sr"> why I bought this</span></> : phone ? 'Add a note' : 'Add why I bought this'}</button>
      </p>
    );
  }
  return (
    <form className="st-form" onSubmit={(e) => void save(e)}>
      <label htmlFor={id}>Why I bought this</label>
      <div className="dash-field"><input id={id} autoFocus type="text" value={text} maxLength={NOTE_MAX} readOnly={busy} autoComplete="off" placeholder="One line to read again later" onChange={(e) => setText(e.target.value)} /></div>
      <Pill size="compact" type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Save'}</Pill>
      <Pill size="compact" variant="ghost" disabled={busy} onClick={() => { setText(null); setProblem(null); }}>Cancel</Pill>
      {problem && <p className="dash-err" role="alert">{problem}</p>}
    </form>
  );
};

const Holding = ({ ticker }: { ticker: string }) => {
  const { positions, quotes, extras8 } = usePortfolio();
  const { currency, rates, format, hidden } = useCurrency();
  const { pathname } = useLocation();
  const phone = usePhone();
  const { group, total } = useMemo(() => {
    const { rows, netWorth } = summarise(positions.items, quotes, rates ?? {}, currency);
    return { group: groupPositions(rows.filter((r) => r.position.ticker === ticker), quotes)[0], total: netWorth };
  }, [positions.items, quotes, rates, currency, ticker]);
  if (!group) return null;

  const { valuation: v, lots, quantity } = group;
  const noted = lots.filter((l) => l.position.note);
  const latest = lots.reduce((a, b) => (b.position.buy_date > a.position.buy_date ? b : a));
  const holdings = `${pathname.endsWith('/dashboard') ? pathname : '/dashboard'}?tab=holdings`; // the dev dashboard keeps its own page
  const share = v.stale || !(total > 0) ? null : (v.marketValue / total) * 100;
  // phones show value and gain first, so they say "3 shares" and "87% of portfolio" where the column headings are not seen
  const tail = (text: string) => phone && <span aria-hidden="true"> {text}</span>;
  const dt = phone ? 'sr' : undefined;
  const figures = {
    value: <div key="value" className="st-own-value"><dt className={dt}>Value</dt><dd>{v.stale ? NA : format(v.marketValue)}</dd></div>,
    shares: <div key="shares" className="st-own-shares"><dt className={dt}>Shares</dt><dd>{hidden ? MASKED : new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(quantity)}{tail(quantity === 1 ? 'share' : 'shares')}</dd></div>,
    share: <div key="share" className="st-own-part"><dt className={dt}>Of portfolio</dt><dd>{share === null ? NA : `${share.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`}{tail('of portfolio')}</dd></div>,
    gain: <div key="gain" className="st-own-gain"><dt className={dt}>Gain</dt><dd>{v.stale || v.gainPct === null ? NA : <SignedPct value={v.gainPct} />}</dd></div>,
  };
  return (
    <section className="st-sec st-own" aria-labelledby="stock-own">
      <div className="st-sec-h"><h3 id="stock-own">Your position</h3><Link className="st-link" to={holdings} aria-label={phone ? 'See in Holdings' : undefined}>{phone ? <>Holdings<Icon name="arrowRight" /></> : 'See in Holdings'}</Link></div>
      <dl className="st-figs">
        {phone ? [figures.value, figures.gain, figures.shares, figures.share] : [figures.value, figures.shares, figures.share, figures.gain]}
      </dl>
      {phone && share !== null && <span className="st-own-bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(100, share) / 100})` }} /></span>}
      {extras8 && (noted.length > 0 ? noted : [latest]).map((l) => <Note key={l.position.id} lot={l.position} dated={noted.length > 1} />)}
    </section>
  );
};

const Target = ({ item, currency, price }: { item: WatchlistItem; currency: string; price: number | null }) => {
  const { watchlist } = usePortfolio();
  const id = useId();
  const saved = item.target_price ?? null;
  const [text, setText] = useState(saved === null ? '' : String(saved));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const state = targetState(price, saved);

  const put = async (next: number | null) => {
    if (busy) return;
    setBusy(true);
    const result = await watchlist.setTarget(item.id, next);
    setBusy(false);
    setProblem(result.ok ? null : result.message);
    if (result.ok && next === null) setText('');
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void put(text.trim() === '' ? null : parsePrice(text) ?? NaN); // NaN: refused with its own message
  };

  return (
    <section className="st-sec">
      <form className="st-form" noValidate onSubmit={save}>
        <label htmlFor={id}>Target entry price, {currencyLabel(currency)}</label>
        <div className="dash-field">
          <input id={id} type="text" inputMode="decimal" value={text} readOnly={busy} autoComplete="off" placeholder="None" aria-invalid={problem ? true : undefined} aria-describedby={`${id}-s`} onChange={(e) => { setText(e.target.value); setProblem(null); }} />
        </div>
        <Pill size="compact" type="submit" disabled={busy}>Save</Pill>
        {saved !== null && <Pill size="compact" variant="ghost" disabled={busy} onClick={() => void put(null)}>Clear</Pill>}
      </form>
      <p id={`${id}-s`} className={problem ? 'dash-err' : 'st-sub'} role="status">
        {problem ?? (state === null ? '' : state.kind === 'at' ? 'The price is at your target or under it.' : `The price is ${state.pct.toFixed(1)}% above your target.`)}
      </p>
    </section>
  );
};

const MAX_STORIES = 3;

const InBrief = ({ ticker }: { ticker: string }) => {
  const { data } = useBrief();
  const stories = (data?.stories ?? []).filter((s) => s.tickers.some((t) => t.toUpperCase() === ticker)).slice(0, MAX_STORIES);
  if (stories.length === 0) return null;
  return (
    <section className="st-sec" aria-labelledby="stock-brief">
      <h3 id="stock-brief">In today's brief</h3>
      <ul className="st-stories">{stories.map((s) => <li key={s.id}><Link to="/brief">{s.headline}</Link></li>)}</ul>
    </section>
  );
};

// currency and price: the ticker's own, null until a quote is there
export const StockContext = ({ ticker, item, currency, price }: { ticker: string; item?: WatchlistItem; currency: string | null; price: number | null }) => {
  const { extras8 } = usePortfolio();
  return (
    <>
      <Holding ticker={ticker} />
      {extras8 && item && currency && <Target key={item.id} item={item} currency={currency} price={price} />}
      <InBrief ticker={ticker} />
      {/* the bar opens over the sheet with the question typed in; the reader sends it */}
      <div className="st-sec"><Pill size="compact" className="st-ask" aria-haspopup="dialog" onClick={(e) => openQuickJump(e.currentTarget as HTMLElement, askQuestion(ticker))}>Ask AI about {ticker}</Pill></div>
    </>
  );
};
