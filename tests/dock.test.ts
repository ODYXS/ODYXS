// The shell's rules: where the toolbar shows, that a signed-out visitor is never offered a sign-in wall, one overlay at a time, and when amounts
// start hidden. Run: npx vitest run tests/dock.test.ts
import { afterEach, describe, expect, it } from 'vitest';
import { dockCurrent, dockItems, toolbarOn } from '../src/features/dock/dockMath';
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
  it('is the same Home, Dashboard, Plan, Brief for everyone', () => {
    expect(dockItems('').map((i) => [i.label, i.to])).toEqual([['Home', '/'], ['Dashboard', '/dashboard?tab=overview'], ['Plan', '/dashboard?tab=plan'], ['Brief', '/brief']]);
    expect(dockItems('/dev').map((i) => i.to)).toEqual(['/', '/dev/dashboard?tab=overview', '/dev/dashboard?tab=plan', '/dev/newsletter']);
  });
  it('marks one item on every page and dashboard tab', () => {
    expect(dockCurrent('/', 'plan')).toBe('home');
    for (const tab of ['overview', 'holdings', 'watchlist'] as const) expect(dockCurrent('/dashboard/', tab), tab).toBe('dashboard');
    expect(dockCurrent('/dev/dashboard', 'plan')).toBe('plan');
    for (const page of ['/brief', '/newsletter', '/dev/newsletter']) expect(dockCurrent(page, 'plan'), page).toBe('brief');
    expect(dockCurrent('/legal', 'overview')).toBe('');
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
