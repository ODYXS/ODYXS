// The phone shell (under 768px, the same step as theme/shell.css and the sheets of theme/dashboard.css) and the on-screen keyboard, read from the browser.
import { useEffect, useState, useSyncExternalStore } from 'react';

const QUERY = '(max-width: 767.98px)';
const subscribe = (l: () => void) => {
  const m = matchMedia(QUERY);
  m.addEventListener('change', l);
  return () => m.removeEventListener('change', l);
};

export const isPhone = () => matchMedia(QUERY).matches;
export const usePhone = (): boolean => useSyncExternalStore(subscribe, isPhone);

const KEYBOARD_MIN = 120; // px: more than a browser bar that comes and goes, less than any keyboard
const typing = () => document.activeElement?.matches('input:not([type="checkbox"],[type="radio"],[type="button"]),textarea,[contenteditable="true"]') ?? false;

// Calls back with whether the keyboard is open and how much of the page it covers (px from the bottom). iOS and Chrome shrink the visual
// viewport only, Firefox the page itself, so the height is compared with the tallest one seen at this width.
export const watchKeyboard = (tell: (open: boolean, covered: number) => void): (() => void) => {
  const vv = window.visualViewport;
  let [width, tallest] = [innerWidth, innerHeight];
  const read = () => {
    if (innerWidth !== width) [width, tallest] = [innerWidth, innerHeight];
    tallest = Math.max(tallest, innerHeight);
    const seen = vv ? vv.height * vv.scale : innerHeight; // a pinch zoom is not a keyboard
    const open = typing() && tallest - seen > KEYBOARD_MIN;
    tell(open, open && vv ? Math.max(0, Math.round(innerHeight - seen - vv.offsetTop)) : 0);
  };
  const off = new AbortController();
  const opts = { signal: off.signal };
  for (const target of [window, vv]) target?.addEventListener('resize', read, opts);
  vv?.addEventListener('scroll', read, opts);
  document.addEventListener('focusin', read, opts);
  document.addEventListener('focusout', () => setTimeout(read), opts); // after the focus has landed
  read();
  return () => off.abort();
};

export const useKeyboardOpen = (): boolean => {
  const [open, setOpen] = useState(false);
  useEffect(() => watchKeyboard(setOpen), []);
  return open;
};
