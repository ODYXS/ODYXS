// The one open overlay of the shell: the Tools (dock or tray), the Account sheet or the Updates dialog. Opening one replaces the other and closes the search panel,
// and opening the search closes them; useOverlayRules (mounted once, in Layout) closes them when the cookie panel opens or the page changes.
import { useEffect, useSyncExternalStore } from 'react';
import { closeConsentPreferences, useConsent } from '../cookies/consentStore';
import { closeQuickJump, onQuickJumpOpen } from '../search/quickJumpStore';

export type Overlay = 'tools' | 'account' | 'updates' | null;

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

// in the same update as the opening, not in an effect after it: the closing sheet hands its focus back before the search input takes it
onQuickJumpOpen(() => set(null));

export const getOverlay = (): Overlay => current;
export const useOverlay = (): Overlay => useSyncExternalStore(subscribe, getOverlay, getOverlay);
export const closeOverlay = () => set(null);
export const openOverlay = (next: Exclude<Overlay, null>) => {
  closeQuickJump();
  closeConsentPreferences();
  if (next !== 'tools' || current !== 'account') return set(next);
  // the closing sheet focuses its button; Tools mounted in the same update would read that as a Tab away and shut
  set(null);
  setTimeout(() => set(next));
};

export const useOverlayRules = (pathname: string) => {
  const { panel } = useConsent();
  useEffect(() => { if (panel) closeOverlay(); }, [panel]);
  useEffect(() => closeOverlay, [pathname]);
};
