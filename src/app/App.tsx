// The quick jump (Ctrl+K) sits over every page. The Stock Deep-Dive (?stock=) and the Add position dialog are mounted once over every real page; the dev pages have their own over their in-memory data.
// AuthProvider, CurrencyProvider, PortfolioProvider (the user's data, one state for every page), a data router (RouterProvider: the only router that runs `<Link viewTransition>`) and the routes inside the Layout: / (Discover), /dashboard (behind RequireAuth),
// /brief (alias /newsletter), /legal and /updates (public), /savings (gone, redirects to /dashboard), a branded 404 for any other path, plus /design, /dev/dashboard, /dev/newsletter and /dev/login in dev only, as is the alignment overlay (?grid=1).
import { useLayoutEffect } from 'react';
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthProvider';
import { DevLoginPage } from '../features/auth/DevLoginPage';
import { RequireAuth } from '../features/auth/RequireAuth';
import { CurrencyProvider } from '../features/dashboard/data/CurrencyContext';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DevDashboardPage } from '../features/dashboard/DevDashboardPage';
import { DevRiskAdvice } from '../features/dashboard/DevRiskAdvice';
import { PositionDialogHost } from '../features/dashboard/PositionDialogHost';
import { DiscoverPage } from '../features/discover/DiscoverPage';
import { LegalPage } from '../features/legal/LegalPage';
import { DevNewsletterPage } from '../features/newsletter/DevNewsletterPage';
import { MarketSheet } from '../features/newsletter/MarketSheet';
import { NewsletterPage } from '../features/newsletter/NewsletterPage';
import { PortfolioProvider } from '../features/portfolio/PortfolioProvider';
import { QuickJump } from '../features/search/QuickJump';
import { StockSheet } from '../features/stock/StockSheet';
import { UpdatesPage } from '../features/updates/UpdatesPage';
import { DesignPage } from './DesignPage';
import { NotFound, PageError } from './ErrorPages';
import { GridOverlay } from './GridOverlay';
import { Layout } from './Layout';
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

const router = createBrowserRouter(
  createRoutesFromElements(
    // the inner errorElement keeps the site chrome; the outer one only shows if the layout itself fails
    <Route element={<Root />} errorElement={<main><PageError /></main>}>
      <Route errorElement={<PageError />}>
        <Route element={<WithSheets />}>
          <Route path="/" element={<DiscoverPage />} />
          <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
          <Route path="/savings" element={<Navigate to="/dashboard" replace />} />
          <Route path="/newsletter" element={<NewsletterPage />} />
          <Route path="/brief" element={<NewsletterPage />} />
          <Route path="/legal" element={<LegalPage />} />
          <Route path="/updates" element={<UpdatesPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        {import.meta.env.DEV && <Route path="/design" element={<DesignPage />} />}
        {import.meta.env.DEV && <Route path="/dev/dashboard" element={<DevRiskAdvice><DevDashboardPage /></DevRiskAdvice>} />}
        {import.meta.env.DEV && <Route path="/dev/newsletter" element={<DevNewsletterPage />} />}
        {import.meta.env.DEV && <Route path="/dev/login" element={<DevLoginPage />} />}
      </Route>
    </Route>,
  ),
);

export const App = () => (
  <AuthProvider>
    <CurrencyProvider>
      <PortfolioProvider>
        <RouterProvider router={router} />
      </PortfolioProvider>
    </CurrencyProvider>
  </AuthProvider>
);
