// The public pages with their title and description. One list for two readers: the browser (app/usePageMeta.ts) and the Worker
// (functions/entry.ts answers 200 for these paths and 404 for any other, and writes these texts into the HTML). Keep this file free of DOM
// and Node types.
export const SITE_URL = 'https://financial-hub.zadigcolin76.workers.dev';

export type PageMeta = { title: string; description: string };

export const PAGE_META: Record<string, PageMeta> = {
  '/': { title: 'ODYXS: portfolio tracking, savings and market news', description: 'Track your portfolio, project your ETF savings and follow market news in one plain place. Free to use. Not financial advice.' },
  '/dashboard': { title: 'Dashboard | ODYXS', description: 'Your portfolio and watchlist with live prices, risk check and performance, in the currency you choose.' },
  '/savings': { title: 'Savings calculator | ODYXS', description: 'ETF compound growth calculator: change any figure and see the projection at once. No sign-in needed.' },
  '/brief': { title: 'Daily Brief | ODYXS', description: 'The last 24 hours of financial news in a two-minute brief with sources, and the earnings dates coming up.' },
  '/legal': { title: 'Legal notice | ODYXS', description: 'Informational disclaimer, data sources, cookies and local storage, and how ODYXS handles your data.' },
};

export const NOT_FOUND_META: PageMeta = { title: 'Page not found | ODYXS', description: 'This page does not exist on ODYXS.' };

// old addresses that still open their page; the canonical URL is the new one
const ALIASES: Record<string, string> = { '/newsletter': '/brief' };

// '/dashboard/' and '/Dashboard' are the same page, as they are for React Router
export const pageKey = (pathname: string): string => {
  const key = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return ALIASES[key] ?? key;
};
