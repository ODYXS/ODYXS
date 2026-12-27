// The one open overlay of the shell: the Tools (dock or tray) or the Account sheet. Opening one replaces the other and closes the search panel;
// useOverlayRules (mounted once, in Layout) closes them when the search or the cookie panel opens, or the page changes.
import { useEffect, useSyncExternalStore } from 'react';
import { closeConsentPreferences, useConsent } from '../cookies/consentStore';
import { closeQuickJump, useQuickJump } from '../search/quickJumpStore';

export type Overlay = 'tools' | 'account' | null;

let current: Overlay = null;
const listeners = new Set<() => void>();
const set = (next: Overlay) => {
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const getOverlay = (): Overlay => current;
export const useOverlay = (): Overlay => useSyncExternalStore(subscribe, getOverlay, getOverlay);
export const closeOverlay = () => set(null);
export const openOverlay = (next: 'tools' | 'account') => {
  closeQuickJump();
  closeConsentPreferences();
  set(next);
};

export const useOverlayRules = (pathname: string) => {
  const search = useQuickJump() !== null;
  const { panel } = useConsent();
  useEffect(() => { if (search || panel) closeOverlay(); }, [search, panel]);
  useEffect(() => closeOverlay, [pathname]);
};
