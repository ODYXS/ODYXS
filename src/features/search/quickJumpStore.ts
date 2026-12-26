// Whether the quick jump is open, so the top bar and the menu sheet can open the one host mounted in App. opener gets the focus back.
import { useSyncExternalStore } from 'react';

type State = { opener: HTMLElement | null } | null;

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

export const openQuickJump = (opener: HTMLElement | null) => set({ opener });
export const closeQuickJump = () => set(null);
export const useQuickJump = () => useSyncExternalStore(subscribe, () => state, () => null);

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const shortcutName = (): string => (isMac() ? 'Cmd+K' : 'Ctrl+K');
