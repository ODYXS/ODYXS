// "Mark as bought": opens Add position filled in with the idea, and takes the idea off the queue only once the new lot is in the portfolio.
import { useEffect, useState } from 'react';
import type { BuyNextItem } from '../../lib/portfolio';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import type { Kind } from '../dashboard/riskMath';
import { usePositionDialog, usePositionRequest } from '../dashboard/usePositionDialog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { buyingStep } from './buyNextView';
import type { Buying } from './buyNextView';

// say: one line for the user once it is done
export const useMarkBought = (say: (text: string, bad?: boolean) => void) => {
  const { positions, buyNext, quotes } = usePortfolio();
  const { currency, convert, hidden } = useCurrency();
  const dialog = usePositionDialog();
  const open = usePositionRequest();
  const [buying, setBuying] = useState<Buying | null>(null);

  useEffect(() => {
    if (!buying) return;
    const step = buyingStep(buying, open, positions.items);
    if (step === 'wait') return;
    setBuying(null);
    if (step === 'saved') {
      void buyNext.remove(buying.itemId).then((r) => (r.ok ? say(`${buying.ticker} is in your holdings now, and off this list.`) : say(`${buying.ticker} is in your holdings now, but it could not be taken off this list. Use Drop from queue.`, true)));
    }
  }, [buying, open, positions.items]);

  // amount: in the display currency; the form wants the ticker's own
  return (item: BuyNextItem, kind: Kind | null, amount: number | null, opener: HTMLElement) => {
    const native = amount === null ? null : convert(amount, currency, quotes[item.ticker]?.currency ?? (item.region === 'US' ? 'USD' : 'EUR'));
    // the form shows what it is given, so while amounts are hidden it opens without the figure
    const request = { ticker: item.ticker, region: item.region, kind, ...(native !== null && !hidden && { amount: Math.round(native * 100) / 100 }), opener };
    setBuying({ itemId: item.id, ticker: item.ticker, known: new Set(positions.items.map((p) => p.id)), request });
    dialog.open(request);
  };
};
