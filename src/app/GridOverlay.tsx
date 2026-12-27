// Dev only: the alignment overlay, on with ?grid=1, toggled with Alt+G. A 1px centre crosshair, the rails of the page column (the top bar's
// edges) and a box round each centred landmark with its offset from the viewport's middle in px (what scripts/geometry_audit.py measures).
// App mounts it under import.meta.env.DEV only; inline styles, so no CSS of it reaches a production build either.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

const LANDMARKS = ['.topbar', '.topbar .topnav', 'main h1', '.foot-in', '.tb nav.tabdock', '#tb-tools', '.qj-panel'];
const LINE: CSSProperties = { position: 'fixed', background: 'var(--accent)' };
const RAIL: CSSProperties = { position: 'fixed', top: 0, bottom: 0, width: 1, background: 'var(--muted)' };

export const GridOverlay = () => {
  const [on, setOn] = useState(() => new URLSearchParams(location.search).get('grid') === '1');
  const [, redraw] = useState(0);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyG') return;
      e.preventDefault();
      setOn((v) => !v);
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, []);

  // measured again a few times a second while it is up: scrolling, opening a panel and resizing all move things
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => redraw((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [on]);

  if (!on) return null;
  const column = document.querySelector('.topbar')?.getBoundingClientRect();
  return (
    <div data-dev="fh-dev-grid" aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-skip)', pointerEvents: 'none' }}>
      <i style={{ ...LINE, top: 0, bottom: 0, left: innerWidth / 2 - 0.5, width: 1 }} />
      <i style={{ ...LINE, left: 0, right: 0, top: innerHeight / 2 - 0.5, height: 1 }} />
      {column && [column.left, column.right - 1].map((x) => <i key={x} style={{ ...RAIL, left: x }} />)}
      {LANDMARKS.map((sel) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        if (!r?.width) return null;
        const off = r.left + r.width / 2 - innerWidth / 2;
        return (
          <div key={sel} style={{ position: 'fixed', left: r.left, top: r.top, width: r.width, height: r.height, boxSizing: 'border-box', border: '1px dashed var(--accent)' }}>
            <span style={{ position: 'absolute', left: 0, top: 0, padding: '0 var(--sp-1)', background: 'var(--solid)', color: Math.abs(off) <= 1 ? 'var(--gain)' : 'var(--loss)', font: '11px/1.4 monospace', whiteSpace: 'nowrap' }}>
              {sel} {off >= 0 ? '+' : ''}{off.toFixed(1)}
            </span>
          </div>
        );
      })}
    </div>
  );
};
