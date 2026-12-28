// Opens the Stock Deep-Dive from anywhere. The open ticker lives in the address (?stock=NVDA), so it can be linked and Back closes it.
import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

export const STOCK_TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;

// what the sheet gives the focus back to; it cannot live in the address
let lastOpener: HTMLElement | null = null;
export const stockOpener = (): HTMLElement | null => lastOpener;

// stockSheet: the entry is ours, so closing steps back. from: the fund whose holdings led here. tab: reopen the fund on its details.
export type SheetState = { stockSheet?: boolean; from?: string; tab?: 'more' } | null;

export const useStockSheet = () => {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const asked = params.get('stock')?.toUpperCase() ?? '';
  const ticker = STOCK_TICKER.test(asked) ? asked : null;

  const open = useCallback((next: string, opener: HTMLElement | null = null, extra?: { from?: string; tab?: 'more' }) => {
    lastOpener = opener;
    const search = new URLSearchParams(location.search);
    search.set('stock', next.toUpperCase());
    // from one stock to another the entry is replaced, so one Back always closes the sheet
    const ours = ticker === null || !!(location.state as SheetState)?.stockSheet;
    navigate({ search: `?${search}`, hash: location.hash }, { replace: ticker !== null, state: { stockSheet: ours, ...extra }, preventScrollReset: true });
  }, [location, navigate, ticker]);

  const close = useCallback(() => {
    if ((location.state as SheetState)?.stockSheet) return navigate(-1);
    const search = new URLSearchParams(location.search); // opened from a link: there is no entry of ours to go back to
    search.delete('stock');
    return navigate({ search: search.size ? `?${search}` : '', hash: location.hash }, { replace: true, preventScrollReset: true });
  }, [location, navigate]);

  return { open, close, ticker };
};
