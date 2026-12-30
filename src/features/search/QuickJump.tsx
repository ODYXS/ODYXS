// The one Ask AI and search bar, mounted once in App: Ctrl+K / Cmd+K, the toolbar button, the account sheet and the stock sheet open it.
// Holdings, watchlist, pages and, from two characters, stock search, in one combobox; a ticker gets its actions; a question is answered in
// the same sheet, where typing then asks a follow-up (a ticker in capitals goes back to the list). Closing forgets the thread. It rises from the bottom over a frosted scrim: the input at its foot, the best result right above it. Escape, the close
// button or a press outside closes it. On a touch screen the sheet takes the focus, not the input, so the keyboard waits for a tap. While another dialog is open the shortcut is left to the browser.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { watchKeyboard } from '../../components/usePhone';
import { summarise } from '../../lib/portfolio';
import { shouldAutoFocusInput } from '../dashboard/autoFocus';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useNames, seedName } from '../dashboard/data/useNames';
import { useSymbolSearch } from '../dashboard/data/useSymbolSearch';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { riskFor } from '../dashboard/riskStore';
import { usePositionDialog } from '../dashboard/usePositionDialog';
import { askContext, askHoldings, cleanQuestion, QUESTION_MAX } from '../newsletter/askAi';
import { AskInfo, AskPreview } from '../newsletter/AskPreview';
import { useAsk } from '../newsletter/useAsk';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { useStockSheet } from '../stock/useStockSheet';
import '../../theme/dashboard.css';
import '../../theme/search.css';
import { closeQuickJump, dismissQuickJump, openQuickJump, useQuickJump } from './quickJumpStore';
import { bareTicker, isJumpKey, isQuestion, jumpItems, jumpKey, jumpRuns, sectionPath, typedTicker } from './searchMath';
import type { JumpItem } from './searchMath';

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled)';

// the Brief page keeps its tab in state, not in the address: press the tab once it is on screen
const showTab = (id: string, tries = 60) => {
  const tab = document.getElementById(id);
  if (tab) tab.click();
  else if (tries > 0) requestAnimationFrame(() => showTab(id, tries - 1));
};

const Panel = ({ opener, prefill = '' }: { opener: HTMLElement | null; prefill?: string }) => {
  const { signedIn, positions, watchlist, buyNext, quotes, quotesStatus } = usePortfolio();
  const { currency, rates, ratesStatus } = useCurrency();
  useLivePrices(); // the holding weights sent with a question, from any page
  const { open, ticker: openStock } = useStockSheet();
  const positionDialog = usePositionDialog();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState(prefill);
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState(''); // what a Buy Next row did
  const [keyboard, setKeyboard] = useState({ open: false, covered: 0 });
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const valuing = signedIn && (positions.status === 'loading' || (positions.items.length > 0 && (ratesStatus === 'loading' || quotesStatus === 'idle' || quotesStatus === 'loading')));
  const { thread, ask, retry, reset } = useAsk((stock) => ({
    ...askContext(positions.items, watchlist.items, stock, pathname),
    ...(signedIn ? { holdings: askHoldings(pricedHoldings(summarise(positions.items, quotes, rates ?? {}, currency).rows)), risk: riskFor(positions.items) } : {}),
  }), valuing);
  const held = positions.items.map((p) => p.ticker);
  const watched = watchlist.items.map((w) => w.ticker);
  const names = useNames([...held, ...watched]);
  // with a thread on screen, typing is a follow-up, unless it is a ticker on its own
  const last = thread[thread.length - 1];
  const following = !!last && !bareTicker(query, [...held, ...watched]);
  // a question is never sent to the stock search
  const search = useSymbolSearch(following || isQuestion(query) ? '' : query, true);
  const items = following ? [] : jumpItems({ query, held, watched, names, found: search.results, member: signedIn, canQueue: buyNext.status === 'ready', searching: search.status === 'loading', failed: search.status === 'error' });
  const typed = typedTicker(query);
  const down = `Stock search did not answer. ${typed ? `You can still open ${typed}.` : 'Try an exact ticker, or ask AI.'}`;
  const active = Math.min(at, items.length - 1);
  const status = following
    ? last.status === 'ready' ? 'Answer ready.' : last.status === 'error' ? (last.error ?? '') : 'Thinking about your question.'
    : search.status === 'loading' ? 'Searching' : search.status === 'error' ? down : items.length === 0 ? 'No match' : '';
  const body = useRef<HTMLDivElement>(null);
  const followed = useRef({ turn: '', top: 0 });

  // signing out (another tab too) drops the thread
  useEffect(() => {
    if (!signedIn) reset();
  }, [signedIn]);

  // the newest turn: at the foot while it is short, then its question stays at the top, unless the reader has scrolled up
  useEffect(() => {
    const el = body.current;
    const newest = el?.querySelector<HTMLElement>('.qj-ans:last-child');
    if (!el || !newest) return;
    const turn = `${thread.length} ${last?.question}`;
    if (turn === followed.current.turn && el.scrollTop < followed.current.top - 1) return;
    el.scrollTop = newest.offsetTop - el.offsetTop;
    followed.current = { turn, top: el.scrollTop };
  }, [thread, following]);

  useEffect(() => {
    (shouldAutoFocusInput() ? input.current : panel.current)?.focus({ preventScroll: true });
    return watchKeyboard((shown, covered) => setKeyboard({ open: shown, covered }));
  }, []);

  useEffect(() => {
    document.getElementById(`qj-o${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, query]);

  // capture: these run before the stock sheet underneath, which leaves a key alone once it is taken
  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      const el = panel.current;
      if (!el) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!el.querySelector('.po-help[aria-expanded="true"]')) dismissQuickJump(); // the "i" panel closes first
        return;
      }
      if (e.key !== 'Tab' || (e.target as Element).closest?.('.po')) return;
      e.preventDefault();
      const stops = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      // from the sheet itself (touch screens, no stop yet): Tab to the first stop, Shift+Tab to the last
      const next = at < 0 ? (e.shiftKey ? -1 : 0) : at + (e.shiftKey ? -1 : 1);
      stops[(next + stops.length) % stops.length]?.focus();
    };
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      // the toolbar button toggles by itself; the scrim closes on click, so a tap never falls through to what is under it
      if (panel.current?.contains(t) || t.closest('.tb-ask,.po,.qj-scrim')) return;
      closeQuickJump();
    };
    document.addEventListener('keydown', keys, true);
    document.addEventListener('pointerdown', away, true);
    return () => {
      document.removeEventListener('keydown', keys, true);
      document.removeEventListener('pointerdown', away, true);
    };
  }, []);

  const queue = async (ticker: string) => {
    setSaid(`Adding ${ticker} to Buy Next.`);
    const result = await buyNext.add({ ticker, amount: null, currency: null });
    setSaid(result.ok ? `${ticker} is in your Buy Next queue.` : (result.fieldErrors?.ticker ?? result.message));
  };

  const send = (question: string, stock: string | null) => {
    if (!cleanQuestion(question)) return;
    setQuery(''); // the question heads its answer; the input is free for the follow-up
    setAt(0);
    // touch: the question is on its way, so no keyboard unless the reader had tapped the input
    if (shouldAutoFocusInput()) input.current?.focus({ preventScroll: true });
    else if (document.activeElement !== input.current) panel.current?.focus({ preventScroll: true });
    ask(question, stock);
  };

  const go = (item: JumpItem) => {
    if (item.ask) return send(item.ask, item.ticker ?? openStock);
    if (item.ticker && item.name) seedName(item.ticker, item.name);
    if (item.ticker && item.act === 'queue') return void queue(item.ticker);
    closeQuickJump();
    if (item.ticker && item.act === 'add') return positionDialog.open({ ticker: item.ticker, opener });
    if (item.ticker) return open(item.ticker, opener);
    if (!item.section) return;
    const to = sectionPath(item.section, pathname);
    navigate(to, { viewTransition: to.split('?')[0] !== pathname }); // another page: the route transition
    if (item.section === 'brief' || item.section === 'earnings') showTab(`nl-tab-${item.section}`);
  };

  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.key === 'Escape') return;
    if (following && e.key === 'Enter') {
      e.preventDefault();
      return send(query, openStock);
    }
    const out = jumpKey(active, e.key, items.length);
    if (out.consume) e.preventDefault();
    if (out.pick !== null) go(items[out.pick]);
    else setAt(out.active);
  };

  const type = (value: string) => {
    setQuery(value);
    setAt(0);
    setSaid('');
  };

  // bottom up: the input last, the list drawn in reverse above it (theme/search.css), so the DOM order is the reading order around the input
  return createPortal(
    <>
      <div className="qj-scrim" aria-hidden="true" onClick={dismissQuickJump} />
      <div ref={panel} className="qj qj-panel" role="dialog" aria-modal="true" aria-labelledby="qj-title" tabIndex={-1} data-kb={keyboard.open || undefined} style={{ '--kb': `${keyboard.covered}px` } as CSSProperties}>
        <h2 id="qj-title" className="sr">Ask AI or search</h2>
        <div ref={body} className="qj-body" data-answer={following ? true : undefined}>
          <p className="qj-info" role="status">{said}</p>
          <p className={following ? 'sr' : 'qj-info'} role="status">{status}</p>
          {following && <div className="qj-answer"><AskPreview thread={thread} onRetry={retry} onFollowUp={(q) => send(q, openStock)} /></div>}
          <ul id="qj-list" className="qj-list" role="listbox" aria-label="Results" hidden={following}>
            {jumpRuns(items).map((run) => (
              <li key={run.start} className="qj-group" role="group" aria-labelledby={`qj-g${run.start}`}>
                {run.items.map((item, at) => {
                  const i = run.start + at;
                  return (
                    <div key={item.key} id={`qj-o${i}`} className="qj-opt" role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()}
                      onPointerMove={(e) => e.pointerType === 'mouse' && i !== active && setAt(i)} onClick={() => go(item)}>
                      <b>{item.title}</b>
                      <span className="qj-name">{item.name}</span>
                      <span className="qj-meta">{item.meta}</span>
                    </div>
                  );
                })}
                {/* last in the DOM, so on top: the group is drawn bottom up like the list */}
                <div id={`qj-g${run.start}`} className="qj-group-h" role="presentation" aria-hidden="true">{run.group}</div>
              </li>
            ))}
          </ul>
        </div>
        <p className="qj-foot">AI-generated, can be wrong.<AskInfo /></p>
        <div className="qj-bar">
          <Icon name="search" />
          <input ref={input} className="qj-in" type="text" role="combobox" aria-label="Ask a question, or search stocks and pages" aria-autocomplete="list" aria-expanded={items.length > 0}
            aria-controls="qj-list" aria-activedescendant={active >= 0 ? `qj-o${active}` : undefined} value={query} maxLength={QUESTION_MAX} autoComplete="off" spellCheck={false}
            enterKeyHint="go" placeholder={last ? 'Follow up, or type a ticker' : 'Ask, or type a ticker'} onChange={(e) => type(e.target.value)} onKeyDown={keys} />
          <button type="button" className="qj-x" aria-label="Close" onClick={dismissQuickJump}><Icon name="close" /></button>
        </div>
      </div>
    </>,
    document.body,
  );
};

export const QuickJump = () => {
  const state = useQuickJump();
  const { pathname } = useLocation();
  useEffect(() => closeQuickJump, [pathname]); // another page: closed

  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (!isJumpKey(e)) return;
      const ours = document.getElementById('qj-title') !== null;
      if (!ours && document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      if (e.repeat) return;
      const focused = document.activeElement;
      if (ours) dismissQuickJump();
      else openQuickJump(focused instanceof HTMLElement && focused !== document.body ? focused : null);
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, []);

  return state && <Panel key={state.prefill ?? ''} opener={state.opener} prefill={state.prefill} />;
};
