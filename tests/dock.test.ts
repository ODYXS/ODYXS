// The shell's rules: where the toolbar shows, that a signed-out visitor is never offered a sign-in wall, one overlay at a time, and when amounts
// start hidden. Run: npx vitest run tests/dock.test.ts
import { afterEach, describe, expect, it } from 'vitest';
import { dockItems, toolbarOn } from '../src/features/dock/dockMath';
import { closeOverlay, getOverlay, openOverlay } from '../src/features/dock/overlayStore';
import { parsePrefs, startsHidden } from '../src/lib/prefs';

describe('toolbarOn', () => {
  it('is on the three working pages only', () => {
    for (const on of ['/dashboard', '/dashboard/', '/brief', '/newsletter']) expect(toolbarOn(on, false), on).toBe(true);
    for (const off of ['/', '/legal', '/savings', '/nope', '/dev/dashboard']) expect(toolbarOn(off, false), off).toBe(false);
    expect(toolbarOn('/dev/dashboard', true)).toBe(true);
  });
});

describe('dockItems', () => {
  it('gives a member the four sections', () => {
    expect(dockItems(true, '').map((i) => i.to)).toEqual(['/dashboard?tab=overview', '/dashboard?tab=holdings', '/dashboard?tab=plan', '/brief']);
    expect(dockItems(true, '/dev').map((i) => i.to)).toEqual(['/dev/dashboard?tab=overview', '/dev/dashboard?tab=holdings', '/dev/dashboard?tab=plan', '/dev/newsletter']);
  });
  it('gives a signed-out visitor Dashboard and Brief, no signed-in tabs', () => {
    expect(dockItems(false, '').map((i) => [i.label, i.to])).toEqual([['Dashboard', '/dashboard'], ['Brief', '/brief']]);
    expect(dockItems(false, '/dev').map((i) => i.to)).toEqual(['/dev/dashboard', '/dev/newsletter']);
  });
});

describe('overlays', () => {
  afterEach(closeOverlay);
  it('keeps one open at a time', () => {
    openOverlay('tools');
    openOverlay('account');
    expect(getOverlay()).toBe('account');
    closeOverlay();
    expect(getOverlay()).toBeNull();
  });
});

describe('startsHidden', () => {
  it('hides when left hidden, or always when that is the default', () => {
    expect(startsHidden({})).toBe(false);
    expect(startsHidden({ hidden: false, startHidden: false })).toBe(false);
    expect(startsHidden({ hidden: true })).toBe(true);
    expect(startsHidden({ hidden: false, startHidden: true })).toBe(true);
    expect(parsePrefs('{"startHidden":"yes"}')).toEqual({});
  });
});
