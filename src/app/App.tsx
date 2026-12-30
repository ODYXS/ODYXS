// "/" and the 404 are in the first script; every other page is its own file, which the router loads before it switches to it (the old page stays on
// screen, and the view transition sees the new one). A page that cannot be loaded ends on the error screen, inside the site's frame.
// The quick jump (Ctrl+K) sits over every page. The Stock Deep-Dive (?stock=) and the Add position dialog are mounted once over every real page; the dev pages have their own over their in-memory data.
// AuthProvider, CurrencyProvider, PortfolioProvider (the user's data, one state for every page), a data router (RouterProvider: the only router that runs `<Link viewTransition>`) and the routes inside the Layout: / (Discover), /dashboard (behind RequireAuth),
// /brief (alias /newsletter), /legal and /updates (public), /savings (gone, redirects to /dashboard), a branded 404 for any other path, plus /design, /dev/dashboard, /dev/newsletter and /dev/login in dev only, as is the alignment overlay (?grid=1).
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthProvider';
import { CurrencyProvider } from '../features/dashboard/data/CurrencyContext';
import { PositionDialogHost, preloadPositionDialog } from '../features/dashboard/PositionDialogHost';
import { DiscoverPage } from '../features/discover/DiscoverPage';
import { MarketSheet } from '../features/newsletter/MarketSheet';
import { PortfolioProvider } from '../features/portfolio/PortfolioProvider';
import { preloadQuickJump, QuickJump } from '../features/search/QuickJump';
import { preloadAccountSheet } from '../features/account/AccountControl';
import { StockSheet } from '../features/stock/StockSheet';
import { DesignPage } from './DesignPage';
import { NotFound, PageError } from './ErrorPages';
import { GridOverlay } from './GridOverlay';
import { Layout, Toolbar } from './Layout';
import { usePageMeta } from './usePageMeta';
import '../theme/transitions.css';

// a new page starts at the top; inside the view transition's DOM update, so the new snapshot is already scrolled
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
};

const Root = () => {
  usePageMeta();
  return (
    <>
      <ScrollToTop />
      <Layout />
      <QuickJump />
      {import.meta.env.DEV && <GridOverlay />}
    </>
  );
};

const WithSheets = () => (
  <>
    <Outlet />
    <MarketSheet />
    <StockSheet />
    <PositionDialogHost />
  </>
);

// the toolbar is waited for too, so it is there in the same update as its page
const dashboard = async () => {
  const [{ DashboardPage }, { RequireAuth }] = await Promise.all([import('../features/dashboard/DashboardPage'), import('../features/auth/RequireAuth'), Toolbar.preload()]);
  return { Component: () => <RequireAuth><DashboardPage /></RequireAuth> };
};
const brief = async () => {
  const [{ NewsletterPage }] = await Promise.all([import('../features/newsletter/NewsletterPage'), Toolbar.preload()]);
  return { Component: NewsletterPage };
};
const legal = async () => ({ Component: (await import('../features/legal/LegalPage')).LegalPage });
const updates = async () => ({ Component: (await import('../features/updates/UpdatesPage')).UpdatesPage });

// after the first load. Ask AI and search, so Ctrl+K opens at once. The installed app also takes everything else a page or a button may need, so it
// still opens them without a network (the service worker keeps what was fetched).
export const warm = () => {
  const parts: (() => Promise<unknown>)[] = [preloadQuickJump];
  if (matchMedia('(display-mode: standalone)').matches) parts.push(dashboard, brief, legal, updates, preloadAccountSheet, preloadPositionDialog);
  setTimeout(() => parts.forEach((get) => void get().catch(() => {})), 200);
};

const router = createBrowserRouter(
  createRoutesFromElements(
    // the inner errorElement keeps the site chrome; the outer one only shows if the layout itself fails
    <Route element={<Root />} errorElement={<main><PageError /></main>}>
      <Route errorElement={<PageError />}>
        <Route element={<WithSheets />}>
          <Route path="/" element={<DiscoverPage />} />
          <Route path="/dashboard" lazy={dashboard} />
          <Route path="/savings" element={<Navigate to="/dashboard" replace />} />
          <Route path="/newsletter" lazy={brief} />
          <Route path="/brief" lazy={brief} />
          <Route path="/legal" lazy={legal} />
          <Route path="/updates" lazy={updates} />
          <Route path="*" element={<NotFound />} />
        </Route>
        {import.meta.env.DEV && <Route path="/design" element={<DesignPage />} />}
        {import.meta.env.DEV && <Route path="/dev/dashboard" lazy={async () => {
          const [{ DevRiskAdvice }, { DevDashboardPage }] = await Promise.all([import('../features/dashboard/DevRiskAdvice'), import('../features/dashboard/DevDashboardPage')]);
          return { Component: () => <DevRiskAdvice><DevDashboardPage /></DevRiskAdvice> };
        }} />}
        {import.meta.env.DEV && <Route path="/dev/newsletter" lazy={async () => ({ Component: (await import('../features/newsletter/DevNewsletterPage')).DevNewsletterPage })} />}
        {import.meta.env.DEV && <Route path="/dev/login" lazy={async () => ({ Component: (await import('../features/auth/DevLoginPage')).DevLoginPage })} />}
      </Route>
    </Route>,
  ),
);

// A page opened by its address is its own file too: nothing is drawn until it is here, as nothing was while one script held every page. So the
// first drawing has the whole page (a #section link finds its target, nothing jumps).
const Pages = () => {
  const ready = useSyncExternalStore(router.subscribe, () => router.state.initialized);
  return ready ? <RouterProvider router={router} /> : null;
};

export const App = () => (
  <AuthProvider>
    <CurrencyProvider>
      <PortfolioProvider>
        <Pages />
      </PortfolioProvider>
    </CurrencyProvider>
  </AuthProvider>
);
