// The one cash / savings balance: an amount and its currency, saved into the plan row.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { CURRENCIES } from '../../lib/currency';
import type { CurrencyCode } from '../../lib/currency';
import { MoneyField } from '../buynext/MoneyField';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { planInCurrency } from './planForm';
import type { PlanState } from './usePlan';

const OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }));

type CashDialogProps = { state: PlanState; display: CurrencyCode; opener: HTMLElement | null; onClose: () => void };

export const CashDialog = ({ state, display, opener, onClose }: CashDialogProps) => {
  const { plan, save } = state;
  const { convert } = useCurrency();
  const [cash, setCash] = useState(plan.cash > 0 ? String(plan.cash) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(plan.cash > 0 ? plan.currency : display); // a first balance starts in the currency on screen
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    // the row has one currency: the plan's other amounts move with the balance instead of being relabelled
    const moved = planInCurrency({ ...plan, cash: 0 }, currency, convert);
    if (!moved) {
      setPending(false);
      return setMessage('Exchange rates are unavailable, so the currency of your plan cannot change right now.');
    }
    const result = await save({ ...moved, cash: cash.trim() === '' ? 0 : Number(cash) });
    if (result.ok) return onClose();
    setPending(false);
    setMessage(result.message);
  };

  return (
    <Dialog titleId="cash-title" title="Cash and savings" opener={opener} busy={pending} onClose={onClose}>
      <form className="dash-form" noValidate onSubmit={(e) => void submit(e)}>
        <p>Your liquid cash and savings accounts, as one total. It adds to your net worth, not to your gain or loss.</p>
        <MoneyField id="cash-amount" label="Balance" value={cash} autoFocus disabled={pending} onChange={setCash} />
        <Select label="Currency" value={currency} options={OPTIONS} onValueChange={setCurrency} />
        {message && <p id="cash-err" className="dash-err" role="alert">{message}</p>}
        <div className="dash-actions">
          <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
          <Pill variant="primary" type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save'}</Pill>
        </div>
      </form>
    </Dialog>
  );
};
