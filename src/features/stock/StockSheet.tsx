// The Stock Deep-Dive, mounted once per app (App.tsx, and DevPortfolioProvider for the dev pages): shows the ticker of ?stock= over the page.
// The view itself (StockPanel) is a separate file for the browser, loaded the first time a stock is opened.
import { lazy, Suspense, useState } from 'react';
import { Dialog } from '../dashboard/Dialog';
import { stockOpener, useStockSheet } from './useStockSheet';

export type StockPanelProps = { ticker: string; open: boolean; onGone: () => void }; // onGone: the closing motion is over

// offline, or a new version was published since this page was loaded
const NotLoaded = ({ ticker, open }: StockPanelProps) => {
  const { close } = useStockSheet();
  if (!open) return null;
  return (
    <Dialog titleId="stock-failed" title={ticker} opener={stockOpener()} onClose={close}>
      <p role="alert">This view could not be loaded. Check your connection, then reload the page.</p>
    </Dialog>
  );
};

const StockPanel = lazy(() => import('./StockPanel').catch(() => ({ default: NotLoaded })));

export const StockSheet = () => {
  const { ticker } = useStockSheet();
  const [shown, setShown] = useState(ticker); // stays while the sheet slides out
  if (ticker !== null && ticker !== shown) setShown(ticker);
  if (shown === null) return null;
  return (
    <Suspense fallback={null}>
      <StockPanel ticker={shown} open={ticker !== null} onGone={() => setShown(null)} />
    </Suspense>
  );
};
