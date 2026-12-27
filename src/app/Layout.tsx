// Page frame: skip link, top bar, the cookie consent, the routed page, the footer and the two corner bubbles ("/": Updates and Cookies; working
// pages: the floating toolbar), over the fluted room (wide screens) or a plain glow (phones). Phones: the bottom bar sits between the two bubbles.
import { useEffect, useLayoutEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Dock } from '../components/Dock';
import { Footer } from '../components/Footer';
import { TopBar } from '../components/TopBar';
import { AccountControl } from '../features/account/AccountControl';
import { useAuth } from '../features/auth/useAuth';
import { CookieConsent } from '../features/cookies/CookieConsent';
import { toolbarOn } from '../features/dock/dockMath';
import { useOverlayRules } from '../features/dock/overlayStore';
import { Toolbar } from '../features/dock/Toolbar';
import { usePortfolio } from '../features/portfolio/PortfolioContext';
import { Updates } from '../features/updates/Updates';
import { pageKey } from '../lib/pages';
import { useHashScroll } from './useHashScroll';
import { useSwitchFeel } from './useSwitchFeel';

const REEDS = 0.35; // softer than the kit's 0.6, so the figures lead

export const Layout = () => {
  useSwitchFeel();
  useHashScroll();
  const { pathname } = useLocation();
  useOverlayRules(pathname);
  const row = toolbarOn(pathname, import.meta.env.DEV);
  const home = pageKey(pathname) === '/';
  // before the first paint, so the footer and the cookie card never move when the toolbar mounts (theme/dock.css)
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (row || home) root.setAttribute('data-row', home ? 'home' : '');
    else root.removeAttribute('data-row');
  }, [row, home]);
  const known = useAuth().status !== 'loading'; // until then the signed-out toolbar would flash
  // the dev pages stand in for a signed-in visitor; /dev/dashboard mounts its own toolbar, over its own data
  const member = usePortfolio().signedIn || (import.meta.env.DEV && pathname === '/dev/newsletter');
  // after two frames the Night / Day thumb may animate (theme/shell.css places it without a transition until then)
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ready')));
    return () => cancelAnimationFrame(id);
  }, []);

  // the last input was a mouse or a finger: a popup that gives the focus back then draws no ring. data-touch: the last press was a finger, which
  // leaves its hover behind, so nothing lifts for it (theme/shell.css, footer.css); a key press does not end that hover
  useEffect(() => {
    const root = document.documentElement;
    const press = (e: PointerEvent) => { root.dataset.pointer = ''; root.toggleAttribute('data-touch', e.pointerType === 'touch'); };
    const key = () => { delete root.dataset.pointer; };
    addEventListener('pointerdown', press, true);
    addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', press, true); removeEventListener('keydown', key, true); };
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
      <TopBar account={<AccountControl />} />
      <CookieConsent />
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
      {home && (
        <>
          <Updates />
          <div className="tb tb-home"><Dock /></div>
        </>
      )}
      {known && row && pathname !== '/dev/dashboard' && <Toolbar member={member} />}
    </>
  );
};
