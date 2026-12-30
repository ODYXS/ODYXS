// Ask AI and search, mounted once in App: the Ctrl+K / Cmd+K shortcut, and the bar while it is open. The bar is its own file (QuickJumpPanel.tsx),
// fetched once the page has loaded (App.tsx), so the first screen does not wait for it.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { onDemand } from '../../lib/onDemand';
import { Dialog } from '../dashboard/Dialog';
import { closeQuickJump, dismissQuickJump, openQuickJump, useQuickJump } from './quickJumpStore';
import { isJumpKey } from './searchMath';

type PanelProps = { opener: HTMLElement | null; prefill?: string };

const NotLoaded = ({ opener }: PanelProps) => (
  <Dialog titleId="qj-failed" title="Ask AI or search" opener={opener} onClose={closeQuickJump}>
    <p role="alert">This view could not be loaded. Check your connection, then reload the page.</p>
  </Dialog>
);

const Panel = onDemand<PanelProps>(() => import('./QuickJumpPanel').then((m) => m.QuickJumpPanel), NotLoaded);
export const preloadQuickJump = Panel.preload;

export const QuickJump = () => {
  const state = useQuickJump();
  const { pathname } = useLocation();
  useEffect(() => closeQuickJump, [pathname]); // another page: closed

  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (!isJumpKey(e)) return;
      const ours = document.getElementById('qj-title') !== null;
      if (!ours && document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      if (e.repeat) return;
      const focused = document.activeElement;
      if (ours) dismissQuickJump();
      else openQuickJump(focused instanceof HTMLElement && focused !== document.body ? focused : null);
    };
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, []);

  return state && <Panel key={state.prefill ?? ''} opener={state.opener} prefill={state.prefill} />;
};
