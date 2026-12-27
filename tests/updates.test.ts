// The Updates list: real dates, newest first, one entry per day, no em-dash. Run: npx vitest run tests/updates.test.ts
import { describe, expect, it } from 'vitest';
import { UPDATES } from '../src/features/updates/updatesData';

describe('UPDATES', () => {
  it('is newest first, with real dates and plain punctuation', () => {
    const dates = UPDATES.map((u) => u.date);
    expect(dates).toEqual([...new Set(dates)].sort().reverse());
    for (const u of UPDATES) {
      expect(Number.isFinite(Date.parse(u.date)), u.date).toBe(true);
      expect(`${u.title} ${u.text}`).not.toMatch(/—/);
    }
  });
});
