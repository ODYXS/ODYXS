// "/" on a phone has no corner bubbles: Tools holds Updates, with its "New" mark, and the cookie choice leaves no bubble behind.
// Run: npx vitest run tests/home-phone.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CookieConsent } from '../src/features/cookies/CookieConsent';
import { CurrencyContext } from '../src/features/dashboard/data/CurrencyContext';
import type { CurrencyValue } from '../src/features/dashboard/data/CurrencyContext';
import { Tools } from '../src/features/dock/Tools';
import { PortfolioContext } from '../src/features/portfolio/PortfolioContext';
import type { Portfolio } from '../src/features/portfolio/PortfolioContext';

const seen = vi.hoisted(() => ({ phone: true, fresh: true }));
vi.mock('../src/components/usePhone', () => ({ usePhone: () => seen.phone }));
vi.mock('../src/features/updates/updatesStore', () => ({ unreadUpdate: () => seen.fresh }));
vi.mock('../src/features/cookies/consentStore', async (real) => ({ ...(await real<object>()), useConsent: () => ({ consent: { v: 1, preferences: false, at: '' }, panel: false, opener: null }) }));

const at = (path: string, node: React.ReactNode) => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);
const tools = (path: string) => at(path, (
  <CurrencyContext.Provider value={{ currency: 'EUR', hidden: false } as unknown as CurrencyValue}>
    <PortfolioContext.Provider value={{ plan: { status: 'ready' }, buyNext: { status: 'ready' } } as unknown as Portfolio}>
      <Tools member={false} pop={null} onPop={() => {}} onQuick={() => {}} />
    </PortfolioContext.Provider>
  </CurrencyContext.Provider>
));

describe('"/" on a phone', () => {
  it('has Updates in Tools, marked when there is something new, and only there', () => {
    expect(tools('/')).toContain('href="/updates"');
    expect(tools('/')).toContain('upd-dot');
    expect(tools('/brief')).not.toContain('href="/updates"');
    seen.fresh = false;
    expect(tools('/')).not.toContain('upd-dot');
  });

  it('keeps no cookie bubble after a choice; a wider window does', () => {
    expect(at('/', <CookieConsent />)).toBe('');
    seen.phone = false;
    expect(at('/', <CookieConsent />)).toContain('aria-label="Cookie preferences"');
  });
});
