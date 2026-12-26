// Ctrl+K / Cmd+K quick jump, mounted once in App: holdings, watchlist, sections and, from two characters, stock search, in one combobox.
// A ticker opens the Stock Deep-Dive; a section goes there. While another dialog is open the shortcut is left to the browser.
import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNames, seedName } from '../dashboard/data/useNames';
import { SEARCH_MAX, useSymbolSearch } from '../dashboard/data/useSymbolSearch';
import { Dialog } from '../dashboard/Dialog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { useStockSheet } from '../stock/useStockSheet';
import '../../theme/dashboard.css';
import '../../theme/search.css';
import { closeQuickJump, openQuickJump, useQuickJump } from './quickJumpStore';
import { isJumpKey, jumpItems, jumpKey, sectionPath } from './searchMath';
import type { JumpItem } from './searchMath';

// the Brief page keeps its tab in state, not in the address: press the tab once it is on screen
const showTab = (id: string, tries = 60) => {
  const tab = document.getElementById(id);
  if (tab) tab.click();
  else if (tries > 0) requestAnimationFrame(() => showTab(id, tries - 1));
};

const Panel = ({ opener }: { opener: HTMLElement | null }) => {
  const { positions, watchlist } = usePortfolio();
  const { open } = useStockSheet();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const held = positions.items.map((p) => p.ticker);
  const watched = watchlist.items.map((w) => w.ticker);
  const names = useNames([...held, ...watched]);
  const search = useSymbolSearch(query, true);
  const items = jumpItems({ query, held, watched, names, found: search.results });
  const active = Math.min(at, items.length - 1);
  const status = search.status === 'loading' ? 'Searching' : search.status === 'error' ? 'Stock search is not available right now.' : items.length === 0 ? 'No match' : '';

  useEffect(() => {
    document.getElementById(`qj-o${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (item: JumpItem) => {
    closeQuickJump();
    if (item.ticker) {
      if (item.name) seedName(item.ticker, item.name);
      return open(item.ticker, opener);
    }
    if (!item.section) return;
    navigate(sectionPath(item.section, pathname));
    if (item.section === 'brief' || item.section === 'earnings') showTab(`nl-tab-${item.section}`);
  };

  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const out = jumpKey(active, e.key, items.length);
    if (out.consume) e.preventDefault();
    if (out.pick !== null) go(items[out.pick]);
    else setAt(out.active);
  };

  return (
    <Dialog titleId="qj-title" title="Jump to" opener={opener} onClose={closeQuickJump}>
      <div className="qj">
        <input className="qj-in" data-autofocus type="text" role="combobox" aria-label="Search holdings, stocks and sections" aria-autocomplete="list" aria-expanded={items.length > 0}
          aria-controls="qj-list" aria-activedescendant={active >= 0 ? `qj-o${active}` : undefined} value={query} maxLength={SEARCH_MAX} autoComplete="off" spellCheck={false}
          placeholder="Ticker, company or page" onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={keys} />
        <ul id="qj-list" className="qj-list" role="listbox" aria-label="Results">
          {items.map((item, i) => (
            <li key={item.key} id={`qj-o${i}`} className="qj-opt" role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()}
              onPointerMove={(e) => e.pointerType === 'mouse' && i !== active && setAt(i)} onClick={() => go(item)}>
              <b>{item.title}</b>
              <span className="qj-name">{item.name}</span>
              <span className="qj-meta">{item.meta}</span>
            </li>
          ))}
        </ul>
        <p className="qj-info" role="status">{status}</p>
      </div>
    </Dialog>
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
      if (ours) closeQuickJump();
      else openQuickJump(focused instanceof HTMLElement && focused !== document.body ? focused : null);
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, []);

  return state && <Panel opener={state.opener} />;
};
