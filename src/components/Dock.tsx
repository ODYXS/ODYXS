// The phone's bottom bar: Home | Dashboard | Plan | Brief in equal columns, between two round buttons (the toolbar's on the working pages,
// Updates and Cookies on "/"). Holdings and Watchlist are reached from the dashboard's own tabs. A tap on the current item goes back to the top.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { dockCurrent, dockItems } from '../features/dock/dockMath';
import { dashTab, readPrefs } from '../lib/prefs';
import { pageKey } from '../lib/pages';
import { Icon } from './icons';
import { useLiquidIndicator } from './LiquidTabs';

// the bar is drawn anew between "/" and the other pages: the pill still glides from the item it was on
let last: string | null = null;

export const Dock = () => {
  const { pathname } = useLocation();
  const asked = useSearchParams()[0].get('tab');
  const host = useRef<HTMLElement>(null);
  // the same rule as DashboardView: the tab in the address, else the remembered one
  const tab = useMemo(() => dashTab(asked, readPrefs().tab), [asked, pathname]);
  const current = dockCurrent(pathname, tab);
  const inDash = current === 'dashboard' || current === 'plan';
  const items = dockItems(import.meta.env.DEV && pageKey(pathname).startsWith('/dev/') ? '/dev' : '');
  const [was] = useState(() => last); // as it stood when this bar was drawn
  useLiquidIndicator(host, current ?? '', false, () => host.current?.children[items.findIndex((i) => i.id === was)] ?? null);
  useEffect(() => { last = current; }, [current]);

  return (
    <nav ref={host} className="tabdock tb-glass lq" aria-label="Quick access">
      {items.map(({ id, label, icon, to }) => {
        // already on that page: no new history entry and no page transition
        const here = id === current || (inDash && (id === 'dashboard' || id === 'plan'));
        return (
          <Link key={id} to={to} replace={here} viewTransition={!here} aria-current={id === current ? 'page' : undefined} onClick={() => here && window.scrollTo({ top: 0, behavior: 'instant' })}>
            <Icon name={icon} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
};
