// Dialog on the kit's .share-ov / .share-box, rendered in a portal: focus moves in, Tab stays inside, Escape and a click on the scrim close it,
// and focus goes back to the button that opened it (or to <main> if that button is gone, e.g. after a delete).
// onEscape, when given, answers Escape instead of onClose (a step inside the dialog that Escape steps back from).
// Under 768px it is a bottom sheet (theme/dashboard.css): it slides up, its header drags it down to close, a long form scrolls under the header
// and the action row (.dash-actions) stays at the bottom, above the on-screen keyboard. Reduced motion: it appears and goes at once.
import { useEffect, useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/icons';
import { isPhone, watchKeyboard } from '../../components/usePhone';

type DialogProps = { titleId: string; title: string; opener: HTMLElement | null; busy?: boolean; onClose: () => void; onEscape?: () => void; children: ReactNode };

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';
const CLOSE_AT = 0.25; // dragged past this share of its height the sheet closes
const FLICK = 0.5; // or let go while moving down faster than this (px per ms)

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const Dialog = ({ titleId, title, opener, busy = false, onClose, onEscape, children }: DialogProps) => {
  const ov = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; at: number; last: number; speed: number } | null>(null);
  const leaving = useRef(false);

  // a sheet slides out from where it is, then closes; a centred dialog closes at once
  const close = (then: () => void = onClose) => {
    if (busy || leaving.current) return;
    if (!isPhone() || !box.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return then();
    leaving.current = true;
    const opts: KeyframeAnimationOptions = { duration: parseFloat(token('--dur-1')) * 1000, easing: 'ease-in', fill: 'forwards' };
    ov.current?.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    box.current.animate([{ transform: box.current.style.transform || 'none' }, { transform: 'translateY(100%)' }], opts).onfinish = then;
  };

  // the key handler reads the latest props without being re-attached on every render
  const latest = useRef({ busy, close, onEscape });
  latest.current = { busy, close, onEscape };

  useEffect(() => {
    const el = box.current;
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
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
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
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
      <div className="share-box" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box}>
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
