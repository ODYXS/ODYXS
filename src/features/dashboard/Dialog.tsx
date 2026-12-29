// Dialog on the kit's .share-ov / .share-box, rendered in a portal: focus moves in (on a touch screen never straight into a field: autoFocus.ts),
// Tab stays inside, Escape and a click on the scrim close it, and focus goes back to the button that opened it (or to <main> if that button is gone, e.g. after a delete).
// onEscape, when given, answers Escape instead of onClose (a step inside the dialog that Escape steps back from).
// Under 768px it is a bottom sheet (theme/dashboard.css): it slides up, its header drags it down to close, a long form scrolls under the header
// and the action row (.dash-actions) stays at the bottom, above the on-screen keyboard.
// Closing: the dialog unmounts at once (focus, keys and scroll are free straight away) and an inert copy of it plays the way out, whatever
// closed it (Escape, the scrim, a button, a save). Reduced motion: it appears and goes at once.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/icons';
import { isPhone, watchKeyboard } from '../../components/usePhone';
import '../../theme/focus.css';
import { opensKeyboard, shouldAutoFocusInput } from './autoFocus';

type DialogProps = { titleId: string; title: string; opener: HTMLElement | null; busy?: boolean; onClose: () => void; onEscape?: () => void; children: ReactNode };

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';
const CLOSE_AT = 0.25; // dragged past this share of its height the sheet closes
const FLICK = 0.5; // or let go while moving down faster than this (px per ms)

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// called while `node` is still in the page and about to be removed
const playExit = (node: HTMLElement) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ghost = node.cloneNode(true) as HTMLElement;
  const scrolled = node.scrollTop;
  const away = isPhone() ? 'translateY(100%)' : 'translateY(10px) scale(.97)';
  queueMicrotask(() => {
    if (node.isConnected) return; // StrictMode's test unmount: the dialog is still there
    for (const el of [ghost, ...ghost.querySelectorAll('[id],[role]')]) for (const a of ['id', 'role', 'aria-modal']) el.removeAttribute(a);
    ghost.dataset.leaving = '';
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    // under a dialog that has already taken its place
    document.body.insertBefore(ghost, document.querySelector('body>.dash-ov:not([data-leaving])'));
    ghost.scrollTop = scrolled;
    const opts: KeyframeAnimationOptions = { duration: parseFloat(token('--dur-1')) * 1000, easing: 'ease-in', fill: 'forwards' };
    ghost.querySelector('.share-box')?.animate([{ transform: away }], opts);
    ghost.animate([{ opacity: 0 }], opts).onfinish = () => ghost.remove();
  });
};

export const Dialog = ({ titleId, title, opener, busy = false, onClose, onEscape, children }: DialogProps) => {
  const ov = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; at: number; last: number; speed: number } | null>(null);

  const close = () => { if (!busy) onClose(); };

  useLayoutEffect(() => {
    const node = ov.current;
    return () => { if (node) playExit(node); };
  }, []);

  // the key handler reads the latest props without being re-attached on every render
  const latest = useRef({ busy, close, onEscape });
  latest.current = { busy, close, onEscape };

  useEffect(() => {
    const el = box.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    (first && opensKeyboard(first) && !shouldAutoFocusInput() ? el : first)?.focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!latest.current.busy) (latest.current.onEscape ?? latest.current.close)();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const [first, last] = [items[0], items[items.length - 1]];
      const out = !el.contains(document.activeElement) || document.activeElement === el; // the box itself holds the focus on a touch screen
      if (out) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keys);
    const unwatch = watchKeyboard((_, covered) => ov.current?.style.setProperty('--kb', `${covered}px`));
    return () => {
      document.removeEventListener('keydown', keys);
      unwatch();
      (opener?.isConnected ? opener : document.getElementById('main'))?.focus();
    };
  }, [opener]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (busy || e.button || !isPhone() || (e.target as Element).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, at: e.timeStamp, last: e.clientY, speed: 0 };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !box.current) return;
    d.speed = (e.clientY - d.last) / Math.max(1, e.timeStamp - d.at);
    [d.last, d.at] = [e.clientY, e.timeStamp];
    box.current.style.transform = `translateY(${Math.max(0, e.clientY - d.y)}px)`;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const [d, el] = [drag.current, box.current];
    drag.current = null;
    if (!d || !el) return;
    const by = Math.max(0, d.last - d.y);
    if (e.type === 'pointerup' && (by > el.offsetHeight * CLOSE_AT || (by > 0 && d.speed > FLICK))) return close();
    const from = el.style.transform;
    el.style.transform = '';
    if (by > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: from }, { transform: 'none' }], { duration: parseFloat(token('--dur-2')) * 1000, easing: token('--ease') });
  };

  return createPortal(
    <div className="share-ov dash-ov" ref={ov} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="share-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={box}>
        <div className="share-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <i className="sheet-grip" aria-hidden="true" />
          <b id={titleId}>{title}</b>
          <button className="share-x" type="button" aria-label="Close" disabled={busy} onClick={() => close()}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
