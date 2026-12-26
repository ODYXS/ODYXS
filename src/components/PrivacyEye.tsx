// The privacy switch: one press hides every amount of the user, another shows them again. Percentages and public prices stay.
import { useCurrency } from '../features/dashboard/data/CurrencyContext';
import { Icon } from './icons';

export const PrivacyEye = ({ className = '' }: { className?: string }) => {
  const { hidden, setHidden } = useCurrency();
  return (
    <button type="button" className={`eye ${className}`.trim()} aria-label="Hide amounts" aria-pressed={hidden} title={hidden ? 'Amounts are hidden' : 'Hide amounts'} onClick={() => setHidden(!hidden)}>
      <Icon name={hidden ? 'eyeOff' : 'eye'} />
    </button>
  );
};
