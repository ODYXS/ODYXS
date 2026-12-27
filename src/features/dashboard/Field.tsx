// The labelled field of the position forms (Add / edit position, the screenshot checklist): label, input, error and helper line.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { MASKED } from '../../lib/currency';

// check: read from a screenshot and not certain, so the label says "Check".
// hint: a helper line under the input, a live region so it exists even while empty (null); undefined = no line at all
type FieldProps = { id: string; label: string; error?: string; check?: boolean; hint?: ReactNode; hintBad?: boolean; children: ReactNode };

export const Field = ({ id, label, error, check, hint, hintBad, children }: FieldProps) => (
  <div className={`dash-field${error ? ' err' : ''}`}>
    <label htmlFor={id}>{label}{check && <> <span className="dash-badge shot-check">Check</span></>}</label>
    {children}
    {error && <p id={`${id}-err`} className="dash-err">{error}</p>}
    {hint !== undefined && <p id={`${id}-hint`} className={`dash-hint${hintBad ? ' bad' : ''}`} role="status">{hint}</p>}
  </div>
);

export const aria = (id: string, error?: string, hint = false) => ({
  id,
  'aria-invalid': error ? true : undefined,
  'aria-describedby': [error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined,
});

// With amounts hidden, a figure the form was filled with stays masked until its field has the focus: <input {...mask(id, value)} />
export const useMask = (on: boolean) => {
  const [typing, setTyping] = useState('');
  return (id: string, value: string) => ({ value: on && value !== '' && typing !== id ? MASKED : value, onFocus: () => setTyping(id), onBlur: () => setTyping('') });
};
