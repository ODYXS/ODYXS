// The head of This Month's Plan: the title, this month's progress, and the quick actions (log what was put in, update the cash balance, edit the plan).
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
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
  const { logged, planned, currency: code } = progress;
  return (
    <div className="bn-month">
      <div className="bn-title">
        {title}
        <p className={`bn-pill${progress.done ? ' done' : ''}`} role="status">
          {monthLog.status === 'unavailable' ? `Monthly log: ${NOT_AVAILABLE.toLowerCase()}`
            : monthLog.status === 'error' ? 'Your monthly log could not be loaded.'
            : ready && monthLog.status === 'ready' && `${format(logged, code)}${planned === null ? '' : ` / ${format(planned, code)}`} this month`}
        </p>
      </div>
      <div className="bn-acts">
        <Pill size="compact" aria-haspopup="dialog" disabled={!ready || monthLog.status !== 'ready'} onClick={(e) => setLogging(e.currentTarget as HTMLElement)}>Log contribution</Pill>
        <Pill size="compact" aria-haspopup="dialog" disabled={plan.status !== 'ready'} onClick={(e) => setCash(e.currentTarget as HTMLElement)}>Update cash</Pill>
        {children}
      </div>
      {logging && <ContributionDialog progress={progress} opener={logging} onClose={() => setLogging(null)} />}
      {cash && <CashDialog state={plan} display={currency} opener={cash} onClose={() => setCash(null)} />}
    </div>
  );
};
