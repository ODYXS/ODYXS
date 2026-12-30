// The floating toolbar of /dashboard and /brief, and on phones of "/" too (theme/dock.css). Two icon-only corner bubbles (.bub, theme/shell.css): Ask AI bottom left, Tools
// bottom right, whose dock opens leftward from 768px. Phones: one bottom row, search circle | page pill | tools circle, with the tools in a tray above.
// Escape closes the innermost panel and gives the focus back; a press or a Tab outside closes everything. Hidden while a phone keyboard is open.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dock } from '../../components/Dock';
import { Icon } from '../../components/icons';
import { useKeyboardOpen } from '../../components/usePhone';
import { pageKey } from '../../lib/pages';
import '../../theme/dashboard.css';
import '../../theme/dock.css';
import { AddIdea } from '../buynext/AddIdea';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { usePositionDialog } from '../dashboard/usePositionDialog';
import { CashDialog } from '../plan/CashDialog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { closeQuickJump, isMac, openQuickJump, useQuickJump } from '../search/quickJumpStore';
import { unreadUpdate } from '../updates/updatesStore';
import { closeOverlay, openOverlay, useOverlay } from './overlayStore';
import { Tools } from './Tools';
import type { Pop, Quick } from './Tools';

export const Toolbar = ({ member }: { member: boolean }) => {
  const open = useOverlay() === 'tools';
  // stays true while the panel slides away. Set in the effect below, never during render: that made the overlay store miss the next close
  const [kept, setKept] = useState(false);
  const shown = open || kept;
  const [pop, setPop] = useState<Pop>(null);
  const [dialog, setDialog] = useState<Exclude<Quick, 'position'> | null>(null);
  const [said, setSaid] = useState(''); // for screen readers
  const dock = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const searching = useQuickJump() !== null;
  const typing = useKeyboardOpen();
  const positionDialog = usePositionDialog();
  const { plan } = usePortfolio();
  const { currency, convert } = useCurrency();
  const fresh = pageKey(useLocation().pathname) === '/' && unreadUpdate(); // the dot of the Updates bubble, which phones do not have

  useEffect(() => {
    if (open) dock.current?.querySelector<HTMLElement>('.tb-tool')?.focus({ preventScroll: true });
    else setPop(null);
    if (open || matchMedia('(prefers-reduced-motion: reduce)').matches) setKept(open); // reduced motion: no closing to wait for
  }, [open]);
  useEffect(() => closeOverlay, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!dock.current?.contains(e.target as Node)) closeOverlay(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pop) {
        dock.current?.querySelector<HTMLElement>(`[data-pop="${pop}"]`)?.focus();
        return setPop(null);
      }
      toggle.current?.focus();
      closeOverlay();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open, pop]);

  const quick = (what: Quick) => {
    closeOverlay();
    if (what === 'position') positionDialog.open({ opener: toggle.current });
    else setDialog(what);
  };
  const queued = (ticker: string | null) => {
    setDialog(null);
    if (ticker) setSaid(`${ticker} is in your Buy Next queue.`);
  };

  return (
    <>
      <div className="tb" data-away={typing || undefined}>
        <button type="button" className="tb-ask bub at-l" aria-label="Ask AI or search" aria-haspopup="dialog" aria-expanded={searching} onClick={(e) => (searching ? closeQuickJump() : openQuickJump(e.currentTarget))}>
          <Icon name="search" />
          <span className="bub-tip" aria-hidden="true">Ask AI ({isMac() ? '⌘K' : 'Ctrl K'})</span>
        </button>
        <Dock />
        <div ref={dock} className="tb-dock" data-state={open ? 'open' : shown ? 'leaving' : undefined}
          onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) closeOverlay(); }}
          onAnimationEnd={(e) => { if (!open && e.animationName.startsWith('dock-')) setKept(false); }}>
          {shown && <i className="tb-surf lg" aria-hidden="true" />}
          {shown && <div id="tb-tools" className="tb-tools dock-tray lg" role="group" aria-label="Tools"><Tools member={member} pop={pop} onPop={setPop} onQuick={quick} /></div>}
          <button ref={toggle} type="button" className="tb-toggle bub tip-r" aria-label={fresh ? 'Tools, new update' : 'Tools'} aria-expanded={open} aria-controls={shown ? 'tb-tools' : undefined} onClick={() => (open ? closeOverlay() : openOverlay('tools'))}>
            <Icon name={open ? 'close' : 'tools'} />
            {fresh && !open && <span className="upd-dot" aria-hidden="true" />}
            <span className="bub-tip" aria-hidden="true">Tools</span>
          </button>
        </div>
      </div>
      <p className="sr" role="status">{said}</p>
      {dialog === 'cash' && <CashDialog state={plan} display={currency} opener={toggle.current} onClose={() => setDialog(null)} />}
      {dialog === 'queue' && (
        <Dialog titleId="queue-title" title="Queue Buy Next" opener={toggle.current} onClose={() => setDialog(null)}>
          <AddIdea monthly={convert(plan.plan.monthly_saving, plan.plan.currency) ?? 0} onDone={queued} />
        </Dialog>
      )}
    </>
  );
};
