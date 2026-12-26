// Opens the Stock Deep-Dive from anywhere. The open ticker lives in the address (?stock=NVDA), so it can be linked and Back closes it.
import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

export const STOCK_TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;

// what the sheet gives the focus back to; it cannot live in the address
let lastOpener: HTMLElement | null = null;
export const stockOpener = (): HTMLElement | null => lastOpener;

export const useStockSheet = () => {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const asked = params.get('stock')?.toUpperCase() ?? '';
  const ticker = STOCK_TICKER.test(asked) ? asked : null;

  const open = useCallback((next: string, opener: HTMLElement | null = null) => {
    lastOpener = opener;
    const search = new URLSearchParams(location.search);
    search.set('stock', next.toUpperCase());
    // from one stock to another the entry is replaced, so one Back always closes the sheet
    navigate({ search: `?${search}`, hash: location.hash }, { replace: ticker !== null, state: ticker !== null ? location.state : { stockSheet: true }, preventScrollReset: true });
  }, [location, navigate, ticker]);

  const close = useCallback(() => {
    if ((location.state as { stockSheet?: boolean } | null)?.stockSheet) return navigate(-1);
    const search = new URLSearchParams(location.search); // opened from a link: there is no entry of ours to go back to
    search.delete('stock');
    return navigate({ search: search.size ? `?${search}` : '', hash: location.hash }, { replace: true, preventScrollReset: true });
  }, [location, navigate]);

  return { open, close, ticker };
};
