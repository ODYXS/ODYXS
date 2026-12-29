// Add / edit position form and the delete confirmation, both on <Dialog>. Field errors come from validatePosition and sit under each field
// with aria-invalid and aria-describedby; a failed save shows the hook's plain message.
// Saving also checks the market (see marketCheck.ts): the ticker must exist (hard block), and a buy price far from that day's close gets a
// soft warning step with Edit / Save anyway. A convenience for the user, not a security control.
// What was bought is entered as shares or as the amount invested (entryMath.ts); "Fill market price" takes the live price or that day's close.
// Fees exist only once migration 0007 has run (`extras`); without it the field says so and nothing new is sent.
// The market and the currency follow the ticker (addPositionMath.ts); the US / EU switch is only an override. The note ("Why I bought this") exists
// once migration 0008 has run. When adding, one live line above Save says what the purchase would change (WhatIfLine.tsx).
// Adding also offers "Import CSV or paste" (portfolio-io/ImportDialog.tsx) and a screenshot read by an AI (ScreenshotPanel.tsx): one position found
// fills this form, uncertain fields marked "Check"; several open a checklist (ScreenshotRows.tsx). Nothing is saved without the button.
// Phones: the import link is under the sheet's header and the price action under the price field ("Use market price").
// The ticker field suggests matches while typing (TickerCombobox); a picked suggestion leads the preview line with the company name.
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
import { MASKED } from '../../lib/currency';
import { NOTE_MAX, regionOfTicker, validatePosition, validateWatchlistTicker } from '../../lib/portfolio';
import type { ScreenshotPosition, SearchResult } from '../../lib/apiTypes';
import type { Position, PositionInput, Region } from '../../lib/portfolio';
import '../../theme/io.css';
import '../../theme/screenshot.css';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { ImportDialog } from '../portfolio-io/ImportDialog';
import { marketOf } from './addPositionMath';
import { localToday } from './dashboardMath';
import { Dialog } from './Dialog';
import { amountFromShares, currencyLabel, entryInput, sharesFromAmount } from './entryMath';
import type { EntryMode } from './entryMath';
import { fullDate } from './evolutionMath';
import { aria, Field, useMask } from './Field';
import { useCurrency } from './data/CurrencyContext';
import { useMarketCheck } from './data/useMarketCheck';
import { seedName, useNames } from './data/useNames';
import { SEARCH_MAX } from './data/useSymbolSearch';
import type { MutationResult } from './data/useOwnedRows';
import { NOT_FOUND_MESSAGE, OFFLINE_MESSAGE, PRICE_NOTE } from './marketCheck';
import { previewHint, Spin } from './MarketHint';
import { RadioGroup } from './RadioGroup';
import type { Kind } from './riskMath';
import { currencyClash, dateNote, estimateNote, formOf, otherTicker, toCheck } from './screenshotMath';
import { ScreenshotPanel } from './ScreenshotPanel';
import { ScreenshotRows } from './ScreenshotRows';
import { TickerCombobox } from './TickerCombobox';
import { WhatIfLine } from './WhatIfLine';

const MARKETS = [
  { value: 'US', label: 'US' },
  { value: 'EU', label: 'EU' },
] as const;

const MODES = [
  { value: 'shares', label: 'Shares' },
  { value: 'amount', label: 'Amount invested' },
] as const;

const SOURCES = [
  { value: 'manual', label: 'Manual' },
  { value: 'screenshot', label: 'Screenshot' },
] as const;

const NO_PRICE = 'No price found for that ticker and date. Type the price.';

const FIX = 'Please fix the highlighted fields.';

type PositionDialogProps = {
  position?: Position; // set = edit
  // an add that starts on a ticker; the keyboard goes to the quantity (or, with an amount in the ticker's currency, to the price)
  prefill?: { ticker: string; region: Region; kind?: Kind | null; amount?: number };
  opener: HTMLElement | null;
  extras: boolean | null; // migration 0007 is there; null = still asking
  onSubmit: (input: PositionInput) => Promise<MutationResult>;
  onClose: () => void;
};

export const PositionDialog = ({ position, prefill, opener, extras, onSubmit, onClose }: PositionDialogProps) => {
  const { hidden } = useCurrency();
  const { extras8 } = usePortfolio();
  const phone = usePhone();
  const [importing, setImporting] = useState(false); // the import dialog takes this one's place
  const [source, setSource] = useState<'manual' | 'screenshot'>('manual');
  const [shot, setShot] = useState<ScreenshotPosition | null>(null); // the one position read from a screenshot, which filled the form
  const [several, setSeveral] = useState<ScreenshotPosition[] | null>(null); // more than one: the checklist replaces the form
  const badge = useRef<HTMLParagraphElement>(null);
  const mask = useMask(hidden && shot !== null);
  const [ticker, setTicker] = useState(position?.ticker ?? prefill?.ticker ?? '');
  const [override, setOverride] = useState<Region | null>(null); // the market chosen by hand; null = it follows the ticker
  const region = marketOf(ticker, override, position?.region ?? prefill?.region);
  const [kind, setKind] = useState<{ ticker: string; type: Kind } | null>(prefill?.kind ? { ticker: prefill.ticker, type: prefill.kind } : null); // of the ticker last picked
  const [note, setNote] = useState(position?.note ?? '');
  const [quantity, setQuantity] = useState(position ? String(position.quantity) : '');
  const [price, setPrice] = useState(position ? String(position.buy_price) : '');
  const [date, setDate] = useState(position?.buy_date ?? localToday());
  const [dateBy, setDateBy] = useState<'typed' | 'estimate' | null>(null); // who set the date in the form; null = the default or as printed
  const [mode, setMode] = useState<EntryMode>(prefill?.amount ? 'amount' : 'shares');
  const [amount, setAmount] = useState(prefill?.amount ? String(prefill.amount) : '');
  const [fees, setFees] = useState(position?.fees ? String(position.fees) : '');
  const [filling, setFilling] = useState(false);
  const [filled, setFilled] = useState<string | null>(null); // where the filled price came from
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false); // asking the market, before anything is saved
  const [missing, setMissing] = useState<string | null>(null); // the ticker the market does not know; its error follows the field
  const [warning, setWarning] = useState<string | null>(null); // set = the soft price warning step replaces the form
  const [listOpen, setListOpen] = useState(false); // the suggestion panel is on screen: the preview line waits
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef(false);
  const alive = useRef(true);
  const { lookup, checkPrice, priceOn, preview, onBlur } = useMarketCheck(ticker);
  const typed = useRef({ ticker, date }); // what is in the form now, for an answer that arrives late
  typed.current = { ticker, date };
  const checked = useRef<{ ticker: string; currency: string } | null>(null); // from the lookup made on save
  const names = useNames(preview !== null && preview !== 'checking' && preview.kind === 'found' ? [ticker] : []); // only a ticker the market found is worth a name lookup

  // a check still in flight when the dialog closes must not save or show anything
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // after a failed save, put the keyboard on the first field that needs fixing
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  // the warning step takes the keyboard to its heading; Edit puts it back on the price
  useEffect(() => {
    if (warning !== null) heading.current?.focus();
    else if (returning.current) {
      returning.current = false;
      document.getElementById('pos-price')?.focus();
    }
  }, [warning]);

  useEffect(() => badge.current?.focus(), [shot]);

  // everything the form held is replaced; what the screenshot did not show is left empty. Only a date typed here for this ticker, or before any
  // ticker, is kept: it wins over an estimate, and gives way to a printed date alone
  const fromScreenshot = (read: ScreenshotPosition[]) => {
    if (read.length > 1) return setSeveral(read);
    const f = formOf(read[0]);
    setTicker(f.ticker);
    setOverride(read[0].market !== regionOfTicker(f.ticker) ? read[0].market : null); // another market than the ticker's: saving will ask
    setMode(f.mode);
    setQuantity(f.quantity);
    setAmount(f.amount);
    setPrice(f.price);
    setFees(extras === true ? f.fees : '');
    const printed = read[0].buyDate !== null && !read[0].inferred;
    if (printed || dateBy !== 'typed' || (symbol !== '' && otherTicker(read[0], symbol))) {
      setDate(f.date);
      setDateBy(read[0].inferred ? 'estimate' : null);
    }
    setFilled(null);
    setErrors({});
    setMessage(null);
    setShot(read[0]);
    setSource('manual');
  };

  const changeTicker = (next: string) => {
    setTicker(next);
    if (dateBy !== 'estimate' || !otherTicker(shot, next)) return;
    setDate('');
    setDateBy(null);
  };

  const pickSuggestion = (r: SearchResult) => {
    seedName(r.symbol, r.name);
    changeTicker(r.symbol);
    setOverride(null); // a real listing says which market it is on
    setKind({ ticker: r.symbol, type: r.type === 'ETF' ? 'ETF' : 'Stock' });
  };

  const symbol = ticker.trim().toUpperCase();
  const sameTicker = position !== undefined && symbol === position.ticker;
  // the currency the ticker really trades in, once the market has said; an edit keeps the stored one until then
  const live = preview !== null && preview !== 'checking' && preview.kind === 'found' ? preview : null;
  const traded =
    (checked.current?.ticker === symbol ? checked.current.currency : undefined) ??
    live?.currency ??
    (sameTicker ? position.currency : undefined);
  const shownCurrency = currencyLabel(traded ?? (region === 'EU' ? 'EUR' : 'USD'));
  const shares = mode === 'amount' ? sharesFromAmount(amount, price) : '';
  const buying = position ? 0 : Number(mode === 'amount' ? shares : quantity.trim()); // 0 or NaN: not filled in yet

  const clash = (currency?: string) => currencyClash(shot, { price, fees, ...(mode === 'amount' && { amount }) }, currency);
  const clashing = clash(traded);
  const unread = shot && [!shot.ticker && 'ticker', shot.quantity === null && shot.amount === null && 'quantity', shot.buyPrice === null && 'buy price', shot.buyDate === null && dateBy !== 'typed' && 'buy date'].filter(Boolean).join(', ');

  // read at save time, so the currency found by the last lookup is used
  const input = (): PositionInput => {
    const found = checked.current?.ticker === symbol ? checked.current.currency : traded;
    return {
      ...entryInput({ ticker, region, mode, quantity, amount, price, fees, date }, { currency: found, extras: extras === true, clearType: position !== undefined && !sameTicker }),
      ...(extras8 === true && { note }),
    };
  };

  // switching keeps what was typed: quantity is only rewritten when the amount was changed by hand
  const changeMode = (next: EntryMode) => {
    if (next === mode) return;
    if (next === 'amount') setAmount(amountFromShares(quantity, price));
    else if (amount !== amountFromShares(quantity, price)) setQuantity(sharesFromAmount(amount, price));
    setMode(next);
  };

  const fillPrice = async () => {
    if (filling) return;
    setFilled(null);
    const asked = { ticker, date };
    setFilling(true);
    const hit = validateWatchlistTicker(ticker).ok && date ? await priceOn(ticker, date) : null;
    if (!alive.current) return;
    setFilling(false);
    if (typed.current.ticker !== asked.ticker || typed.current.date !== asked.date) return; // the form moved on
    if (!hit) return setFilled(NO_PRICE);
    checked.current = { ticker: symbol, currency: hit.currency };
    setPrice(String(hit.price));
    setFilled(hit.close === null ? 'Filled with the live price.' : `Filled with the ${hit.weekly ? 'weekly close' : 'close'} of ${fullDate(hit.close)}.`);
  };

  const save = async () => {
    setPending(true);
    const result = await onSubmit(input());
    if (result.ok) return onClose();
    setPending(false);
    setWarning(null); // a failed save is shown on the form
    setErrors(result.fieldErrors ?? {});
    setMessage(result.message);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending || checking) return;
    setMessage(null);
    setErrors({});
    const v = validatePosition(input());
    if (!v.ok) {
      setErrors(v.errors);
      setMessage(FIX);
      return;
    }
    const { ticker: t, buy_price, buy_date } = v.value;
    // an edit that changes none of these keeps what was already accepted
    if (!position || t !== position.ticker || buy_price !== position.buy_price || buy_date !== position.buy_date) {
      setChecking(true);
      const found = await lookup(t);
      if (!alive.current) return;
      if (found.kind !== 'found') {
        setChecking(false);
        if (found.kind === 'failed') setMessage(OFFLINE_MESSAGE);
        else {
          setMissing(t);
          document.getElementById('pos-ticker')?.focus();
        }
        return;
      }
      checked.current = { ticker: t, currency: found.currency };
      const usable = validatePosition(input());
      if (!usable.ok) {
        setChecking(false);
        setErrors(usable.errors);
        setMessage(FIX);
        return;
      }
      const text = clash(found.currency) ?? (await checkPrice(t, buy_date, buy_price));
      if (!alive.current) return;
      setChecking(false);
      if (text) return setWarning(text);
    }
    await save();
  };

  const edit = () => {
    returning.current = true;
    setWarning(null);
  };

  const tickerError = errors.ticker ?? (missing !== null && missing === ticker.trim().toUpperCase() ? NOT_FOUND_MESSAGE : undefined);
  const { node: hint, bad } = tickerError || listOpen ? { node: null, bad: false } : previewHint(preview, names[ticker.trim().toUpperCase()]);

  const importLink = !position && <button type="button" className="io-link" disabled={pending || checking} onClick={() => setImporting(true)}>Import CSV or paste</button>;
  const fillButton = <Pill size="compact" className="dash-fill" onClick={() => void fillPrice()} disabled={filling || pending || checking}>{filling ? <><Spin />Looking up</> : phone ? 'Use market price' : 'Fill market price'}</Pill>;

  if (importing) return <ImportDialog opener={opener} onClose={onClose} />;

  if (several) {
    return (
      <Dialog titleId="pos-title" title="Add positions" opener={opener} busy={pending} onClose={onClose}>
        <ScreenshotRows read={several} extras={extras} onAdd={onSubmit} onBusy={setPending} onClose={onClose} />
      </Dialog>
    );
  }

  return (
    <Dialog titleId="pos-title" title={position ? `Edit ${position.ticker}` : 'Add position'} opener={opener} busy={pending} onClose={onClose} onEscape={warning !== null ? edit : undefined}>
      {phone && warning === null && importLink}
      {!position && warning === null && <RadioGroup label="How to add it" value={source} options={SOURCES} onChange={(next) => !pending && !checking && setSource(next)} />}
      {warning !== null ? (
        <div className="dash-warn">
          <div className="dash-warn-box">
            <h3 id="pos-warn-title" className="dash-warn-h" ref={heading} tabIndex={-1} aria-describedby="pos-warn-text">Check this price</h3>
            <p id="pos-warn-text">{warning}</p>
            {warning !== clashing && <p className="dash-hint">{PRICE_NOTE}</p>}
          </div>
          <div className="dash-actions">
            <Pill onClick={edit} disabled={pending}>Edit</Pill>
            <Pill variant="primary" onClick={() => void save()} disabled={pending}>{pending ? 'Saving...' : 'Save anyway'}</Pill>
          </div>
        </div>
      ) : source === 'screenshot' ? <ScreenshotPanel onRead={fromScreenshot} /> : (
        <form className="dash-form pos-form" ref={form} noValidate onSubmit={(e) => void submit(e)}>
          {shot && (
            <p ref={badge} tabIndex={-1} className="shot-badge">
              <b>Auto-filled from screenshot, review before saving.</b>
              {unread && ` Not read: ${unread}.`}
              {!shot.ticker && ' Edit the name in Ticker to get suggestions, and pick the right one.'}
            </p>
          )}
          <div className="pos-block">
            <Field id="pos-ticker" label="Ticker" error={tickerError} check={toCheck(shot, 'ticker', ticker)} hint={hint} hintBad={bad}>
              <TickerCombobox {...aria('pos-ticker', tickerError, true)} data-autofocus={prefill ? undefined : true} value={ticker} readOnly={pending || checking} maxLength={SEARCH_MAX} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="AAPL, MC.PA or a company name" onChange={changeTicker} onPick={pickSuggestion} onOpenChange={setListOpen} onBlur={onBlur} />
            </Field>
            <div className="dash-field">
              <span className="dash-lab">Market{live && override === null && <span className="dash-whatif-auto"> · {region}, {live.currency}, set from the ticker</span>}</span>
              <RadioGroup label="Market" value={region} options={MARKETS} describedBy={errors.region ? 'pos-region-err' : undefined} onChange={setOverride} />
              {errors.region && <p id="pos-region-err" className="dash-err">{errors.region}</p>}
            </div>
          </div>
          <div className="pos-block">
            <div className="dash-field">
              {phone && <span className="dash-lab" aria-hidden="true">Enter as</span>}
              <RadioGroup label="Enter as shares or as an amount" value={mode} options={MODES} onChange={changeMode} />
            </div>
            <div className={`dash-form-row${shot?.derived ? ' shot-wide' : ''}${shot?.inferred ? ' shot-dated' : ''}`}>
              {mode === 'shares' ? (
                <Field id="pos-qty" label="Quantity" error={errors.quantity} check={toCheck(shot, 'quantity', quantity)}>
                  <input {...aria('pos-qty', errors.quantity)} data-autofocus={prefill ? true : undefined} type="text" inputMode="decimal" {...mask('pos-qty', quantity)} readOnly={pending || checking} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} />
                </Field>
              ) : (
                <Field id="pos-amount" label={`Amount, ${shownCurrency}`} error={errors.quantity && 'Enter an amount and a buy price above 0.'} check={toCheck(shot, 'amount', amount)}
                  hint={shares ? `= ${hidden ? MASKED : shares} shares, before fees` : amount && !price ? 'Add the buy price to get the shares.' : null}>
                  <input {...aria('pos-amount', errors.quantity, true)} type="text" inputMode="decimal" {...mask('pos-amount', amount)} readOnly={pending || checking} autoComplete="off" onChange={(e) => setAmount(e.target.value)} />
                </Field>
              )}
              <Field id="pos-price" label={`Buy price, ${shownCurrency}`} error={errors.buy_price ?? errors.currency} check={toCheck(shot, 'price', price)} hint={clashing ?? filled ?? estimateNote(shot, price, hidden)} hintBad={clashing !== null || filled === NO_PRICE}>
                <input {...aria('pos-price', errors.buy_price ?? errors.currency, true)} data-autofocus={prefill?.amount ? true : undefined} type="text" inputMode="decimal" {...mask('pos-price', price)} readOnly={pending || checking} autoComplete="off" onChange={(e) => { setFilled(null); setPrice(e.target.value); }} />
                {phone && fillButton}
              </Field>
              <Field id="pos-date" label="Buy date" error={errors.buy_date} check={toCheck(shot, 'date', date)} hint={shot && dateBy === 'estimate' ? dateNote(shot, hidden) : null}>
                <input {...aria('pos-date', errors.buy_date, true)} type="date" value={date} max={localToday()} readOnly={pending || checking} onChange={(e) => { setFilled(null); setDate(e.target.value); setDateBy('typed'); }} />
              </Field>
              <Field id="pos-fees" label={`Fees (optional), ${shownCurrency}`} error={errors.fees} check={toCheck(shot, 'fees', fees)} hint={extras === false ? 'Fees are not available yet.' : null}>
                <input {...aria('pos-fees', errors.fees, true)} type="text" inputMode="decimal" {...mask('pos-fees', fees)} disabled={extras !== true} readOnly={pending || checking} autoComplete="off" onChange={(e) => setFees(e.target.value)} />
              </Field>
            </div>
            {!phone && fillButton}
          </div>
          {extras8 === true && (
            <Field id="pos-note" label="Why I bought this (optional)" error={errors.note}>
              <input {...aria('pos-note', errors.note)} type="text" value={note} maxLength={NOTE_MAX} readOnly={pending || checking} autoComplete="off" placeholder="One line to read again later" onChange={(e) => setNote(e.target.value)} />
            </Field>
          )}
          {message && <p className="dash-err" role="alert">{message}</p>}
          {!phone && importLink}
          <p className="dash-hint" role="status">{checking && <><Spin />Checking the market</>}</p>
          <div className="dash-actions">
            {live && buying > 0 && Number.isFinite(buying) && <WhatIfLine ticker={symbol} region={region} kind={kind?.ticker === symbol ? kind.type : null} shares={buying} price={live.price} currency={live.currency} />}
            <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
            <Pill variant="primary" type="submit" disabled={pending || checking}>{pending ? 'Saving...' : checking ? 'Checking...' : 'Save'}</Pill>
          </div>
        </form>
      )}
    </Dialog>
  );
};

type DeleteDialogProps = { position: Position; opener: HTMLElement | null; onConfirm: () => Promise<MutationResult>; onClose: () => void };

export const DeleteDialog = ({ position, opener, onConfirm, onClose }: DeleteDialogProps) => {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await onConfirm();
    if (result.ok) return onClose();
    setPending(false);
    setMessage(result.message);
  };

  return (
    <Dialog titleId="del-title" title={`Delete ${position.ticker}?`} opener={opener} busy={pending} onClose={onClose}>
      <p>This cannot be undone.</p>
      {message && <p className="dash-err" role="alert">{message}</p>}
      <div className="dash-actions">
        <Pill data-autofocus onClick={onClose} disabled={pending}>Cancel</Pill>
        <Pill variant="primary" onClick={() => void confirm()} disabled={pending}>{pending ? 'Deleting...' : 'Delete'}</Pill>
      </div>
    </Dialog>
  );
};
