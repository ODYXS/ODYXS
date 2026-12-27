// Whether the Ask AI and search bar is open, so the toolbar, the account sheet and the stock sheet can open the one host mounted in App.
// opener gets the focus back; prefill is a question typed in for the reader (never sent for them).
import { useSyncExternalStore } from 'react';

type State = { opener: HTMLElement | null; prefill?: string } | null;

let state: State = null;
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const onQuickJumpOpen = (l: () => void) => subscribe(() => { if (state) l(); });
export const openQuickJump = (opener: HTMLElement | null, prefill?: string) => set({ opener, prefill });
export const closeQuickJump = () => set(null);
// closed by the reader with Escape, the close button or the shortcut: the focus goes back (an outside press keeps it where it landed)
export const dismissQuickJump = () => {
  const opener = state?.opener;
  set(null);
  (opener?.isConnected ? opener : document.getElementById('main'))?.focus({ preventScroll: true });
};
export const useQuickJump = () => useSyncExternalStore(subscribe, () => state, () => null);

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const shortcutName = (): string => (isMac() ? 'Cmd+K' : 'Ctrl+K');
