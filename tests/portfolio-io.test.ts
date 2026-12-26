// The import flow (duplicate flag, partial failure, retry without adding twice) and the export confirmation. Run: npx vitest run tests/portfolio-io.test.ts
import { describe, expect, it, vi } from 'vitest';
import type { Position } from '../src/lib/portfolio';
import { parseImport, toCsv, toJson } from '../src/features/portfolio-io/csvMath';
import { addAll, isHeld, requestExport, toInput } from '../src/features/portfolio-io/ioMath';
import type { Entry } from '../src/features/portfolio-io/ioMath';

const NOW = new Date('2026-12-26T12:00:00Z');
const drafts = (text: string): Entry[] => {
  const r = parseImport(text, NOW);
  if (!r.ok) throw new Error(r.reason);
  return r.rows.flatMap((x) => (x.status === 'ok' ? [{ line: x.line, draft: x.draft }] : []));
};
const held = (e: Entry): Position => ({ ...e.draft, id: `p${e.line}`, created_at: '2026-01-01T00:00:00Z' });
const PASTE = 'AAPL 12 150.20 2024-03-04\nMSFT 5 310.5 2023-11-20\nMC.PA 4 820 2024-06-10';

describe('duplicate flag', () => {
  it('flags only an identical lot, and an export reads back as all held', () => {
    const positions = drafts(PASTE).map(held);
    expect(drafts(toCsv(positions)).every((e) => isHeld(e.draft, positions))).toBe(true);
    expect(drafts(toJson(positions)).every((e) => isHeld(e.draft, positions))).toBe(true);
    expect(isHeld({ ...positions[0], quantity: 13 }, positions)).toBe(false);
    expect(isHeld({ ...positions[0], buy_date: '2024-03-05' }, positions)).toBe(false);
  });
});

describe('import run', () => {
  it('keeps going after a failure and a retry sends only what failed', async () => {
    const entries = drafts(PASTE);
    const sent: string[] = [];
    let down = true;
    const add = async (e: Entry) => {
      if (e.draft.ticker === 'MSFT' && down) return { ok: false as const, message: 'Offline.' };
      if (e.draft.ticker === 'MC.PA' && down) throw new Error('boom');
      sent.push(e.draft.ticker);
      return { ok: true as const };
    };
    const progress = vi.fn();
    const first = await addAll(entries, add, progress);
    expect(first.added).toEqual([1]);
    expect(first.failed.map((f) => [f.line, f.message])).toEqual([[2, 'Offline.'], [3, 'Could not be saved.']]);
    expect(progress.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
    down = false;
    const retry = await addAll(first.failed, add, () => {});
    expect(retry.failed).toEqual([]);
    expect(sent).toEqual(['AAPL', 'MSFT', 'MC.PA']);
  });
  it('leaves fees and type out before migration 0007', () => {
    const d = { ...drafts(PASTE)[0].draft, fees: 2, asset_type: 'ETF' as const };
    expect(toInput(d, false)).not.toHaveProperty('fees');
    expect(toInput(d, null)).not.toHaveProperty('asset_type');
    expect(toInput(d, true)).toHaveProperty('fees', 2);
  });
});

describe('export confirmation', () => {
  it('asks first while amounts are hidden, saves at once otherwise', () => {
    const [ask, save] = [vi.fn(), vi.fn()];
    requestExport(true, ask, save);
    expect([ask.mock.calls.length, save.mock.calls.length]).toEqual([1, 0]);
    requestExport(false, ask, save);
    expect([ask.mock.calls.length, save.mock.calls.length]).toEqual([1, 1]);
  });
});
