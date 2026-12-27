// The middle of the phone's bottom row (features/dock/Toolbar.tsx): Overview | Holdings | Plan | Brief in equal columns, or Brief | Savings for a
// signed-out visitor. The links change the address, so the dashboard's own tab bar is hidden at that width; Watchlist sits behind Holdings and
// keeps that item current. A tap on the current item goes back to the top.
import { useMemo, useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { dockItems } from '../features/dock/dockMath';
import { dashTab, readPrefs } from '../lib/prefs';
import { pageKey } from '../lib/pages';
import { Icon } from './icons';
import { useLiquidIndicator } from './LiquidTabs';

const isDashboard = (pathname: string): boolean => /^(\/dev)?\/dashboard$/.test(pageKey(pathname));

export const Dock = ({ member }: { member: boolean }) => {
  const { pathname } = useLocation();
  const asked = useSearchParams()[0].get('tab');
  const host = useRef<HTMLElement>(null);
  const inDash = isDashboard(pathname);
  // the same rule as DashboardView: the tab in the address, else the remembered one
  const tab = useMemo(() => dashTab(asked, readPrefs().tab), [asked, pathname]);
  const page = pageKey(pathname);
  const current = inDash ? (tab === 'watchlist' ? 'holdings' : tab) : page === '/brief' || page === '/dev/newsletter' ? 'brief' : page === '/savings' ? 'savings' : '';
  useLiquidIndicator(host, `${member} ${current}`);

  return (
    <nav ref={host} className="tabdock tb-glass lq" aria-label="Quick access">
      {dockItems(member, import.meta.env.DEV && page.startsWith('/dev/') ? '/dev' : '').map(({ id, label, icon, to }) => {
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
