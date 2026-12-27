// The account button of the top bar and the sheet it opens: who is signed in (or the sign-in block), the pages (phones, where there is no other
// menu), positions in and out as a file, and the saved choices. A dialog that follows from the sheet replaces it, so one is open at a time.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { Pill } from '../../components/Pill';
import { Select } from '../../components/Select';
import { NAV } from '../../components/TopBar';
import { CURRENCIES } from '../../lib/currency';
import { pageKey } from '../../lib/pages';
import { readPrefs, savePref } from '../../lib/prefs';
import '../../theme/account.css';
import '../../theme/dashboard.css';
import { ConnectedLogin } from '../auth/LoginBlock';
import { useAuth } from '../auth/useAuth';
import { canStorePreferences, openConsentPreferences, useConsent } from '../cookies/consentStore';
import { useCurrency } from '../dashboard/data/CurrencyContext';
import { Dialog } from '../dashboard/Dialog';
import { toolbarOn } from '../dock/dockMath';
import { closeOverlay, openOverlay, useOverlay } from '../dock/overlayStore';
import { ExportConfirm, saveExport } from '../portfolio-io/ExportControl';
import type { ExportFormat } from '../portfolio-io/ExportControl';
import { ImportDialog } from '../portfolio-io/ImportDialog';
import { requestExport } from '../portfolio-io/ioMath';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { openQuickJump } from '../search/quickJumpStore';

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }));

const Profile = () => {
  const { status, user, signOut } = useAuth();
  // the sign-in block stays through its own "Signed in" moment, when the session is already here
  const [login, setLogin] = useState(status !== 'signed-in');
  const done = useCallback(() => setLogin(false), []);
  useEffect(() => { if (status === 'signed-out') setLogin(true); }, [status]);
  if (login || status !== 'signed-in') return status === 'loading' ? null : <ConnectedLogin bare as="h2" onDone={done} />;
  const email = user?.email ?? '';
  return (
    <div className="acct-who">
      <span className="acct-av" aria-hidden="true">{(email[0] ?? '?').toUpperCase()}</span>
      <p><b>{email || 'Your account'}</b><span>Signed in</span></p>
      <Pill size="compact" onClick={() => void signOut()}>Sign out</Pill>
    </div>
  );
};

const Preferences = () => {
  const { currency, setCurrency } = useCurrency();
  const kept = canStorePreferences(useConsent().consent);
  const [startHidden, setStartHidden] = useState(() => readPrefs().startHidden === true);
  const flip = () => { savePref('startHidden', !startHidden); setStartHidden(!startHidden); };
  return (
    <section className="acct-sec" aria-labelledby="acct-prefs">
      <h3 id="acct-prefs" className="dash-k">Preferences</h3>
      <Select label="Default currency" value={currency} options={CURRENCY_OPTIONS} onValueChange={setCurrency} />
      <div className="acct-row">
        <span id="acct-hide">Start with my amounts hidden</span>
        <button type="button" role="switch" className="cc-sw" aria-checked={kept && startHidden} aria-labelledby="acct-hide" disabled={!kept} onClick={flip}><i aria-hidden="true" /></button>
      </div>
      {!kept && <p className="dash-note-sm">To remember these in this browser, allow preferences in <button type="button" className="acct-link" onClick={openConsentPreferences}>Cookies</button>.</p>}
    </section>
  );
};

export const AccountControl = () => {
  const { status, user } = useAuth();
  const { pathname } = useLocation();
  const { signedIn, positions } = usePortfolio();
  const { hidden } = useCurrency();
  const open = useOverlay() === 'account';
  const [next, setNext] = useState<'import' | ExportFormat | null>(null); // the dialog that took the sheet's place
  const button = useRef<HTMLButtonElement>(null);
  const member = status === 'signed-in';
  const email = user?.email ?? '';
  const follow = (what: 'import' | ExportFormat) => { closeOverlay(); setNext(what); };
  const done = () => setNext(null);

  return (
    <>
      <button ref={button} type="button" className="pill pill-ghost pill-compact acct-btn" aria-label={member ? 'Account' : undefined} aria-haspopup="dialog" aria-expanded={open} title={member && email ? `Signed in as ${email}` : undefined} onClick={() => openOverlay('account')}>
        {member ? <span className="acct-av" aria-hidden="true">{(email[0] ?? '?').toUpperCase()}</span> : <Icon name="user" />}
        {!member && <span className="acct-t">Sign in<span className="sr"> and account</span></span>}
      </button>
      {open && (
        <Dialog titleId="acct-title" title="Account" opener={button.current} onClose={closeOverlay}>
          <div className="acct">
            <Profile />
            <nav className="acct-sec acct-nav" aria-label="Pages">
              {/* where the toolbar is hidden, a phone has no other way to Ask AI and search */}
              {!toolbarOn(pathname, import.meta.env.DEV) && <button type="button" className="acct-search" onClick={() => { closeOverlay(); openQuickJump(button.current); }}>Search<Icon name="search" /></button>}
              {NAV.map(([to, label]) => (
                <Link key={to} to={to} viewTransition aria-current={pageKey(pathname) === to ? 'page' : undefined} onClick={closeOverlay}>{to === '/' ? 'Home' : label}<Icon name="chevronRight" /></Link>
              ))}
            </nav>
            {signedIn && (
              <section className="acct-sec" aria-labelledby="acct-data">
                <h3 id="acct-data" className="dash-k">Your positions</h3>
                <div className="acct-io">
                  <Pill size="compact" onClick={() => follow('import')}>Import CSV</Pill>
                  {(['csv', 'json'] as const).map((format) => (
                    <Pill key={format} size="compact" disabled={positions.items.length === 0} onClick={() => requestExport(hidden, () => follow(format), () => saveExport(format, positions.items))}>Export {format.toUpperCase()}</Pill>
                  ))}
                </div>
              </section>
            )}
            <Preferences />
          </div>
        </Dialog>
      )}
      {next === 'import' && <ImportDialog opener={button.current} onClose={done} />}
      {next && next !== 'import' && <ExportConfirm format={next} positions={positions.items} opener={button.current} onClose={done} />}
    </>
  );
};
