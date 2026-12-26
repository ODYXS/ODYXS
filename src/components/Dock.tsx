// Phones only (up to 640px, theme/shell.css): the floating bottom dock, Overview | Holdings | Plan | Brief. The links change the address, so the
// dashboard's own tab bar is hidden at that width; Watchlist sits behind Holdings and keeps that item current. A tap on the current item goes back
// to the top. It hides while the on-screen keyboard is open. The room it needs under the page is --dock-clear, set on the root by shell.css.
// Shown to signed-in visitors (and on the dev pages): for anyone else three of the four items would open the same sign-in card, and the public
// pages are one tap away in the menu.
import { useMemo, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { dashTab, readPrefs } from '../lib/prefs';
import { pageKey } from '../lib/pages';
import { Icon } from './icons';
import type { IconName } from './icons';
import { useLiquidIndicator } from './LiquidTabs';
import { useKeyboardOpen } from './usePhone';

export const isDashboard = (pathname: string): boolean => /^(\/dev)?\/dashboard$/.test(pageKey(pathname));

export const Dock = () => {
  const { pathname } = useLocation();
  const asked = useSearchParams()[0].get('tab');
  const host = useRef<HTMLElement>(null);
  const typing = useKeyboardOpen();
  const dev = import.meta.env.DEV && pathname.startsWith('/dev/') ? '/dev' : '';
  const home = `${dev}/dashboard`;
  const inDash = isDashboard(pathname);
  // the same rule as DashboardView: the tab in the address, else the remembered one
  const tab = useMemo(() => dashTab(asked, readPrefs().tab), [asked, pathname]);
  const current = inDash ? (tab === 'watchlist' ? 'holdings' : tab) : pageKey(pathname) === '/brief' || pathname === '/dev/newsletter' ? 'brief' : '';
  useLiquidIndicator(host, current);

  const items: { id: string; label: string; icon: IconName; to: string }[] = [
    { id: 'overview', label: 'Overview', icon: 'overview', to: `${home}?tab=overview` },
    { id: 'holdings', label: 'Holdings', icon: 'holdings', to: `${home}?tab=holdings` },
    { id: 'plan', label: 'Plan', icon: 'plan', to: `${home}?tab=plan` },
    { id: 'brief', label: 'Brief', icon: 'brief', to: dev ? '/dev/newsletter' : '/brief' },
  ];

  return (
    <nav ref={host} className="tabdock lq" aria-label="Quick access" data-away={typing || undefined}>
      {items.map(({ id, label, icon, to }) => {
        const samePage = inDash && id !== 'brief';
        return (
          <Link key={id} to={to} replace={samePage} viewTransition={!samePage} aria-current={id === current ? 'page' : undefined} onClick={() => samePage && window.scrollTo({ top: 0, behavior: 'instant' })}>
            <Icon name={icon} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
};
