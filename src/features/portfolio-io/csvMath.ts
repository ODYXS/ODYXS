// Portfolio import and export. Pasted lines or a CSV become draft positions; positions become CSV or JSON. Pure.
// Broker files are matched on their column names (English, French, German) only: no claim of any broker's exact format, as no real sample
// files were available. Buys only. Nothing is guessed: an ambiguous date or number, or a missing ticker, comes back as a plain reason.
import { isCurrencyCode } from '../../lib/currency';
import { validatePosition } from '../../lib/portfolio';
import type { NewPosition, Position, PositionInput } from '../../lib/portfolio';

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 200 * 1024;

export type ImportRow =
  | { line: number; status: 'ok'; draft: NewPosition }
  | { line: number; status: 'needs-ticker'; reason: string; isin: string }
  | { line: number; status: 'skipped' | 'error'; reason: string };

export type ImportResult = { ok: true; rows: ImportRow[] } | { ok: false; reason: string };

// ---- columns ----

const EXPORT_COLUMNS = ['ticker', 'region', 'currency', 'quantity', 'buy_price', 'buy_date', 'fees', 'asset_type', 'note'] as const;

type Field = (typeof EXPORT_COLUMNS)[number] | 'isin' | 'type';

// normalised: lower case, no accents, no "(...)", punctuation as one space
const HEADERS: Record<Field, string[]> = {
  ticker: ['ticker', 'ticker symbol', 'symbol', 'symbole', 'kurzel', 'mnemo', 'mnemonique'],
  isin: ['isin', 'isin code', 'code isin'],
  quantity: ['quantity', 'qty', 'shares', 'number of shares', 'no of shares', 'units', 'quantite', 'qte', 'nombre', 'nombre de titres', 'anzahl', 'stuck', 'stuckzahl', 'menge'],
  buy_price: ['buy price', 'purchase price', 'price', 'price per share', 'price share', 'unit price', 'average price', 'avg price', 'prix', 'prix d achat', 'prix unitaire', 'cours', 'cours d achat', 'pru', 'kurs', 'kaufkurs', 'preis', 'preis je aktie', 'einstandskurs'],
  buy_date: ['buy date', 'date', 'trade date', 'transaction date', 'purchase date', 'time', 'date d achat', 'date operation', 'date de l operation', 'datum', 'kaufdatum', 'handelsdatum', 'buchungstag'],
  currency: ['currency', 'ccy', 'price currency', 'devise', 'wahrung'],
  fees: ['fees', 'fee', 'commission', 'transaction costs', 'frais', 'gebuhr', 'gebuhren'],
  type: ['type', 'action', 'side', 'transaction type', 'operation', 'sens', 'typ', 'art', 'transaktionstyp'],
  region: ['region'],
  asset_type: ['asset type'],
  note: ['note'],
};

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const fieldOf = (cell: string): Field | undefined => (Object.keys(HEADERS) as Field[]).find((f) => HEADERS[f].includes(plain(cell)));

// ---- reading delimited text ----

type Record_ = { line: number; cells: string[] };

// quoted fields may hold the delimiter, doubled quotes and line breaks; null = a quote is never closed
const records = (text: string, delimiter: string): Record_[] | null => {
  const out: Record_[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) out.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\n') line += 1;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (c === '\n' || (c === '\r' && text[i + 1] === '\n')) {
      if (c === '\r') {
        line += 1;
        i += 1;
      }
      endRow();
      start = line;
    } else cell += c;
  }
  if (quoted) return null;
  endRow();
  return out;
};

const headerDelimiter = (firstLine: string): string => {
  const bare = firstLine.replace(/"[^"]*"/g, '');
  return [';', '\t', ','].map((d) => [d, bare.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
};

// "AAPL 12 150,20 2024-03-04": tab, else semicolon, else a comma right after the ticker, else spaces
const splitSimple = (line: string): string[] => {
  const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : /^\s*[^\s,]+\s*,/.test(line) ? ',' : null;
  if (delimiter === null) return line.trim().split(/\s+/);
  return (records(line, delimiter)?.[0]?.cells ?? [line]).map((c) => c.trim());
};

// ---- numbers and dates ----

type Mark = '.' | ',';

const bareNumber = (raw: string) => raw.replace(/[\s'’€$£]/g, '').replace(/^[A-Z]{3}(?=[-+.,\d])|(?<=\d)[A-Z]{3}$/g, '');

// the decimal mark this figure proves by itself, or null
const provenMark = (raw: string): Mark | null => {
  const s = bareNumber(raw).replace(/^[-+]/, '');
  const marks = s.match(/[.,]/g);
  if (!marks || !/^[\d.,]+$/.test(s)) return null;
  const last = marks[marks.length - 1] as Mark;
  const other: Mark = last === '.' ? ',' : '.';
  if (new Set(marks).size === 2) return last;
  if (marks.length > 1) return other;
  const [whole, frac] = s.split(last);
  return frac.length !== 3 || whole === '0' || whole === '' || whole.length > 3 ? last : null;
};

// null = not a number; 'ambiguous' = "1,234" with nothing in the file saying which mark is the decimal one
const parseNumber = (raw: string, fileMark: Mark | null): number | 'ambiguous' | null => {
  let s = bareNumber(raw);
  if (/^[-+]?(\d+(\.\d*)?|\.\d+)e[-+]?\d+$/i.test(s)) return Number(s);
  if (!/^[-+]?[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const marks = s.match(/[.,]/g);
  if (marks) {
    const decimal = provenMark(s) ?? fileMark;
    if (decimal === null) return 'ambiguous';
    const thousands = decimal === '.' ? ',' : '.';
    const [whole, ...frac] = s.split(decimal);
    const groups = whole.replace(/^[-+]/, '').split(thousands);
    if (frac.length > 1 || frac.join('').includes(thousands) || (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((g) => g.length !== 3)))) return null;
    s = whole.split(thousands).join('') + (frac.length ? `.${frac[0]}` : '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const pad = (s: string) => s.padStart(2, '0');

// YYYY-MM-DD, or the reason. A time after the date is ignored. Dotted dates are day first; other short forms must prove their order.
const parseDate = (raw: string): { date: string } | { reason: string } => {
  const s = raw.trim().replace(/[T ]\d{1,2}:\d{2}.*$/, '');
  if (s === '') return { reason: 'Add the buy date.' };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return { date: `${m[1]}-${pad(m[2])}-${pad(m[3])}` };
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (m) return { date: `${m[3]}-${pad(m[2])}-${pad(m[1])}` };
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (!m) return { reason: 'Write the date as YYYY-MM-DD.' };
  const [a, b] = [+m[1], +m[2]];
  if (a <= 12 && b <= 12 && a !== b) return { reason: `${s} could be day first or month first. Write it as YYYY-MM-DD.` };
  const [day, month] = b > 12 ? [m[2], m[1]] : [m[1], m[2]];
  return { date: `${m[3]}-${pad(month)}-${pad(day)}` };
};

// ---- one row ----

type Raw = Partial<Record<Field, string>>;
type Context = { line: number; mark: Mark | null; own: boolean; priceCurrency: string | null; now: Date };

// the reason a row is not a buy, or null
const notABuy = (raw: Raw): string | null => {
  if (raw.type !== undefined) {
    const t = plain(raw.type);
    if (/\b(sell|sold|sale|vente|verkauf)/.test(t)) return 'Skipped: a sale. Only buys are imported.';
    if (/\b(dividend|ausschuttung)/.test(t)) return 'Skipped: a dividend. Only buys are imported.';
    if (/\b(fee|frais|gebuhr|commission|tax|steuer|impot)/.test(t)) return 'Skipped: a fee or tax line. Only buys are imported.';
    if (!/\b(buy|bought|purchase|achat|kauf|sparplan)/.test(t)) return 'Skipped: not marked as a buy.';
  }
  return raw.quantity?.trim().startsWith('-') ? 'Skipped: a negative quantity reads as a sale. Only buys are imported.' : null;
};

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const SYMBOLS: Record<string, string> = { '€': 'EUR', $: 'USD', '£': 'GBP' };

const readRow = (raw: Raw, { line, mark, own, priceCurrency, now }: Context): ImportRow => {
  const fail = (reason: string): ImportRow => ({ line, status: 'error', reason });
  const skip = notABuy(raw);
  if (skip) return { line, status: 'skipped', reason: skip };

  let ticker = (raw.ticker ?? '').trim().toUpperCase();
  let isin = (raw.isin ?? '').trim().toUpperCase();
  if (ISIN_RE.test(ticker)) [ticker, isin] = ['', ticker];
  if (ticker === '') return isin ? { line, status: 'needs-ticker', reason: `This row needs a ticker (ISIN ${isin.slice(0, 12)}).`, isin } : fail('This row needs a ticker.');

  const figures: Record<'quantity' | 'buy_price' | 'fees', number | undefined> = { quantity: undefined, buy_price: undefined, fees: undefined };
  for (const [field, label] of [['quantity', 'quantity'], ['buy_price', 'buy price'], ['fees', 'fees']] as const) {
    const text = (raw[field] ?? '').trim();
    if (text === '') {
      if (field !== 'fees') return fail(`Add the ${label}.`);
      continue;
    }
    const n = parseNumber(text, mark);
    if (n === 'ambiguous') return fail(`The ${label} "${text.slice(0, 20)}" could mean thousands or decimals. Write it without a thousands separator.`);
    if (n === null) return fail(`The ${label} "${text.slice(0, 20)}" is not a number.`);
    figures[field] = n;
  }

  const date = parseDate(raw.buy_date ?? '');
  if ('reason' in date) return fail(date.reason);

  const price = raw.buy_price ?? '';
  const stated = (raw.currency ?? '').trim();
  const found = stated || /\b[A-Z]{3}\b|(?<![A-Z])[A-Z]{3}(?=\d)|(?<=\d)[A-Z]{3}(?![A-Z])/.exec(price)?.[0] || SYMBOLS[/[€$£]/.exec(price)?.[0] ?? ''] || priceCurrency || '';
  const code = SYMBOLS[found] ?? (isCurrencyCode(found.toUpperCase()) && found !== 'GBp' ? found.toUpperCase() : found);

  const type = (raw.asset_type ?? '').trim();
  const input: PositionInput = {
    ticker,
    quantity: figures.quantity as number,
    buy_price: figures.buy_price as number,
    buy_date: date.date,
    ...(raw.region?.trim() && { region: raw.region.trim().toUpperCase() }),
    ...(code !== '' && { currency: code }),
    ...(figures.fees !== undefined && { fees: figures.fees }),
    ...(type !== '' && { asset_type: type as PositionInput['asset_type'] }),
    ...(raw.note?.trim() && { note: raw.note }),
  };
  const checked = validatePosition(input, now);
  if (!checked.ok) return fail(Object.values(checked.errors).join(' '));
  // a price in the wrong currency would be saved as a position that can never be priced; our own export is taken as it is
  const trades = checked.value.region === 'US' ? 'USD' : 'EUR';
  if (!own && checked.value.currency !== trades) return fail(`${checked.value.ticker} trades in ${trades} but this price is in ${checked.value.currency}. Enter it in ${trades}.`);
  return { line, status: 'ok', draft: checked.value };
};

// ---- the whole text ----

// our own cells that were made safe for spreadsheets (see toCsv)
const unguard = (s: string) => (/^'+[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

const tooMany = `Import at most ${IMPORT_MAX_ROWS} rows at a time.`;

const readJson = (text: string, now: Date): ImportResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'This JSON file cannot be read.' };
  }
  const list = Array.isArray(data) ? data : (data as { positions?: unknown } | null)?.positions;
  if (!Array.isArray(list)) return { ok: false, reason: 'This JSON file has no list of positions.' };
  if (list.length > IMPORT_MAX_ROWS) return { ok: false, reason: tooMany };
  const rows = list.map((item: unknown, i) => {
    const entries = EXPORT_COLUMNS.flatMap((k) => {
      const v = (item as Record<string, unknown> | null)?.[k];
      return typeof v === 'string' || typeof v === 'number' ? [[k, String(v)] as const] : [];
    });
    return readRow(Object.fromEntries(entries), { line: i + 1, mark: '.', own: true, priceCurrency: null, now });
  });
  return { ok: true, rows };
};

export const parseImport = (input: string, now: Date = new Date()): ImportResult => {
  if (new TextEncoder().encode(input).length > IMPORT_MAX_BYTES) return { ok: false, reason: 'This is larger than 200 KB. Import a smaller file.' };
  const text = input.replace(/^\uFEFF/, '');
  if (text.trim() === '') return { ok: false, reason: 'There is nothing to import.' };
  if (/^\s*[[{]/.test(text)) return readJson(text, now);

  const first = text.split(/\r?\n/).find((l) => l.trim() !== '') as string;
  const delimiter = headerDelimiter(first);
  const head = records(first, delimiter)?.[0].cells ?? [];
  const fields = head.map(fieldOf);

  let rows: { line: number; raw: Raw | null }[];
  let own = false;
  let priceCurrency: string | null = null;
  if (fields.filter(Boolean).length >= 2) {
    if (!fields.includes('quantity') || !fields.includes('buy_price') || !(fields.includes('ticker') || fields.includes('isin'))) {
      return { ok: false, reason: 'The column names need a ticker or ISIN, a quantity and a price.' };
    }
    const all = records(text, delimiter);
    if (!all) return { ok: false, reason: 'A quoted field is never closed.' };
    own = head.join(',') === EXPORT_COLUMNS.join(',');
    priceCurrency = /\(([A-Z]{3})\)/.exec(head[fields.indexOf('buy_price')])?.[1] ?? null;
    rows = all.slice(1).map(({ line, cells }) => {
      const raw: Raw = {};
      fields.forEach((f, i) => {
        if (f && raw[f] === undefined) raw[f] = own ? unguard(cells[i] ?? '') : (cells[i] ?? ''); // the first column of a kind wins
      });
      return { line, raw };
    });
  } else {
    rows = text.split(/\r?\n/).flatMap((l, i) => {
      if (l.trim() === '') return [];
      const cells = splitSimple(l);
      const [ticker, quantity, buy_price, buy_date] = cells;
      return [{ line: i + 1, raw: cells.length > 4 ? null : { ticker, quantity, buy_price, buy_date } }];
    });
  }
  if (rows.length === 0) return { ok: false, reason: 'There are no rows under the column names.' };
  if (rows.length > IMPORT_MAX_ROWS) return { ok: false, reason: tooMany };

  // one decimal mark for the file, only when its figures agree on it
  const marks = new Set(rows.flatMap(({ raw }) => [raw?.quantity, raw?.buy_price, raw?.fees].flatMap((v) => (v && provenMark(v)) || [])));
  const mark: Mark | null = own ? '.' : marks.size === 1 ? [...marks][0] : null;

  return {
    ok: true,
    rows: rows.map(({ line, raw }) =>
      raw ? readRow(raw, { line, mark, own, priceCurrency, now }) : { line, status: 'error', reason: 'Too many values. Use: ticker, quantity, price, date.' }),
  };
};

// ---- export ----

type Exportable = NewPosition | Position;

// only the position's own fields: no id, user or timestamps
const pick = (p: Exportable): Record<string, string | number> =>
  Object.fromEntries(EXPORT_COLUMNS.flatMap((k) => (p[k] === undefined || p[k] === null || p[k] === '' ? [] : [[k, p[k]]])));

// a cell starting like a formula gets an apostrophe; plain numbers (negative ones too) are left alone
const guard = (s: string) => (/^'*[=+\-@\t\r]/.test(s) && !/^[-+]?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s) ? `'${s}` : s);

const csvCell = (v: string | number | undefined) => {
  const s = guard(v === undefined ? '' : String(v));
  return /[",;\t\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export const toCsv = (positions: Exportable[]): string =>
  [EXPORT_COLUMNS.join(','), ...positions.map((p) => {
    const row = pick(p);
    return EXPORT_COLUMNS.map((k) => csvCell(row[k])).join(',');
  })].join('\r\n') + '\r\n';

export const toJson = (positions: Exportable[]): string => JSON.stringify({ positions: positions.map(pick) }, null, 2);
