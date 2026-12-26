// Pure rules of the import and export screens: duplicates, what is sent, adding one by one, and when an export asks first.
import type { NewPosition, Position, PositionInput } from '../../lib/portfolio';
import type { MutationResult } from '../dashboard/data/useOwnedRows';

export type Entry = { line: number; draft: NewPosition };
export type Failure = Entry & { message: string };

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// looks identical to a position already held: same ticker, shares, price, date and currency
export const isHeld = (d: NewPosition, held: Position[]): boolean =>
  held.some((p) => p.ticker === d.ticker && p.currency === d.currency && p.buy_date === d.buy_date && same(p.quantity, d.quantity) && same(p.buy_price, d.buy_price));

// without migration 0007 the database has no fees or type columns, so they must not be sent
export const toInput = (d: NewPosition, extras: boolean | null): PositionInput => {
  if (extras === true) return d;
  const { fees: _fees, asset_type: _type, ...rest } = d;
  return rest;
};

// one after the other; a failure is kept and the rest still go in. Retrying is calling this again with the failures only.
export const addAll = async (entries: Entry[], add: (e: Entry) => Promise<MutationResult>, onProgress: (done: number) => void): Promise<{ added: number[]; failed: Failure[] }> => {
  const added: number[] = [];
  const failed: Failure[] = [];
  for (const e of entries) {
    try {
      const r = await add(e);
      if (r.ok) added.push(e.line);
      else failed.push({ ...e, message: Object.values(r.fieldErrors ?? {}).join(' ') || r.message });
    } catch {
      failed.push({ ...e, message: 'Could not be saved.' });
    }
    onProgress(added.length + failed.length);
  }
  return { added, failed };
};

// the file holds the real amounts, so hidden amounts make an export ask once first
export const requestExport = (hidden: boolean, ask: () => void, save: () => void): void => (hidden ? ask() : save());
