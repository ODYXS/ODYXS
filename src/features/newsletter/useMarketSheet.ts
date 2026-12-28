// Opens the market sheet. Like the stock sheet, what is open lives in the address (?market=^GSPC), so it can be linked and Back closes it.
import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

const MARKET_SYMBOL = /^[\^A-Z][A-Z0-9=-]{1,9}$/; // the server has the exact list

let lastOpener: HTMLElement | null = null;
export const marketOpener = (): HTMLElement | null => lastOpener;

export const useMarketSheet = () => {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const asked = params.get('market') ?? '';

  const open = useCallback((symbol: string, opener: HTMLElement) => {
    lastOpener = opener;
    const search = new URLSearchParams(location.search);
    search.set('market', symbol);
    navigate({ search: `?${search}`, hash: location.hash }, { state: { marketSheet: true }, preventScrollReset: true });
  }, [location, navigate]);

  const close = useCallback(() => {
    if ((location.state as { marketSheet?: boolean } | null)?.marketSheet) return navigate(-1);
    const search = new URLSearchParams(location.search); // opened from a link: there is no entry of ours to go back to
    search.delete('market');
    return navigate({ search: search.size ? `?${search}` : '', hash: location.hash }, { replace: true, preventScrollReset: true });
  }, [location, navigate]);

  return { open, close, symbol: MARKET_SYMBOL.test(asked) ? asked : null };
};
