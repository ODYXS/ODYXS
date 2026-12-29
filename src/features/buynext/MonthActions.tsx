// The head of This Month's Plan: the title, this month's progress, and the quick actions (log what was put in, update the cash balance, edit the plan).
// Phones: the edit action sits with the title, the progress is a full-width row with a track, and the two other actions share the width.
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import { parseNumber } from '../../lib/compound';
import { CURRENCIES } from '../../lib/currency';
import '../../theme/buynext.css';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { CashDialog } from '../plan/CashDialog';
import { NOT_AVAILABLE } from '../plan/planData';
import { monthOf } from '../portfolio/monthLog';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { monthProgress, progressText } from './buyNextView';
import type { MonthProgress } from './buyNextView';
import { MoneyField } from './MoneyField';

const ContributionDialog = ({ progress, opener, onClose }: { progress: MonthProgress; opener: HTMLElement; onClose: () => void }) => {
  const { monthLog } = usePortfolio();
  const { format } = useCurrency();
  const { currency, logged, planned } = progress;
  const rest = planned === null ? 0 : Math.round((planned - logged) * 100) / 100;
  const [text, setText] = useState(rest > 0 ? String(rest) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setProblem(null);
    const result = await monthLog.addContribution(parseNumber(text), currency); // checks the amount itself
    if (result.ok) return onClose();
    setPending(false);
    setProblem(result.message);
  };

  return (
    <Dialog titleId="log-title" title="Log this month's contribution" opener={opener} busy={pending} onClose={onClose}>
      <form className="dash-form" noValidate onSubmit={(e) => void submit(e)}>
        <p>What you invested or set aside this month. {logged > 0 ? 'It adds to what is logged already.' : 'It only keeps track: your cash and holdings stay as they are.'}</p>
        <MoneyField id="log-amount" label={`Amount (${CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency})`} value={text} error={problem} autoFocus disabled={pending} onChange={(v) => { setText(v); setProblem(null); }} />
        <p className="dash-muted pl-line">{progressText(progress, format)}</p>
        <div className="dash-actions">
          <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
          <Pill variant="primary" type="submit" disabled={pending}>{pending ? 'Saving...' : 'Log it'}</Pill>
        </div>
      </form>
    </Dialog>
  );
};

type MonthActionsProps = { monthly: number; ready: boolean; title: ReactNode; children?: ReactNode }; // monthly: the plan's amount, in the display currency

export const MonthActions = ({ monthly, ready, title, children }: MonthActionsProps) => {
  const { monthLog, plan } = usePortfolio();
  const { currency, convert, format } = useCurrency();
  const [logging, setLogging] = useState<HTMLElement | null>(null); // the button that opened the dialog
  const [cash, setCash] = useState<HTMLElement | null>(null);
  const progress = monthProgress(monthLog.rows.find((r) => r.month === monthOf()), monthly, currency, convert);
  const { logged, planned, currency: code, done } = progress;
  const phone = usePhone();
  const trouble = monthLog.status === 'unavailable' ? `Monthly log: ${NOT_AVAILABLE.toLowerCase()}` : monthLog.status === 'error' ? 'Your monthly log could not be loaded.' : null;
  const shown = ready && monthLog.status === 'ready';
  const actions = (
    <>
      <Pill size="compact" aria-haspopup="dialog" disabled={!shown} onClick={(e) => setLogging(e.currentTarget as HTMLElement)}>Log contribution</Pill>
      <Pill size="compact" aria-haspopup="dialog" disabled={plan.status !== 'ready'} onClick={(e) => setCash(e.currentTarget as HTMLElement)}>Update cash</Pill>
    </>
  );
  return (
    <div className="bn-month">
      {phone ? (
        <>
          <div className="bn-title">{title}{children}</div>
          <div className="bn-progress" role="status">
            {trouble && <p>{trouble}</p>}
            {shown && (
              <>
                <p>
                  <span>{format(logged, code)}{planned === null ? ' this month' : ` of ${format(planned, code)}`}</span>
                  {planned !== null && <b>{done ? 'Done' : `${format(planned - logged, code)} left`}</b>}
                </p>
                {planned !== null && <span className={`bn-track${done ? ' done' : ''}`} aria-hidden="true"><i style={{ width: `${Math.min(100, (logged / planned) * 100)}%` }} /></span>}
              </>
            )}
          </div>
          <div className="bn-acts">{actions}</div>
        </>
      ) : (
        <>
          <div className="bn-title">
            {title}
            <p className={`bn-pill${done ? ' done' : ''}`} role="status">
              {trouble ?? (shown && `${format(logged, code)}${planned === null ? '' : ` / ${format(planned, code)}`} this month`)}
            </p>
          </div>
          <div className="bn-acts">
            {actions}
            {children}
          </div>
        </>
      )}
      {logging && <ContributionDialog progress={progress} opener={logging} onClose={() => setLogging(null)} />}
      {cash && <CashDialog state={plan} display={currency} opener={cash} onClose={() => setCash(null)} />}
    </div>
  );
};
