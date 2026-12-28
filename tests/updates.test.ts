// The patch notes (newest first, real commit days, plain words) and the dot on the Updates bubble, which is remembered only with consent.
// Run: npx vitest run tests/updates.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PREFS_KEY, saveConsent } from '../src/features/cookies/consentStore';
import { LATEST_BIG, RELEASES } from '../src/features/updates/updatesData';
import { hasNewUpdate } from '../src/features/updates/updatesStore';
import { parsePrefs, readPrefs, savePref } from '../src/lib/prefs';

const COMMIT_DAYS = ['2026-11-24', '2026-11-25', '2026-12-27', '2026-12-28'];

describe('RELEASES', () => {
  // every release, newest first: a big one's patches are newer than it
  const flat = RELEASES.flatMap((r) => [...r.patches, r]);

  it('is numbered and dated newest first, on days with commits', () => {
    const versions = flat.map((r) => Number(r.version));
    expect(versions).toEqual([...new Set(versions)].sort((a, b) => b - a));
    const dates = flat.map((r) => r.date);
    expect(dates).toEqual([...dates].sort().reverse());
    for (const d of dates) expect(COMMIT_DAYS).toContain(d);
    expect(RELEASES.at(-1)).toMatchObject({ version: '1.0', date: '2026-11-24' });
    expect(LATEST_BIG).toBe(RELEASES[0].version);
  });

  it('keeps big releases at N.0 with 2 to 4 bullets, their patches at N.x, in plain punctuation', () => {
    for (const r of RELEASES) {
      expect(r.version).toMatch(/^\d+\.0$/);
      expect(r.notes.length, r.version).toBeGreaterThanOrEqual(2);
      expect(r.notes.length, r.version).toBeLessThanOrEqual(4);
      for (const p of r.patches) expect(Math.floor(Number(p.version)), p.version).toBe(Number(r.version));
    }
    expect(JSON.stringify(RELEASES)).not.toMatch(/—/);
  });
});

describe('the dot on the Updates bubble', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows only when switched on and a newer big release was not seen', () => {
    expect(hasNewUpdate({}, '6.0')).toBe(false);
    expect(hasNewUpdate({ updateAlerts: false, updatesSeen: '5.0' }, '6.0')).toBe(false);
    expect(hasNewUpdate({ updateAlerts: true }, '6.0')).toBe(true);
    expect(hasNewUpdate({ updateAlerts: true, updatesSeen: '9.0' }, '10.0')).toBe(true);
    expect(hasNewUpdate({ updateAlerts: true, updatesSeen: '6.0' }, '6.0')).toBe(false);
  });

  it('is remembered with consent only, and only as written', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
    saveConsent(false);
    savePref('updateAlerts', true);
    expect(data.has(PREFS_KEY)).toBe(false);
    saveConsent(true);
    savePref('updateAlerts', true);
    savePref('updatesSeen', LATEST_BIG);
    expect(readPrefs()).toEqual({ updateAlerts: true, updatesSeen: LATEST_BIG });
    expect(parsePrefs(JSON.stringify({ updateAlerts: 'yes', updatesSeen: '<b>' }))).toEqual({});
  });
});
