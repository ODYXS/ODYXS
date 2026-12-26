// Opens Add position from anywhere: usePositionDialog().open({ ticker, opener }). The dialog itself is PositionDialogHost, mounted once in App.
// The request lives here and not in a context, so the top bar, the sheets and the pages all reach the same host.
import { useSyncExternalStore } from 'react';
import type { Region } from '../../lib/portfolio';
import type { Kind } from './riskMath';

export type PositionRequest = {
  ticker?: string;
  region?: Region;
  kind?: Kind | null; // ETF or stock when the caller knows it: makes the live risk line more exact
  amount?: number; // to invest, in the ticker's own currency
  opener: HTMLElement | null; // gets the focus back
};

let request: PositionRequest | null = null;
const listeners = new Set<() => void>();
const set = (next: PositionRequest | null) => {
  request = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const DIALOG = { open: (next: PositionRequest) => set(next), close: () => set(null) };

export const usePositionDialog = () => DIALOG;
export const positionDialogOpen = (): boolean => request !== null; // a sheet under it leaves the keyboard alone
export const usePositionRequest = () => useSyncExternalStore(subscribe, () => request);
