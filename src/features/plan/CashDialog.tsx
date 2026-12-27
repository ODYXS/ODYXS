// Update cash: the one balance on top, then add or withdraw an amount, or set the exact total. Saved into the plan row.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { LiquidTabs } from '../../components/LiquidTabs';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { CURRENCIES, DISPLAY_CURRENCIES } from '../../lib/currency';
import type { CurrencyCode } from '../../lib/currency';
import '../../theme/quickactions.css';
import { MoneyField } from '../buynext/MoneyField';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { cashAfter } from './cashMath';
import { NOT_AVAILABLE } from './planData';
import type { PlanState } from './usePlan';

const MODES = [{ value: 'change', label: 'Add / Withdraw' }, { value: 'set', label: 'Set exact total' }] as const;
// a phone's decimal keypad has no minus key: the direction is a choice of its own
const SIGNS = [{ value: 'add', label: '+ Add' }, { value: 'withdraw', label: '\u2212 Withdraw' }] as const;
const PRESETS = [50, 100, 250];
const symbolOf = (code: CurrencyCode) => CURRENCIES.find((c) => c.code === code)!.symbol;

type CashDialogProps = { state: PlanState; display: CurrencyCode; opener: HTMLElement | null; onClose: () => void };

export const CashDialog = ({ state, display, opener, onClose }: CashDialogProps) => {
  const { plan, status, save } = state;
  const { convert, format } = useCurrency();
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('change');
  const [sign, setSign] = useState<(typeof SIGNS)[number]['value']>('add');
  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const [tried, setTried] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const ready = status === 'ready'; // saving over a balance that never loaded would wipe the row
  const currency = picked ?? (plan.cash > 0 ? plan.currency : display); // a first balance starts in the currency on screen
  const codes = DISPLAY_CURRENCIES.includes(plan.currency) ? DISPLAY_CURRENCIES : [...DISPLAY_CURRENCIES, plan.currency];
  const way = mode === 'set' ? 'set' : sign;
  const result = cashAfter(plan, way, amount, currency, convert);
  const blank = amount.trim() === '';
  const problem = !result.ok && (!blank || tried) ? result.message : null;
  const next = result.ok ? result.plan : plan;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending || !ready) return;
    if (!result.ok) return setTried(true);
    setPending(true);
    setMessage(null);
    const saved = await save(result.plan);
    if (saved.ok) return onClose();
    setPending(false);
    setMessage(saved.message);
  };

  return (
    <Dialog titleId="cash-title" title="Update cash" opener={opener} busy={pending} onClose={onClose}>
      <form className="dash-form" noValidate onSubmit={(e) => void submit(e)}>
        {ready ? (
          <p className="cash-now">Current balance <b>{format(plan.cash, plan.currency)}</b></p>
        ) : (
          <p className="dash-muted" role="status">{status === 'loading' ? 'Loading your balance...' : status === 'unavailable' ? NOT_AVAILABLE : 'Your cash balance could not be loaded. Reload the page to try again.'}</p>
        )}
        <LiquidTabs kind="radio" label="How to update" items={MODES} value={mode} onChange={setMode} />
        {mode === 'change' && <LiquidTabs kind="radio" label="Add or withdraw" items={SIGNS} value={sign} onChange={setSign} />}
        <MoneyField id="cash-amount" label={mode === 'set' ? 'New total' : 'Amount'} value={amount} autoFocus disabled={pending} onChange={setAmount} />
        {mode === 'change' && (
          <div className="cash-presets" role="group" aria-label="Quick amounts">
            {PRESETS.map((n) => (
              <Pill key={n} size="compact" disabled={pending} onClick={() => setAmount(String(n))}>{sign === 'add' ? '+' : '\u2212'}{symbolOf(currency)}{n}</Pill>
            ))}
          </div>
        )}
        <Select label="Currency" value={currency} options={codes.map((code) => ({ value: code, label: `${symbolOf(code)} ${code}` }))} onValueChange={setPicked} />
        {ready && (
          <p className={problem ? 'dash-err' : 'cash-next'} role="status">
            {problem ?? <>New balance: <b>{format(next.cash, next.currency)}</b></>}
          </p>
        )}
        <p className="dash-note-sm">All your cash, as one total. It adds to your net worth, not to your gain or loss.</p>
        {message && <p className="dash-err" role="alert">{message}</p>}
        <div className="dash-actions">
          <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
          <Pill variant="primary" type="submit" disabled={pending || !ready}>{pending ? 'Saving...' : 'Save'}</Pill>
        </div>
      </form>
    </Dialog>
  );
};
