// Import (pasted lines, header files, numbers, dates, skips, caps) and export (formula guard, round trip).
import { describe, expect, it } from 'vitest';
import { IMPORT_MAX_ROWS, parseImport, toCsv, toJson } from '../src/features/portfolio-io/csvMath';
import type { ImportRow } from '../src/features/portfolio-io/csvMath';
import type { NewPosition } from '../src/lib/portfolio';

const now = new Date('2026-12-26T12:00:00Z');
const rows = (text: string): ImportRow[] => {
  const r = parseImport(text, now);
  if (!r.ok) throw new Error(r.reason);
  return r.rows;
};
const drafts = (text: string) => rows(text).map((r) => (r.status === 'ok' ? r.draft : r.reason));
const aapl = { ticker: 'AAPL', region: 'US', currency: 'USD', quantity: 12, buy_price: 150.2, buy_date: '2024-03-04' };

describe('simple lines', () => {
  it.each(['AAPL 12 150.20 2024-03-04', 'aapl,12,150.20,2024-03-04', 'AAPL;12;150,20;2024-03-04', 'AAPL\t12\t150,20\t04.03.2024', 'AAPL 12 150,20 2024-03-04', '\uFEFFAAPL, 12, 150.20, 2024-03-04\r\n'])('reads %j', (line) => {
    expect(drafts(line)).toEqual([aapl]);
  });
  it('gives a reason per bad row', () => {
    const out = drafts('AAPL 12 150.20\nAAPL x 1 2024-03-04\nAAPL,12,150,20,2024-03-04\nAAPL 1 5 2024-02-30\nAAPL 0 5 2024-02-01\nUS0378331005 1 5 2024-02-01');
    expect(out).toEqual([
      'Add the buy date.', 'The quantity "x" is not a number.', 'Too many values. Use: ticker, quantity, price, date.', 'That date does not exist.',
      'Quantity must be greater than 0.', 'This row needs a ticker (ISIN US0378331005).',
    ]);
  });
  it('flags dates that could be either order, never guesses', () => {
    const out = drafts('AAPL 1 5 03/04/2024\nAAPL 1 5 13/04/2024\nAAPL 1 5 04/13/2024\nAAPL 1 5 04/04/2024');
    expect(out[0]).toContain('could be day first or month first');
    expect(out.slice(1).map((d) => (d as NewPosition).buy_date)).toEqual(['2024-04-13', '2024-04-13', '2024-04-04']);
  });
});

describe('numbers', () => {
  const q = (text: string) => drafts(text).map((d) => (typeof d === 'string' ? d : [d.quantity, d.buy_price]));
  it('reads decimal commas and thousands separators both ways', () => {
    expect(q('AAPL;1.234,5;2 000,10;2024-03-04'.replace(' ', '\u00a0'))).toEqual([[1234.5, 2000.1]]);
    expect(q('AAPL;1,234.5;1,234,567;2024-03-04')).toEqual([[1234.5, 1234567]]);
  });
  it('uses the rest of the file for "1,234", and flags it when nothing decides', () => {
    expect(q('AAPL;1,234;5;2024-03-04')[0]).toContain('could mean thousands or decimals');
    expect(q('AAPL;1,234;5,50;2024-03-04')).toEqual([[1.234, 5.5]]);
    expect(q('AAPL;1,234;5.50;2024-03-04')).toEqual([[1234, 5.5]]);
    expect(q('AAPL;0,125;5;2024-03-04')).toEqual([[0.125, 5]]);
  });
});

describe('header files', () => {
  it('reads English, French and German column names with quotes, BOM and CRLF', () => {
    const want = { ...aapl, fees: 1 };
    expect(drafts('\uFEFFSymbol,Shares,"Price per share",Trade date,Fee,Name\r\nAAPL,12,"$150.20",2024-03-04T10:00:00Z,1,"Apple, ""Inc"""\r\n')).toEqual([want]);
    expect(drafts('Symbole;Quantité;Prix d’achat;Date;Frais\nAAPL;12;150,20;2024-03-04;1')).toEqual([want]);
    expect(drafts('Kürzel;Stück;Kurs (USD);Datum;Gebühr\nAAPL;12;150,20;04.03.2024;1')).toEqual([want]);
  });
  it('imports buys only and says why the rest is skipped', () => {
    const out = rows('Type,Ticker,Quantity,Price,Date\nBUY - MARKET,AAPL,12,150.20,2024-03-04\nSell,AAPL,1,1,2024-03-04\nVerkauf,AAPL,1,1,2024-03-04\nDividend,AAPL,1,1,2024-03-04\nCustody fee,AAPL,1,1,2024-03-04\nTransfer,AAPL,1,1,2024-03-04\nKauf,AAPL,-1,1,2024-03-04');
    expect(out.map((r) => r.status)).toEqual(['ok', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped']);
    expect(out.slice(1).map((r) => (r.status === 'skipped' ? r.reason : '').split(':')[1].split('.')[0].trim())).toEqual([
      'a sale', 'a sale', 'a dividend', 'a fee or tax line', 'not marked as a buy', 'a negative quantity reads as a sale',
    ]);
  });
  it('asks for a ticker when there is only an ISIN', () => {
    expect(rows('ISIN;Anzahl;Kurs;Datum\nUS0378331005;1;5;2024-03-04')[0]).toEqual({ line: 2, status: 'needs-ticker', isin: 'US0378331005', reason: 'This row needs a ticker (ISIN US0378331005).' });
  });
  it('refuses a price in the wrong currency, pence, and missing columns', () => {
    expect(drafts('Ticker,Quantity,Price,Date,Currency\nAAPL,1,5,2024-03-04,EUR')[0]).toContain('trades in USD');
    expect(drafts('Ticker,Quantity,Price,Date,Currency\nAAPL,1,5,2024-03-04,GBp')[0]).toContain('not supported');
    expect(parseImport('Ticker,Date\nAAPL,2024-03-04', now)).toMatchObject({ ok: false });
    expect(parseImport('Ticker,Quantity,Price,Date\n"AAPL,1,5,2024-03-04', now)).toMatchObject({ ok: false });
  });
});

describe('caps', () => {
  const line = 'AAPL 1 5 2024-03-04\n';
  it('stops above 500 rows and above 200 KB', () => {
    expect(rows(line.repeat(IMPORT_MAX_ROWS))).toHaveLength(500);
    expect(parseImport(line.repeat(501), now)).toMatchObject({ ok: false });
    expect(parseImport(`${line}${' '.repeat(200 * 1024)}`, now)).toEqual({ ok: false, reason: 'This is larger than 200 KB. Import a smaller file.' });
    expect(parseImport('  ', now)).toMatchObject({ ok: false });
  });
});

describe('export', () => {
  const positions: NewPosition[] = [
    { ...aapl, region: 'US', fees: 0.125, asset_type: 'Stock', note: '=HYPERLINK("x"), then; "quoted"' },
    { ticker: 'CW8.PA', region: 'EU', currency: 'EUR', quantity: 0.00000015, buy_price: 1.234, buy_date: '2025-01-02' },
    { ...aapl, region: 'US', note: "'-already quoted" },
    { ...aapl, region: 'US', currency: 'GBP', note: '-5' },
    { ...aapl, region: 'US', note: '@cmd' },
  ];
  it('neutralises formulas but not numbers', () => {
    for (const start of ['=1+1', '+1+1', '-1+1', '@a', '\tx', '\rx']) {
      const cell = toCsv([{ ...aapl, region: 'US', note: start }]).split('\r\n')[1];
      expect(cell).toMatch(/,"?'[=+\-@\t\r]/);
    }
    expect(toCsv([{ ...aapl, region: 'US', buy_price: -12.5, note: '-5' }])).toContain(',-12.5,2024-03-04,,,-5');
  });
  it('re-imports to the same positions from CSV and JSON', () => {
    expect(drafts(toCsv(positions))).toEqual(positions);
    expect(drafts(toJson(positions))).toEqual(positions);
  });
  it('leaves ids out', () => {
    expect(toJson([{ ...positions[1], id: 'secret', created_at: 'now' }])).not.toContain('secret');
  });
});
