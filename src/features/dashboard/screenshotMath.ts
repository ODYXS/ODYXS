// Add position from a screenshot, the part without React: the request to /api/positions/parse-screenshot, the form values made from an answer,
// and the checks before a row is added. A value that was not read stays an empty string. Fixed texts for every failure.
import type { ScreenshotField, ScreenshotPosition, ScreenshotResponse } from '../../lib/apiTypes';
import { formatMoney, formatPct } from '../../lib/currency';
import { regionOfTicker, validatePosition } from '../../lib/portfolio';
import type { NewPosition, Validation } from '../../lib/portfolio';
import { entryInput, sharesFromAmount } from './entryMath';
import type { EntryForm } from './entryMath';
import { fullDate } from './evolutionMath';

export const SHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const SHOT_MAX_BYTES = 8 * 1024 * 1024;
export const SHOT_MAX_ROWS = 25; // the server's cap
const TIMEOUT_MS = 60_000; // the upload, then the server's 47 s at worst

export const NOTHING_READ = 'No stock or fund position could be read in this image. Try a sharper screenshot, or use Manual.';
export const fileProblem = (file: Pick<File, 'type' | 'size'>): string | null =>
  !SHOT_TYPES.includes(file.type) ? 'Choose a PNG, JPEG or WebP image.' : file.size > SHOT_MAX_BYTES ? 'This image is larger than 8 MB.' : null;

export type ShotResult = { ok: true; positions: ScreenshotPosition[] } | { ok: false; message: string };
const fail = (message: string): ShotResult => ({ ok: false, message });
const FAILED = fail('The screenshot could not be read. Try again in a minute, or use Manual.');
const FAILURES: Record<number, ShotResult> = {
  401: fail('Sign in again to read a screenshot.'),
  413: fail('This image is larger than 8 MB.'),
  415: fail('Choose a PNG, JPEG or WebP image.'),
  429: fail('You have read several screenshots already. Try again later, or use Manual.'),
  503: fail('Reading screenshots is not set up yet. Use Manual.'),
};

export const readScreenshot = async (image: Blob, token: () => Promise<string | null>, signal: AbortSignal, send: typeof fetch = fetch): Promise<ShotResult> => {
  try {
    const jwt = await token();
    if (!jwt) return FAILURES[401];
    const res = await send('/api/positions/parse-screenshot', {
      method: 'POST',
      headers: { 'Content-Type': image.type, Accept: 'application/json', Authorization: `Bearer ${jwt}` },
      body: image,
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!res.ok) return FAILURES[res.status] ?? FAILED;
    const { positions } = (await res.json()) as ScreenshotResponse;
    if (!Array.isArray(positions)) return FAILED;
    return positions.length ? { ok: true, positions } : fail(NOTHING_READ);
  } catch (err) {
    return err instanceof Error && err.name === 'TimeoutError' ? FAILED : fail('Could not reach the server. Check your connection.');
  }
};

const text = (n: number | null) => (n === null ? '' : String(n));

// The form as the screenshot fills it. Without a ticker the name goes in the ticker field, where it can be searched; a date that is neither printed nor estimated stays empty.
export const formOf = (p: ScreenshotPosition): Omit<EntryForm, 'region'> => ({
  ticker: p.ticker ?? p.name ?? '',
  mode: p.quantity === null && p.amount !== null ? 'amount' : 'shares',
  quantity: text(p.quantity),
  amount: text(p.amount),
  price: text(p.buyPrice),
  fees: text(p.fees),
  date: p.buyDate ?? '',
});

const KEYS = { ticker: 'ticker', quantity: 'quantity', amount: 'amount', price: 'buyPrice', fees: 'fees', date: 'buyDate' } as const satisfies Record<string, ScreenshotField>;

// true while the field still holds an uncertain reading; editing it clears the mark
export const toCheck = (p: ScreenshotPosition | null, key: keyof typeof KEYS, value: string): boolean =>
  p !== null && value !== '' && value === formOf(p)[key] && (p.check.includes(KEYS[key]) || (key === 'price' && p.check.includes('currency')));

// Brokers often show a US stock in euros. A price read in one currency must not be saved as another, so this speaks up while a figure is still as read.
export const currencyClash = (p: ScreenshotPosition | null, form: Partial<Pick<EntryForm, 'price' | 'amount' | 'fees'>>, currency: string | undefined): string | null => {
  if (!p || !currency) return null;
  const read = formOf(p);
  const kept = (k: 'price' | 'amount' | 'fees', readIn: string | null) => readIn !== null && readIn !== currency && Number(form[k]) > 0 && form[k] === read[k];
  if (p.derived && kept('price', p.derived.currency)) return `The buy price was estimated in ${p.derived.currency}, but this ticker trades in ${currency}. Enter it in ${currency}.`;
  return kept('amount', p.currency) || kept('fees', p.currency) || (!p.derived && kept('price', p.currency))
    ? `The screenshot shows amounts in ${p.currency}, but this ticker trades in ${currency}. Enter them in ${currency}.`
    : null;
};
export const priceCurrency = (p: ScreenshotPosition): string | null => p.derived?.currency ?? p.currency;

// The line under an estimated buy price: what it was worked out from. null once the price is edited. With amounts hidden it names no figure,
// since a current price and a percent together give the buy price away.
export const estimateNote = (p: ScreenshotPosition | null, price: string, hidden: boolean): string | null => {
  if (!p?.derived || price === '' || price !== formOf(p).price) return null;
  const { source, currency, currentPrice, currentValue, pnlAmount, pnlPercent, accountCurrency } = p.derived;
  const money = (n: number) => (hidden ? '' : `${formatMoney(n, currency, 'en-US')} `);
  const now = currentPrice !== undefined ? `${money(currentPrice)}${source === 'derived_from_live_quote' ? `live ${p.ticker} price` : 'current price'}` : `${money(currentValue ?? 0)}current value`;
  const pnl = pnlPercent !== undefined ? (hidden ? 'percent ' : `${formatPct(pnlPercent, 'en-US')} `) : money(pnlAmount ?? 0);
  return `Estimated from ${now} and ${pnl}P&L${accountCurrency ? `, which includes ${accountCurrency} exchange moves` : ''}. Edit if needed.`;
};

// The line under an estimated buy date: how the day was found. The caller drops it once the date is edited. The price is masked with the amounts.
export const dateNote = (p: ScreenshotPosition, hidden: boolean): string | null => {
  if (!p.inferred || !p.buyDate) return null;
  const { match, price, currency, convertedFrom } = p.inferred;
  const at = `${hidden ? 'the buy price' : formatMoney(price, currency, 'en-US')}${convertedFrom ? ` (converted from ${convertedFrom} at the latest rate)` : ''}`;
  const why = {
    traded: `last time ${p.ticker} traded near ${at}`,
    crossed: `last time ${p.ticker} jumped past ${at} overnight`,
    closest: `${p.ticker} did not trade at ${at} in the last 5 years, this is the closest day`,
  }[match];
  return `Estimated date: ${fullDate(p.buyDate, 'en-GB')}, ${why}. Edit if needed.`;
};
// An estimated date belongs to the ticker it was looked up for.
export const otherTicker = (p: ScreenshotPosition | null, ticker: string): boolean => ticker.trim().toUpperCase() !== p?.ticker;

// One line of the checklist: the same rules as the form, plus a ticker the screenshot shows on another market ("MC" on Euronext is not the US stock MC).
// The currency is checked once the market has said which one the ticker trades in (ScreenshotRows).
export type RowForm = Pick<EntryForm, 'ticker' | 'quantity' | 'price' | 'date' | 'fees'>;
export const rowOf = (p: ScreenshotPosition): RowForm => {
  const { ticker, quantity, amount, price, date, fees } = formOf(p);
  return { ticker: p.ticker ? ticker : '', quantity: quantity || sharesFromAmount(amount, price), price, date, fees };
};
export const checkRow = (p: ScreenshotPosition, form: RowForm, extras: boolean, now: Date = new Date()): Validation<NewPosition> => {
  const region = regionOfTicker(form.ticker.trim()) ?? 'US';
  const v = validatePosition(entryInput({ ...form, region, mode: 'shares', amount: '' }, { extras }), now);
  if (!v.ok) return v;
  if (p.market && p.market !== v.value.region && v.value.ticker === p.ticker)
    return { ok: false, errors: { ticker: `The screenshot shows a ${p.market === 'EU' ? 'European' : 'US'} listing. Pick it from the suggestions.` } };
  return v;
};
