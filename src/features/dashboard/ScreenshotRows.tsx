// Several positions read from one screenshot: a checklist where every field can be corrected. The ticked rows are added one by one through the same
// path as the form. A row that cannot be added stays, with its reason; the others go in and leave the list.
// The date typed for several rows at once fills the empty ones and replaces estimates, never a printed date or one typed in a row.
import { useEffect, useRef, useState } from 'react';
import { Pill } from '../../components/Pill';
import type { ScreenshotPosition } from '../../lib/apiTypes';
import { maskMoney } from '../../lib/currency';
import { validateWatchlistTicker } from '../../lib/portfolio';
import type { PositionInput } from '../../lib/portfolio';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { addAll, toInput } from '../portfolio-io/ioMath';
import type { Entry } from '../portfolio-io/ioMath';
import { localToday } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { useMarketCheck } from './data/useMarketCheck';
import type { MutationResult } from './data/useOwnedRows';
import { SEARCH_MAX } from './data/useSymbolSearch';
import { aria, Field, useMask } from './Field';
import { amountText, NOT_FOUND_MESSAGE, OFFLINE_MESSAGE } from './marketCheck';
import { checkRow, currencyClash, dateNote, estimateNote, otherTicker, priceCurrency, rowOf, SHOT_MAX_ROWS, toCheck } from './screenshotMath';
import type { RowForm } from './screenshotMath';
import { TickerCombobox } from './TickerCombobox';

type Row = { id: number; read: ScreenshotPosition; form: RowForm; on: boolean; guessed: boolean; errors: Record<string, string>; currency?: string }; // guessed: the date is still the estimate; currency: from the market, once looked up
type ScreenshotRowsProps = { read: ScreenshotPosition[]; extras: boolean | null; onAdd: (input: PositionInput) => Promise<MutationResult>; onBusy: (busy: boolean) => void; onClose: () => void };

// what the price and the fees are entered in: never the screenshot's own currency, which is not always the ticker's
const currencyOf = ({ form, currency }: Row): string | undefined => {
  const t = validateWatchlistTicker(form.ticker);
  return currency ?? (t.ok ? { US: 'USD', EU: 'EUR' }[t.value.region] : undefined);
};
const plural = (n: number) => `${n} position${n === 1 ? '' : 's'}`;

export const ScreenshotRows = ({ read, extras, onAdd, onBusy, onClose }: ScreenshotRowsProps) => {
  const { positions } = usePortfolio();
  const { hidden } = useCurrency();
  const mask = useMask(hidden);
  const { lookup } = useMarketCheck('');
  // buys without a date cannot be told apart, so the same ticker and quantity is enough to warn
  const isHeld = (f: RowForm) => positions.items.some((p) => p.ticker === f.ticker.trim().toUpperCase() && Math.abs(p.quantity - Number(f.quantity)) < 1e-9);
  const [rows, setRows] = useState<Row[]>(() => read.map((p, id) => ({ id, read: p, form: rowOf(p), on: !isHeld(rowOf(p)), guessed: p.inferred !== null, errors: {} })));
  const [everyDate, setEveryDate] = useState('');
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [said, setSaid] = useState(`${plural(read.length)} found. Check each one before you add it.`);
  const summary = useRef<HTMLParagraphElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => summary.current?.focus(), [said, running]);

  const edit = (id: number, change: Partial<RowForm>) => setRows((cur) => cur.map((r) => {
    if (r.id !== id) return r;
    const lost = r.guessed && change.ticker !== undefined && otherTicker(r.read, change.ticker);
    return { ...r, form: { ...r.form, ...(lost && { date: '' }), ...change }, guessed: r.guessed && !lost && !('date' in change), errors: {}, currency: 'ticker' in change ? undefined : r.currency };
  }));
  const ticked = rows.filter((r) => r.on);

  const save = async ({ line, draft }: Entry): Promise<MutationResult> => {
    if (!alive.current) return { ok: false, message: 'Stopped.' };
    const found = await lookup(draft.ticker);
    if (found.kind !== 'found') return { ok: false, message: found.kind === 'failed' ? OFFLINE_MESSAGE : NOT_FOUND_MESSAGE };
    const row = rows.find((r) => r.id === line)!;
    const clash = currencyClash(row.read, row.form, found.currency);
    const unexpected = found.currency !== currencyOf(row) && !(found.currency === priceCurrency(row.read) && row.form.price === rowOf(row.read).price);
    if (clash || unexpected) {
      setRows((cur) => cur.map((r) => (r.id === line ? { ...r, currency: found.currency } : r)));
      return { ok: false, message: clash ?? `This ticker trades in ${found.currency}. Check that the price is in ${found.currency}, then add it again.` };
    }
    return onAdd({ ...toInput(draft, extras), currency: found.currency });
  };

  const add = async () => {
    const errors = new Map<number, Record<string, string>>();
    const entries: Entry[] = [];
    for (const r of ticked) {
      const v = checkRow(r.read, r.form, extras === true);
      if (v.ok) entries.push({ line: r.id, draft: v.value });
      else errors.set(r.id, v.errors);
    }
    onBusy(true);
    setRunning({ done: 0, total: entries.length });
    const out = await addAll(entries, save, (done) => setRunning({ done, total: entries.length }));
    if (!alive.current) return;
    onBusy(false);
    setRunning(null);
    for (const f of out.failed) errors.set(f.line, { row: f.message });
    setRows((cur) => cur.filter((r) => !out.added.includes(r.id)).map((r) => ({ ...r, errors: errors.get(r.id) ?? {} })));
    setSaid(`Added ${plural(out.added.length)}.${errors.size ? ` ${plural(errors.size)} not added: see the reason on each.` : ''}`);
  };

  if (running) {
    return (
      <div className="io">
        <p ref={summary} tabIndex={-1} role="status">Adding {Math.min(running.done + 1, running.total)} of {running.total}</p>
        <progress className="io-bar" value={running.done} max={Math.max(1, running.total)} aria-label="Progress" />
      </div>
    );
  }
  return (
    <div className="io">
      <p ref={summary} tabIndex={-1} className="io-counts" role="status">{said}</p>
      {read.length === SHOT_MAX_ROWS && rows.length > 0 && <p className="dash-hint">At most {SHOT_MAX_ROWS} positions are read from one screenshot. Send the rest in another one.</p>}
      {rows.some((r) => r.form.date === '' || r.guessed) && (
        <div className="shot-dates">
          <Field id="shot-every-date" label={rows.some((r) => r.guessed) ? 'Buy date for empty or estimated rows' : 'Buy date for rows without one'}>
            <input id="shot-every-date" type="date" value={everyDate} max={localToday()} onChange={(e) => setEveryDate(e.target.value)} />
          </Field>
          <Pill size="compact" disabled={everyDate === ''} onClick={() => setRows((cur) => cur.map((r) => (r.form.date === '' || r.guessed ? { ...r, form: { ...r.form, date: everyDate }, guessed: false, errors: {} } : r)))}>Fill in</Pill>
        </div>
      )}
      <ul className="io-rows shot-rows">
        {rows.map((row, i) => {
          const { id, read: p, form, on, guessed, errors } = row;
          const name = p.name ?? p.ticker ?? `Row ${i + 1}`;
          const key = (k: string) => `shot-${id}-${k}`;
          const currency = currencyOf(row);
          const unit = currency ? `, ${currency}` : '';
          const clash = p.derived && currencyClash(p, { price: form.price }, currency);
          return (
            <li key={id}>
              <label className="io-pick">
                <input type="checkbox" checked={on} onChange={() => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, on: !on } : r)))} />
                <span>
                  <b>{name}</b>
                  {p.quantity === null && p.amount !== null && <span className="io-why">Invested on the screenshot: {p.currency ? (hidden ? maskMoney(p.amount, p.currency) : amountText(p.amount, p.currency)) : 'an amount in an unknown currency'}</span>}
                  {isHeld(form) && <span className="io-why">You already hold this quantity of this ticker. Tick only to add it again.</span>}
                  {errors.row && <span className="io-why bad">{errors.row}</span>}
                </span>
              </label>
              <fieldset className={`shot-fields${p.derived ? ' shot-wide' : ''}${p.inferred ? ' shot-dated' : ''}`} disabled={!on}>
                <legend className="sr">{name}</legend>
                <Field id={key('t')} label="Ticker" error={errors.ticker ?? errors.region} check={toCheck(p, 'ticker', form.ticker)}>
                  <TickerCombobox {...aria(key('t'), errors.ticker ?? errors.region)} value={form.ticker} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="Ticker or name"
                    onChange={(ticker) => edit(id, { ticker })} onPick={(r) => edit(id, { ticker: r.symbol })} />
                </Field>
                <Field id={key('q')} label="Quantity" error={errors.quantity} check={toCheck(p, 'quantity', form.quantity) || (p.quantity === null && form.quantity !== '' && form.quantity === rowOf(p).quantity)}>
                  <input {...aria(key('q'), errors.quantity)} {...mask(key('q'), form.quantity)} type="text" inputMode="decimal" autoComplete="off" onChange={(e) => edit(id, { quantity: e.target.value })} />
                </Field>
                <Field id={key('p')} label={`Buy price${unit}`} error={errors.buy_price} check={toCheck(p, 'price', form.price)} hint={p.derived ? clash ?? estimateNote(p, form.price, hidden) : undefined} hintBad={!!clash}>
                  <input {...aria(key('p'), errors.buy_price, p.derived !== null)} {...mask(key('p'), form.price)} type="text" inputMode="decimal" autoComplete="off" onChange={(e) => edit(id, { price: e.target.value })} />
                </Field>
                <Field id={key('d')} label="Buy date" error={errors.buy_date} check={toCheck(p, 'date', form.date)} hint={p.inferred ? (guessed ? dateNote(p, hidden) : null) : undefined}>
                  <input {...aria(key('d'), errors.buy_date, p.inferred !== null)} type="date" value={form.date} max={localToday()} onChange={(e) => edit(id, { date: e.target.value })} />
                </Field>
                {extras === true && (
                  <Field id={key('f')} label={`Fees (optional)${unit}`} error={errors.fees} check={toCheck(p, 'fees', form.fees)}>
                    <input {...aria(key('f'), errors.fees)} {...mask(key('f'), form.fees)} type="text" inputMode="decimal" autoComplete="off" onChange={(e) => edit(id, { fees: e.target.value })} />
                  </Field>
                )}
              </fieldset>
            </li>
          );
        })}
      </ul>
      <div className="dash-actions">
        <Pill variant={rows.length ? 'secondary' : 'primary'} onClick={onClose}>{rows.length === read.length ? 'Cancel' : 'Done'}</Pill>
        {rows.length > 0 && <Pill variant="primary" disabled={ticked.length === 0} onClick={() => void add()}>Add {plural(ticked.length)}</Pill>}
      </div>
    </div>
  );
};
