// The "My Plan" tab: the three-step directive first, then the figures behind it, editable at any time. State lives in usePlanModel.
// Up to 640px the figures wait in a bottom sheet behind "Edit my numbers", so the answer comes first. ?focus= (dashboard/cockpitMath.ts) lights up
// one step, e.g. the monthly rule when the reader comes from a Risk check alert. Under the answer: this month's log, Buy Next, the next contribution.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { StickySummary } from '../../components/StickySummary';
import { usePhone } from '../../components/usePhone';
import type { Quote } from '../../lib/apiTypes';
import { CURRENCIES, MASKED } from '../../lib/currency';
import type { PortfolioRow } from '../../lib/portfolio';
import '../../theme/plan.css';
import { BuyNextCard } from '../buynext/BuyNextCard';
import { MonthActions } from '../buynext/MonthActions';
import { NextMoneyCard } from '../buynext/NextMoneyCard';
import type { PlanStep } from '../dashboard/cockpitMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import type { Evolution } from '../dashboard/data/usePortfolioHistory';
import { Dialog } from '../dashboard/Dialog';
import { holdingKinds } from '../dashboard/ideas';
import { RadioGroup } from '../dashboard/RadioGroup';
import { portfolioRisk } from '../dashboard/riskMath';
import type { Kind } from '../dashboard/riskMath';
import { Trace } from '../dashboard/Trace';
import { useRecommendations } from '../dashboard/useRecommendations';
import { NOT_AVAILABLE } from './planData';
import type { PlanForm } from './planForm';
import { DISCLAIMER, RATES, riskWarning } from './planMath';
import type { PlanModel } from './usePlanModel';

type PlanTabProps = { model: PlanModel; rows: PortfolioRow[]; quotes: Record<string, Quote>; evo: Evolution; focus: PlanStep | null };

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 month' : `${i + 1} months` }));
const MODES = [{ value: 'direct', label: 'I know it' }, { value: 'income', label: 'Work it out' }] as const;
const GOAL_OPTIONS = [{ value: 'wealth', label: 'Wealth' }, { value: 'purchase', label: 'Purchase' }, { value: 'runway', label: 'Student runway' }] as const;
const RISK_OPTIONS = [{ value: 'cautious', label: 'Cautious' }, { value: 'balanced', label: 'Balanced' }, { value: 'growth', label: 'Growth' }] as const;

// the chosen comfort against the score of the Risk check, computed the way RiskCard does it
const RiskFit = ({ comfort, rows, kinds, evo, ready }: { comfort: PlanForm['risk']; rows: PortfolioRow[]; kinds: Record<string, Kind>; evo: Evolution; ready: boolean }) => {
  const { currency } = useCurrency();
  const { series } = evo;
  const risk = useMemo(
    () => portfolioRisk({ rows, displayCurrency: currency, history: series ? { points: series.points, status: 'ready' } : undefined, kinds }),
    [rows, currency, series, kinds],
  );
  if (!ready || risk.score === null || risk.level === 'unknown') return null;
  const warning = riskWarning(comfort, risk.level, risk.score);
  return warning
    ? <p className="pl-warn" role="status">{warning}</p>
    : <p className="dash-muted pl-line">Your comfort level fits your Risk check: {risk.level}, {risk.score} out of 100.</p>;
};

type FieldProps = { id: string; label: string; value: string; error?: string; hint?: string; inputMode?: 'decimal' | 'numeric'; placeholder?: string; onChange: (v: string) => void };

const Field = ({ id, label, value, error, hint, inputMode = 'decimal', placeholder, onChange }: FieldProps) => {
  const { hidden } = useCurrency();
  const [typing, setTyping] = useState(false);
  const masked = hidden && inputMode === 'decimal' && !typing && value !== ''; // an amount is readable only while it is being typed
  return (
    <div className={`dash-field${error ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" inputMode={inputMode} autoComplete="off" value={masked ? MASKED : value} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={placeholder} aria-invalid={error ? true : undefined}
        aria-describedby={[error && `${id}-err`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined} onChange={(e) => onChange(e.target.value)} />
      {hint && <p id={`${id}-hint`} className="dash-note-sm pl-hint">{hint}</p>}
      {error && <p id={`${id}-err`} className="dash-err">{error}</p>}
    </div>
  );
};

type FormProps = { model: PlanModel; unpriced: number };

const PlanForm = ({ model, unpriced }: FormProps) => {
  const { form, set, errors, status, loading, money, currency, input, handoff, result, pending, canSave } = model;
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void model.save();
  };
  return (
    <>
      {handoff && (
        <p className="dash-note" role="status">
          From the calculator: {money(handoff.initial, handoff.currency)} to start, {money(handoff.monthly, handoff.currency)} a month, {handoff.years} years at {handoff.rate}% a year.
          The monthly amount and the target year are filled in below. {model.lumpUsed ? 'The starting amount is entered as cash.' : 'The starting amount is not added: your plan starts from your real portfolio and cash.'} Your plan uses its own rates, not {handoff.rate}%. Nothing is saved until you press Save.
        </p>
      )}
      <form className="dash-form" noValidate onSubmit={submit}>
        <fieldset className="pl-group" disabled={status === 'loading'}>
          <legend className="sr">Your figures, in {currency}</legend>
          <div className="dash-form-row">
            <div className="dash-field">
              <span className="dash-lab">Invested portfolio</span>
              <p className="pl-figure">{loading ? '...' : money(input.invested)}</p>
              <p className="dash-note-sm pl-hint">
                From your holdings at live prices{unpriced > 0 && !loading ? `; ${unpriced} without a price ${unpriced === 1 ? 'is' : 'are'} left out` : ''}.
              </p>
            </div>
            <Field id="pl-cash" label={`Cash and savings (${symbol})`} value={form.cash} error={errors.cash} placeholder="0" onChange={(cash) => set({ cash })} />
          </div>

          <div className="dash-field">
            <span className="dash-lab">Monthly amount to save or invest</span>
            <RadioGroup label="How to enter the monthly amount" value={form.mode} options={MODES} onChange={(mode) => set({ mode })} />
          </div>
          <div className="dash-form-row">
            {form.mode === 'direct'
              ? <Field id="pl-monthly" label={`Amount each month (${symbol})`} value={form.monthly} error={errors.monthly} placeholder="0" onChange={(monthly) => set({ monthly })} />
              : <Field id="pl-income" label={`Income each month (${symbol})`} value={form.income} error={errors.income} placeholder="0"
                  hint={`Not saved. Minus your essential expenses: ${money(model.values.monthly_saving)} a month.`} onChange={(income) => set({ income })} />}
            <Field id="pl-expenses" label={`Monthly essentials (${symbol})`} value={form.expenses} error={errors.expenses} placeholder="0" onChange={(expenses) => set({ expenses })} />
          </div>
          {model.note && <p className="dash-err" role="status">{model.note}</p>}

          <div className="dash-field">
            <Select label="Safety buffer (months of expenses)" value={form.bufferMonths} options={MONTH_OPTIONS} onValueChange={(bufferMonths) => set({ bufferMonths })} />
          </div>
          <div className="dash-field">
            <span className="dash-lab">Main goal</span>
            <RadioGroup label="Main goal" value={form.goal} options={GOAL_OPTIONS} onChange={(goal) => set({ goal })} />
          </div>
          <div className="dash-form-row">
            <Field id="pl-goal-amount" label={`Target (${symbol}, optional)`} value={form.goalAmount} error={errors.goalAmount} onChange={(goalAmount) => set({ goalAmount })} />
            <Field id="pl-goal-year" label="Target year (optional)" value={form.goalYear} error={errors.goalYear} inputMode="numeric" placeholder={String(input.year + model.directive.years)} onChange={(goalYear) => set({ goalYear })} />
          </div>
          <div className="dash-field">
            <span className="dash-lab">Risk comfort</span>
            <RadioGroup label="Risk comfort" value={form.risk} options={RISK_OPTIONS} onChange={(risk) => set({ risk })} />
            <p className="dash-note-sm pl-hint">Sets how much goes to broad funds and how much to your own picks.</p>
          </div>
        </fieldset>

        {result && <p className={result.ok ? 'dash-muted pl-line' : 'dash-err'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}
        <div className="dash-actions">
          {handoff && <Pill onClick={model.discard} disabled={pending}>Discard these numbers</Pill>}
          <Pill variant="primary" type="submit" disabled={!canSave || pending}>{pending ? 'Saving...' : handoff ? 'Save as my plan' : 'Save plan'}</Pill>
        </div>
      </form>
    </>
  );
};

export const PlanTab = ({ model, rows, quotes, evo, focus }: PlanTabProps) => {
  const { text, status, loading, currency, input, handoff, result } = model;
  const unpriced = rows.filter((r) => r.valuation.stale).length;
  const screen = useRecommendations('all'); // for the type of each holding, as in the Risk check
  const kinds = useMemo(() => holdingKinds(screen.data?.items ?? null, quotes, rows), [screen.data, quotes, rows]);
  const scored = !loading && screen.status !== 'loading' && !(evo.status === 'loading' && !evo.series); // everything behind the risk score is in
  const phone = usePhone();
  const [editing, setEditing] = useState<HTMLElement | null>(null); // phones: the button that opened the sheet
  const lit = useRef<HTMLLIElement>(null);

  // the step an address points at takes the keyboard and the screen, once it is there
  useEffect(() => {
    if (!focus || loading) return;
    lit.current?.focus({ preventScroll: true });
    lit.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [focus, loading]);

  // saved: the sheet has nothing left to say, the new answer is under it
  useEffect(() => { if (result?.ok) setEditing(null); }, [result]);

  const step = (id: PlanStep, title: string, body: ReactNode) => (
    <li id={`plan-${id}`} {...(id === focus && { ref: lit, tabIndex: -1, className: 'lit' })}>
      <h3 className="dash-k">{title}</h3>
      {body}
    </li>
  );

  return (
    <>
      <section className="glass-card lg dash-card" aria-labelledby="plan-title" aria-busy={loading}>
        <div>
          <div className="dash-title">
            <h2 id="plan-title" className="dash-h">Your directive</h2>
            <Trace title="Your trajectory">
              <p>Assumed returns a year on invested money: low {RATES.low}%, base {RATES.base}%, high {RATES.high}%. Cash is counted at 0%.</p>
              <p className="po-note">Fees, taxes and inflation are not included. These are assumptions, not a forecast, and you can lose money.</p>
            </Trace>
          </div>
          <p className="dash-note-sm">{DISCLAIMER}</p>
        </div>
        {status === 'unavailable' && <p className="dash-note" role="status">Saving is {NOT_AVAILABLE.toLowerCase().replace('.', '')}. Your plan works until you leave this page.</p>}
        {status === 'error' && <p className="dash-err" role="alert">Your saved plan could not be loaded, so saving is off to keep it safe. Reload the page to try again.</p>}
        {model.unconverted && <p className="dash-err" role="alert">Your saved amounts cannot be shown in {currency} right now (missing exchange rate), so they are left empty and saving is off.</p>}
        {loading ? (
          <div className="pl-skel">
            <p className="sr" role="status">Loading your plan</p>
            <i className="dash-bone dash-bone-lg" aria-hidden="true" />
            <i className="dash-bone" aria-hidden="true" />
          </div>
        ) : (
          <>
            <ol className="pl-steps">
              {step('priority', 'Step 1: priority now', <p>{text.priority}</p>)}
              {step('rule', 'Step 2: monthly investing rule', <p>{text.rule}</p>)}
              {step('path', 'Step 3: trajectory', <><p>{text.path}</p>{text.goal && <p><b>{text.goal}</b></p>}</>)}
            </ol>
            {rows.length > 0 && <RiskFit comfort={input.risk} rows={rows} kinds={kinds} evo={evo} ready={scored} />}
          </>
        )}
        {!loading && <MonthActions monthly={input.monthly} />}
        {phone && (
          <>
            {result?.ok && <p className="dash-muted pl-line" role="status">{result.message}</p>}
            {handoff && <p className="dash-note-sm">Your calculator figures are filled in. Nothing is saved until you press Save.</p>}
            <Pill variant="primary" onClick={(e) => setEditing(e.currentTarget as HTMLElement)}>{handoff ? 'Check and save my numbers' : 'Edit my numbers'}</Pill>
          </>
        )}
      </section>

      <BuyNextCard model={model} rows={rows} kinds={kinds} evo={evo} ready={scored} />
      <NextMoneyCard model={model} rows={rows} kinds={kinds} />

      {!phone && (
        <section className="glass-card lg dash-card pl-inputs" aria-labelledby="plan-in-title">
          <h2 id="plan-in-title" className="dash-h">Your situation</h2>
          <PlanForm model={model} unpriced={unpriced} />
        </section>
      )}
      {phone && editing && (
        <Dialog titleId="plan-in-title" title="Edit my numbers" opener={editing} busy={model.pending} onClose={() => setEditing(null)}>
          <StickySummary label="Your next move" main={loading ? 'Loading...' : text.short} sub={loading ? '' : text.shortEnd} />
          <PlanForm model={model} unpriced={unpriced} />
        </Dialog>
      )}
    </>
  );
};
