// The live plan of the dashboard: the saved row, the unsaved edits of this session and the numbers from the calculator, merged into one form,
// and the directive computed from it with the real holdings. Call it once, in DashboardView, so the card, the chart and the tab always agree.
import { useState } from 'react';
import type { Quote } from '../../lib/apiTypes';
import type { CurrencyCode } from '../../lib/currency';
import type { PortfolioSummary } from '../../lib/portfolio';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import type { QuotesStatus } from '../dashboard/data/useLiveQuotes';
import type { RowsStatus } from '../dashboard/data/useOwnedRows';
import { pricedHoldings } from '../dashboard/holdingsMath';
import { holdingKinds } from '../dashboard/ideas';
import { clearHandoff, editsInCurrency, formFrom, parseForm, planInCurrency, readHandoff } from './planForm';
import type { PlanForm } from './planForm';
import { DEFAULT_PLAN } from './planData';
import { bufferOf, directive, directiveText, gapOf } from './planMath';
import type { PlanInput } from './planMath';
import type { PlanState } from './usePlan';

type Args = { stored: PlanState; summary: PortfolioSummary; quotes: Record<string, Quote>; positionsStatus: RowsStatus; quotesStatus: QuotesStatus };

export const usePlanModel = ({ stored, summary, quotes, positionsStatus, quotesStatus }: Args) => {
  const { currency, convert, format, ratesStatus } = useCurrency();
  const [edits, setEdits] = useState<{ currency: CurrencyCode; patch: Partial<PlanForm> } | null>(null);
  const [handoff, setHandoff] = useState(readHandoff);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  // a balance saved from the Overview dialog replaces a cash figure still being edited here
  const [seenCash, setSeenCash] = useState(stored.plan.cash);
  if (seenCash !== stored.plan.cash) {
    setSeenCash(stored.plan.cash);
    if (edits) setEdits({ ...edits, patch: { ...edits.patch, cash: undefined } });
  }

  const year = new Date().getFullYear();
  const loading = stored.status === 'loading' || positionsStatus === 'loading' || ratesStatus === 'loading' ||
    (summary.rows.length > 0 && (quotesStatus === 'idle' || quotesStatus === 'loading'));

  const saved = planInCurrency(stored.plan, currency, convert);
  const base = formFrom(saved ?? { ...DEFAULT_PLAN, currency, buffer_months: stored.plan.buffer_months, goal: stored.plan.goal, risk: stored.plan.risk });

  // the calculator's numbers, as if typed: monthly amount and year; the lump sum only counts as cash for someone with nothing recorded yet
  let carried: Partial<PlanForm> = {};
  let lumpUsed = false;
  if (handoff && stored.status !== 'loading') {
    lumpUsed = handoff.initial > 0 && !(stored.plan.cash > 0) && positionsStatus === 'ready' && summary.rows.length === 0;
    carried = editsInCurrency(
      { mode: 'direct', monthly: String(handoff.monthly), goalYear: String(year + handoff.years), ...(lumpUsed && { cash: String(handoff.initial) }) },
      handoff.currency, currency, convert,
    );
  }
  const kept = Object.fromEntries(Object.entries(edits?.patch ?? {}).filter(([, v]) => v !== undefined)) as Partial<PlanForm>;
  const typed = edits ? editsInCurrency(kept, edits.currency, currency, convert) : {};
  const form: PlanForm = { ...base, ...carried, ...typed };
  const parsed = parseForm(form, currency, year);

  const kinds = holdingKinds(null, quotes, summary.rows);
  const input: PlanInput = {
    invested: summary.netWorth,
    cash: parsed.plan.cash,
    monthly: parsed.plan.monthly_saving,
    expenses: parsed.plan.monthly_expenses,
    bufferMonths: parsed.plan.buffer_months,
    goal: parsed.plan.goal,
    goalAmount: parsed.plan.goal_amount,
    goalYear: parsed.plan.goal_year,
    risk: parsed.plan.risk,
    holdings: pricedHoldings(summary.rows).map((h) => ({ ticker: h.ticker, value: h.value, kind: kinds[h.ticker.toUpperCase()] })),
    year,
  };
  const plan = directive(input);

  const set = (patch: Partial<PlanForm>) => {
    setResult(null);
    setEdits({ currency, patch: { ...typed, ...patch } });
  };

  const dropHandoff = () => {
    clearHandoff();
    setHandoff(null);
  };

  // a failed load must never be overwritten by the empty form; a missing table cannot be written at all
  const canSave = stored.status === 'ready' && saved !== null && !loading;
  const save = async () => {
    if (!canSave || pending) return;
    if (Object.keys(parsed.errors).length > 0) return setResult({ ok: false, message: 'Please fix the highlighted fields.' });
    setPending(true);
    setResult(null);
    const r = await stored.save(parsed.plan);
    setPending(false);
    if (!r.ok) return setResult({ ok: false, message: r.message });
    setEdits(form.mode === 'income' ? { currency, patch: { mode: 'income', income: form.income } } : null);
    dropHandoff();
    setResult({ ok: true, message: 'Plan saved.' });
  };

  return {
    status: stored.status,
    loading,
    currency,
    money: format,
    form,
    set,
    errors: parsed.errors,
    note: parsed.note,
    values: parsed.plan,
    input,
    directive: plan,
    text: directiveText(plan, input, format),
    unconverted: saved === null, // the saved amounts are in a currency that has no rate right now
    handoff,
    lumpUsed,
    discard: () => {
      dropHandoff();
      setEdits(null);
      setResult(null);
    },
    save,
    canSave,
    pending,
    result,
    // for the chart: what is planned from today, or null when nothing is saved monthly
    overlay: !loading && input.monthly > 0 ? { monthly: input.monthly, gap: gapOf(bufferOf(input)) } : null,
  };
};

export type PlanModel = ReturnType<typeof usePlanModel>;
