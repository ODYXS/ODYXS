// The floating glass sheet from the right, a bottom sheet on a phone (its top bar drags it down to close), shared by the stock and the market sheet.
// Tab stays inside, Escape and the scrim close it, the page behind does not scroll, and the focus goes back to whatever opened it. One sheet can
// open over another: only the top one listens to the keys, and the page is let go when the last one closes.
import { useEffect, useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isPhone } from '../../components/usePhone';
import '../../theme/stock.css';
import { positionDialogOpen } from '../dashboard/usePositionDialog';

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),summary,[tabindex="0"]';
const CLOSE_AT = 0.25; // dragged past this share of its height the sheet closes
const FLICK = 0.5; // or let go while moving down faster than this (px per ms)

const sheets: HTMLElement[] = []; // the open ones, the top one last
let pinned = { y: 0, path: '' }; // where the page behind was left

type SheetShellProps = {
  open: boolean;
  onGone: () => void; // the closing motion is over
  onClose: () => void;
  titleId: string; // the id of the heading inside
  back: string; // the words of the phone's back button
  onBack?: () => void; // when Back leads to another view of the sheet instead of out of it
  view: string; // what is shown: another one in the same sheet starts at its top
  opener: () => HTMLElement | null;
  children: ReactNode;
};

export const SheetShell = ({ open, onGone, onClose, titleId, back, onBack, view, opener, children }: SheetShellProps) => {
  const panel = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; at: number; last: number; speed: number } | null>(null);
  const latest = useRef({ onClose, opener });
  latest.current = { onClose, opener };

  useEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    // pin the page behind; on the way out it is put back, unless a link of the sheet has gone to another page
    const root = document.documentElement;
    if (sheets.length === 0) {
      pinned = { y: window.scrollY, path: window.location.pathname };
      document.body.style.top = `${-pinned.y}px`;
      root.classList.add('st-lock');
    }
    sheets.push(el);
    el.style.transform = ''; // reopened while a dragged sheet was still leaving
    scroller.current?.focus({ preventScroll: true }); // the arrow and page keys scroll it
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || positionDialogOpen() || sheets[sheets.length - 1] !== el) return; // the chart, or what is above, took this key
      if (e.key === 'Escape') {
        e.preventDefault();
        return latest.current.onClose();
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
      sheets.splice(sheets.indexOf(el), 1);
      if (sheets.length === 0) {
        root.classList.remove('st-lock');
        document.body.style.top = '';
        if (window.location.pathname === pinned.path) window.scrollTo({ top: pinned.y, behavior: 'instant' });
      }
      const from = latest.current.opener();
      (from?.isConnected ? from : sheets[sheets.length - 1] ?? document.getElementById('main'))?.focus({ preventScroll: true });
    };
  }, [open]);

  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (!scroller.current) return;
    scroller.current.scrollTop = 0;
    scroller.current.focus({ preventScroll: true });
  }, [view]);

  // without motion there is no animationend to wait for
  useEffect(() => {
    if (!open && panel.current && getComputedStyle(panel.current).animationName === 'none') onGone();
  }, [open, onGone]);

  // phones: the top bar (handle and Back) pulls the sheet down. The content under it scrolls as usual.
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button || !isPhone() || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, at: e.timeStamp, last: e.clientY, speed: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.speed = (e.clientY - d.last) / Math.max(1, e.timeStamp - d.at);
    [d.last, d.at] = [e.clientY, e.timeStamp];
    panel.current.style.transform = `translateY(${Math.max(0, e.clientY - d.y)}px)`;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const [d, el] = [drag.current, panel.current];
    drag.current = null;
    if (!d || !el) return;
    const by = Math.max(0, d.last - d.y);
    // the transform stays on the way out: the closing motion starts from where the finger left the sheet
    if (e.type === 'pointerup' && (by > el.offsetHeight * CLOSE_AT || (by > 0 && d.speed > FLICK))) return onClose();
    const from = el.style.transform;
    el.style.transform = '';
    if (by > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
  };

  return createPortal(
    <div className="st-ov" data-open={open || undefined} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={panel} className="st-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onAnimationEnd={(e) => e.target === e.currentTarget && !open && onGone()}>
        <div className={`st-bar-top${onBack ? ' st-from' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <i className="st-grip" aria-hidden="true" />
          <button type="button" className="st-back" onClick={onBack ?? onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>{back}
          </button>
          <button type="button" className="st-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div ref={scroller} className="st-scroll" tabIndex={-1}>{children}</div>
      </section>
    </div>,
    document.body,
  );
};
