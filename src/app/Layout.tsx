// Page frame: skip link, top bar, the cookie consent, the routed page, the footer and the phone dock, over the fluted room (wide screens) or a
// plain glow (phones).
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Dock, isDashboard } from '../components/Dock';
import { Footer } from '../components/Footer';
import { TopBar } from '../components/TopBar';
import { AuthControl } from '../features/auth/AuthControl';
import { CookieConsent } from '../features/cookies/CookieConsent';
import { usePortfolio } from '../features/portfolio/PortfolioContext';
import { useHashScroll } from './useHashScroll';
import { useSwitchFeel } from './useSwitchFeel';

const REEDS = 0.35; // softer than the kit's 0.6, so the figures lead

export const Layout = () => {
  useSwitchFeel();
  useHashScroll();
  const { pathname } = useLocation();
  // the dev pages stand in for a signed-in visitor
  const member = usePortfolio().signedIn || (import.meta.env.DEV && ['/dev/dashboard', '/dev/newsletter'].includes(pathname));
  // after two frames the Night / Day thumb may animate (theme/shell.css places it without a transition until then)
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ready')));
    return () => cancelAnimationFrame(id);
  }, []);

  // the fluted room is for wide screens only; the accent comes from the page's --accent token, so Night and Day follow
  useEffect(() => {
    const wide = matchMedia('(min-width: 900px)');
    let room: ReturnType<typeof window.mountFlute> | null = null;
    const sync = () => {
      if (wide.matches && !room) room = window.mountFlute({ strength: REEDS, clear: (w) => Math.min(1120, w - 32) / 2 });
      else if (!wide.matches && room) { room.destroy(); room = null; }
    };
    sync();
    wide.addEventListener('change', sync);
    return () => { wide.removeEventListener('change', sync); room?.destroy(); };
  }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <TopBar signIn={<AuthControl />} amounts={member && isDashboard(pathname)} />
      <CookieConsent />
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
      {member && <Dock />}
    </>
  );
};
