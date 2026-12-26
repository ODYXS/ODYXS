// The one button behind every ticker on the site: it opens the Stock Deep-Dive.
import type { ReactNode } from 'react';
import '../../theme/watchlist.css';
import { useStockSheet } from './useStockSheet';

export const TickerLink = ({ ticker, className = '', label, children }: { ticker: string; className?: string; label?: string; children?: ReactNode }) => {
  const { open } = useStockSheet();
  return (
    <button type="button" className={`tick-link ${className}`.trim()} aria-haspopup="dialog" aria-label={label ?? `${ticker}, open details`} onClick={(e) => open(ticker, e.currentTarget)}>
      {children ?? ticker}
    </button>
  );
};
