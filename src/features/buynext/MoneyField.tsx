// A labelled amount field that stays masked while amounts are hidden: the figure is readable only while it is being typed.
import { useState } from 'react';
import { MASKED } from '../../lib/currency';
import { useCurrency } from '../dashboard/data/CurrencyContext';

type MoneyFieldProps = { id: string; label: string; value: string; error?: string | null; placeholder?: string; disabled?: boolean; autoFocus?: boolean; onChange: (v: string) => void };

export const MoneyField = ({ id, label, value, error, placeholder, disabled = false, autoFocus = false, onChange }: MoneyFieldProps) => {
  const { hidden } = useCurrency();
  const [typing, setTyping] = useState(false);
  const masked = hidden && !typing;
  return (
    <div className={`dash-field${error ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {/* the keyboard starts here only when that shows nothing hidden */}
      <input id={id} type="text" inputMode="decimal" autoComplete="off" data-autofocus={(autoFocus && !hidden) || undefined} readOnly={disabled} value={masked && value !== '' ? MASKED : value} placeholder={masked && placeholder ? MASKED : placeholder}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => onChange(e.target.value)} />
      {error && <p id={`${id}-err`} className="dash-err" role="alert">{error}</p>}
    </div>
  );
};
