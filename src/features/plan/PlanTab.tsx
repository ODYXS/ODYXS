// The "My Plan" tab: This Month's Plan (progress and actions, the split of the next amount, one line of trajectory), then Buy Next, then the user's
// setup, folded into one line once a plan is saved (on phones it then opens as a bottom sheet). State lives in usePlanModel.
// ?focus= (dashboard/cockpitMath.ts) lights up one part: priority = the head, rule = the split, path = the trajectory.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { StickySummary } from '../../components/StickySummary';
import { usePhone } from '../../components/usePhone';
import type { Quote } from '../../lib/apiTypes';
import { CURRENCIES, MASKED } from '../../lib/currency';
import type { PortfolioRow } from '../../lib/portfolio';
import '../../theme/plan.css';
import { BuyNextCard, QueueImpact } from '../buynext/BuyNextCard';
import { MonthActions } from '../buynext/MonthActions';
import { NextMoneyCard } from '../buynext/NextMoneyCard';
import type { PlanStep } from '../dashboard/cockpitMath';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import type { Evolution } from '../dashboard/data/usePortfolioHistory';
import { Dialog } from '../dashboard/Dialog';
import { holdingKinds } from '../dashboard/ideas';
import { RadioGroup } from '../dashboard/RadioGroup';
import { portfolioRisk } from '../dashboard/riskMath';
import { useRecommendations } from '../dashboard/useRecommendations';
import { NOT_AVAILABLE } from './planData';
import type { PlanForm } from './planForm';
import { CORE_PCT, DISCLAIMER, RATES, riskWarning } from './planMath';
import type { PlanModel } from './usePlanModel';

type PlanTabProps = { model: PlanModel; rows: PortfolioRow[]; quotes: Record<string, Quote>; evo: Evolution; focus: PlanStep | null };

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 month' : `${i + 1} months` }));
const MODES = [{ value: 'direct', label: 'I know it' }, { value: 'income', label: 'Work it out' }] as const;
const GOAL_OPTIONS = [{ value: 'wealth', label: 'Wealth' }, { value: 'purchase', label: 'Purchase' }, { value: 'runway', label: 'Student runway' }] as const;
const RISK_OPTIONS = [{ value: 'cautious', label: 'Cautious' }, { value: 'balanced', label: 'Balanced' }, { value: 'growth', label: 'Growth' }] as const;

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
  const { form, set, errors, status, loading, money, currency, input, result, pending, canSave } = model;
  const symbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void model.save();
  };
  return (
    <>
      <form className="dash-form" noValidate onSubmit={submit}>
        <fieldset className="pl-group" disabled={status === 'loading'}>
          <legend className="sr">Your figures, in {currency}</legend>
          <div className="dash-form-row">
            <div className="dash-field">
              <span className="dash-lab">Portfolio value</span>
              <p className="pl-figure">{loading ? '...' : money(input.invested)}</p>
              <p className="dash-note-sm pl-hint">
                From your holdings at live prices{unpriced > 0 && !loading ? `; ${unpriced} without a price ${unpriced === 1 ? 'is' : 'are'} left out` : ''}.
              </p>
            </div>
            <Field id="pl-cash" label={`Cash (${symbol})`} value={form.cash} error={errors.cash} placeholder="0" onChange={(cash) => set({ cash })} />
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
          <Pill variant="primary" type="submit" disabled={!canSave || pending}>{pending ? 'Saving...' : 'Save plan'}</Pill>
        </div>
      </form>
    </>
  );
};

export const PlanTab = ({ model, rows, quotes, evo, focus }: PlanTabProps) => {
  const { text, status, loading, currency, input, result, configured, money } = model;
  const unpriced = rows.filter((r) => r.valuation.stale).length;
  const screen = useRecommendations('all'); // for the type of each holding, as in the Risk check
  const kinds = useMemo(() => holdingKinds(screen.data?.items ?? null, quotes, rows), [screen.data, quotes, rows]);
  const scored = !loading && screen.status !== 'loading' && !(evo.status === 'loading' && !evo.series); // everything behind the risk score is in
  // the score of the Risk check, computed the way RiskCard does it
  const risk = useMemo(
    () => portfolioRisk({ rows, displayCurrency: currency, history: evo.series ? { points: evo.series.points, status: 'ready' } : undefined, kinds }),
    [rows, currency, evo.series, kinds],
  );
  const score = scored && risk.level !== 'unknown' ? risk.score : null;
  const warning = score === null ? null : riskWarning(input.risk, risk.level, score);

  const phone = usePhone();
  const [editing, setEditing] = useState<HTMLElement | null>(null); // the button that opened the setup
  const [jump, setJump] = useState(0); // "Edit plan" was pressed: go to the setup
  const setup = useRef<HTMLElement>(null);
  const lit = useRef<HTMLElement | null>(null);
  const sheet = phone && configured;
  const open = !configured || editing !== null;

  // the part an address points at takes the keyboard and the screen, once it is there
  useEffect(() => {
    if (!focus || loading) return;
    lit.current?.focus({ preventScroll: true });
    lit.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [focus, loading]);

  useEffect(() => {
    if (!jump) return;
    setup.current?.focus({ preventScroll: true });
    setup.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [jump]);

  // saved: the form has nothing left to say, the new answer is above it
  useEffect(() => {
    if (!result?.ok) return;
    if (!(sheet && editing)) setup.current?.focus({ preventScroll: true }); // the Save button is about to go
    setEditing(null);
  }, [result]);

  const editPlan = (opener: HTMLElement) => {
    setEditing(opener);
    if (!sheet) setJump((n) => n + 1);
  };

  const part = (id: PlanStep, className: string) => ({
    id: `plan-${id}`,
    className: id === focus ? `${className} lit` : className,
    ...(id === focus && { tabIndex: -1, ref: (el: HTMLElement | null) => { lit.current = el; } }),
  });

  const corePct = CORE_PCT[input.risk];
  const nameOf = (options: readonly { value: string; label: string }[], value: string) => options.find((o) => o.value === value)?.label ?? value;
  const { years, end, buffer } = model.directive;

  return (
    <>
      <section className="glass-card lg dash-card pm" aria-labelledby="plan-title" aria-busy={loading}>
        <div {...part('priority', 'pm-head')}>
          <MonthActions monthly={input.monthly} ready={!loading} title={<h2 id="plan-title" className="dash-h">This Month&rsquo;s Plan</h2>}>
            {!loading && (
              <Pill size="compact" variant="ghost" aria-haspopup={sheet ? 'dialog' : undefined} onClick={(e) => editPlan(e.currentTarget as HTMLElement)}>
                <Icon name="tools" className="ic-sm" /><span>Edit plan</span>
              </Pill>
            )}
          </MonthActions>
          {!loading && buffer.state !== 'complete' && <p className="pl-line">{text.priority}</p>}
          <QueueImpact model={model} rows={rows} kinds={kinds} evo={evo} ready={scored} />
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
            <div {...part('rule', 'pm-split')}>
              <NextMoneyCard model={model} rows={rows} kinds={kinds} />
            </div>
            <details {...part('path', 'pm-traj')} open={focus === 'path' || undefined}>
              <summary>
                <span>{input.monthly > 0 ? <>{years}-year base projection: <b>about {money(end.base)}</b></> : 'No projection yet: enter a monthly amount'}</span>
                {score !== null && <span>Risk check: <b>{score}/100</b></span>}
                <span>Risk comfort: <b>{nameOf(RISK_OPTIONS, input.risk)}</b></span>
                <span className="pm-more">Details<Icon name="chevronRight" className="ic-sm" /></span>
              </summary>
              <div className="pm-details">
                <p>{text.path}</p>
                {text.goal && <p><b>{text.goal}</b></p>}
                {buffer.state === 'complete' && <p>{text.priority}</p>}
                <p>{text.rule}</p>
                {score !== null && !warning && <p>Your comfort level fits your Risk check: {risk.level}, {score} out of 100.</p>}
                <p className="dash-note-sm">Assumed returns a year on invested money: low {RATES.low}%, base {RATES.base}%, high {RATES.high}%. Cash is counted at 0%. Fees, taxes and inflation are not included. These are assumptions, not a forecast, and you can lose money.</p>
                <p className="dash-note-sm">{DISCLAIMER}</p>
              </div>
            </details>
            {warning && <p className="pl-warn" role="status">{warning}</p>}
          </>
        )}
      </section>

      <BuyNextCard model={model} rows={rows} kinds={kinds} evo={evo} ready={scored} />

      {!loading && (
        <section ref={setup} tabIndex={-1} className="glass-card lg dash-card pl-inputs" aria-labelledby="plan-in-title">
          {configured ? (
            <div className="pm-setup">
              <div>
                <h2 id="plan-in-title" className="dash-k">My setup</h2>
                <p>
                  {money(input.monthly)}/mo &middot; {corePct}/{100 - corePct} split &middot; {nameOf(GOAL_OPTIONS, input.goal)} &middot; {input.bufferMonths} mo buffer
                  {model.unsaved && ' (not saved yet)'}
                </p>
                {result?.ok && <p className="dash-muted" role="status">{result.message}</p>}
              </div>
              <Pill size="compact" className="pm-toggle" aria-expanded={editing !== null} aria-haspopup={sheet ? 'dialog' : undefined} onClick={(e) => setEditing(editing ? null : (e.currentTarget as HTMLElement))}>
                <span>Edit</span><Icon name="chevronDown" className="ic-sm" />
              </Pill>
            </div>
          ) : (
            <h2 id="plan-in-title" className="dash-h">Your situation</h2>
          )}
          {open && !sheet && <div className={configured ? 'pm-form' : undefined}><PlanForm model={model} unpriced={unpriced} /></div>}
        </section>
      )}
      {sheet && editing && (
        <Dialog titleId="plan-sheet-title" title="Edit my numbers" opener={editing} busy={model.pending} onClose={() => setEditing(null)}>
          <StickySummary label="Your next move" main={loading ? 'Loading...' : text.short} sub={loading ? '' : text.shortEnd} />
          <PlanForm model={model} unpriced={unpriced} />
        </Dialog>
      )}
    </>
  );
};
