// Adds one ticker to the Buy Next queue, with an optional planned amount: left empty it follows the monthly amount of the plan.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import type { SearchResult } from '../../lib/apiTypes';
import { parseNumber } from '../../lib/compound';
import { CURRENCIES } from '../../lib/currency';
import { validateBuyNext } from '../../lib/portfolio';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { useMarketCheck } from '../dashboard/data/useMarketCheck';
import { seedName, useNames } from '../dashboard/data/useNames';
import { SEARCH_MAX } from '../dashboard/data/useSymbolSearch';
import { NOT_FOUND_MESSAGE, OFFLINE_MESSAGE } from '../dashboard/marketCheck';
import { previewHint, Spin } from '../dashboard/MarketHint';
import { TickerCombobox } from '../dashboard/TickerCombobox';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { MoneyField } from './MoneyField';

type Errors = { ticker?: string; amount?: string };

// autoFocus: the inline form, opened by its own button. In a dialog, Dialog.tsx places the focus (data-autofocus).
export const AddIdea = ({ monthly, autoFocus, onDone }: { monthly: number; autoFocus?: boolean; onDone: (added: string | null) => void }) => {
  const { buyNext } = usePortfolio();
  const { currency } = useCurrency();
  const [ticker, setTicker] = useState('');
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<'check' | 'add' | null>(null);
  const [listOpen, setListOpen] = useState(false); // the suggestion panel is on screen: the preview line waits
  const { lookup, preview, onBlur } = useMarketCheck(ticker);
  const symbol = ticker.trim().toUpperCase();
  const names = useNames(preview !== null && preview !== 'checking' && preview.kind === 'found' ? [symbol] : []);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const own = amount.trim() !== '';
    const input = { ticker, amount: own ? parseNumber(amount) : null, currency: own ? currency : null };
    const v = validateBuyNext(input);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy('check');
    const found = await lookup(symbol);
    if (!alive.current) return;
    if (found.kind !== 'found') {
      setBusy(null);
      return setErrors({ ticker: found.kind === 'failed' ? OFFLINE_MESSAGE : NOT_FOUND_MESSAGE });
    }
    setBusy('add');
    const result = await buyNext.add(input);
    if (!alive.current) return;
    setBusy(null);
    if (result.ok) onDone(symbol);
    else setErrors(result.fieldErrors ?? { ticker: result.message });
  };

  const pick = (r: SearchResult) => {
    seedName(r.symbol, r.name);
    setTicker(r.symbol);
    setErrors({});
  };

  const { node: hint, bad } = errors.ticker || listOpen ? { node: null, bad: false } : previewHint(preview, names[symbol]);
  const symbolOf = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  return (
    <form className="dash-form bn-add" noValidate onSubmit={(e) => void add(e)}>
      <div className="dash-form-row">
        <div className={`dash-field${errors.ticker ? ' err' : ''}`}>
          <label htmlFor="bn-ticker">Ticker</label>
          <TickerCombobox id="bn-ticker" data-autofocus autoFocus={autoFocus} value={ticker} readOnly={busy !== null} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="Ticker or company name"
            aria-invalid={errors.ticker ? true : undefined} aria-describedby={[errors.ticker && 'bn-ticker-err', 'bn-ticker-hint'].filter(Boolean).join(' ')} onChange={(v) => { setTicker(v); setErrors({}); }} onPick={pick} onOpenChange={setListOpen} onBlur={onBlur} />
          <p id="bn-ticker-hint" className={`dash-hint${bad ? ' bad' : ''}`} role="status">{busy === 'check' ? <><Spin />Checking the market</> : hint}</p>
          {errors.ticker && <p id="bn-ticker-err" className="dash-err" role="alert">{errors.ticker}</p>}
        </div>
        <MoneyField id="bn-amount" label={`Planned amount (${symbolOf}, optional)`} value={amount} error={errors.amount} disabled={busy !== null} placeholder={monthly > 0 ? String(monthly) : 'None'} onChange={(v) => { setAmount(v); setErrors({}); }} />
      </div>
      <div className="dash-actions">
        <Pill size="compact" variant="ghost" disabled={busy !== null} onClick={() => onDone(null)}>Cancel</Pill>
        <Pill size="compact" variant="primary" type="submit" disabled={busy !== null}>{busy === 'check' ? 'Checking...' : 'Add to queue'}</Pill>
      </div>
    </form>
  );
};
