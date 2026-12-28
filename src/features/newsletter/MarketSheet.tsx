// The market sheet, mounted once per app next to the stock sheet and before it, so a stock opened from here lies on top. Shows the symbol of
// ?market= over the page. The view (MarketPanel) is a separate file for the browser, loaded the first time a tile is opened.
import { lazy, Suspense, useState } from 'react';
import { Dialog } from '../dashboard/Dialog';
import { marketOpener, useMarketSheet } from './useMarketSheet';

export type MarketPanelProps = { symbol: string; open: boolean; onGone: () => void }; // onGone: the closing motion is over

// offline, or a new version was published since this page was loaded
const NotLoaded = ({ open }: MarketPanelProps) => {
  const { close } = useMarketSheet();
  if (!open) return null;
  return (
    <Dialog titleId="market-failed" title="Market details" opener={marketOpener()} onClose={close}>
      <p role="alert">This view could not be loaded. Check your connection, then reload the page.</p>
    </Dialog>
  );
};

const MarketPanel = lazy(() => import('./MarketPanel').catch(() => ({ default: NotLoaded })));

export const MarketSheet = () => {
  const { symbol } = useMarketSheet();
  const [shown, setShown] = useState(symbol); // stays while the sheet slides out
  if (symbol !== null && symbol !== shown) setShown(symbol);
  if (shown === null) return null;
  return (
    <Suspense fallback={null}>
      <MarketPanel symbol={shown} open={symbol !== null} onGone={() => setShown(null)} />
    </Suspense>
  );
};
