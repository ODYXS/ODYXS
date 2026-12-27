// Top bar: logo | five equal nav links with one liquid highlight | Night / Day switch and the account button. On phones (theme/shell.css) the links
// leave the bar: the account sheet lists the pages and the bottom dock holds the main ones.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo, Wordmark } from './Logo';
import { useLiquidIndicator } from './LiquidTabs';
import { pageKey } from '../lib/pages';

export const NAV = [
  ['/', 'Discover'],
  ['/dashboard', 'Dashboard'],
  ['/savings', 'Savings'],
  ['/brief', 'Daily Brief'],
  ['/legal', 'Legal'],
] as const;

// design.js wires only switches that exist at page load, so React-rendered ones are built with mountMood.
const ModeSwitch = () => {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const seg = host.current && window.mountMood(host.current);
    return () => seg?.remove();
  }, []);
  return <span ref={host} className="mode-host" />;
};

export const TopBar = ({ account }: { account: ReactNode }) => {
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  useLiquidIndicator(nav, pathname, true);
  return (
    <header className="topbar lg">
      <div className="lead">
        <Link className="brand" to="/" viewTransition aria-label="ODYXS, home"><Logo /><Wordmark /></Link>
      </div>
      <nav ref={nav} className="topnav lq" aria-label="Main">
        {NAV.map(([to, label]) => (
          <Link key={to} className="nav-i" to={to} viewTransition aria-current={pageKey(pathname) === to ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="tools">
        <ModeSwitch />
        {account}
      </div>
    </header>
  );
};
