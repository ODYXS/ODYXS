// Cookie consent. Until the visitor chooses, it is a glass strip in the page flow under the top bar: it pushes the page down and never covers it.
// Afterwards nothing shows; "Cookies" in the footer reopens the preferences as a floating, non-modal panel in the bottom-left corner.
// Choices live in consentStore. Styles: theme/cookies.css. Reduced motion: the new face only fades.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import '../../theme/cookies.css';
import { closeConsentPreferences, openConsentPreferences, saveConsent, useConsent } from './consentStore';

type Intent = 'save' | 'cancel' | null;

const NOTE = 'No analytics, advertising or tracking cookies are used.';
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// already on the Legal page the link only scrolls (no blur transition); from another page the route transition runs first
const DetailsLink = () => {
  const { pathname } = useLocation();
  return <Link to="/legal#cookies" viewTransition={pathname !== '/legal'}>What is stored</Link>;
};

type SwitchProps = { id: string; on: boolean; onToggle: () => void };
const Switch = ({ id, on, onToggle }: SwitchProps) => (
  <button type="button" role="switch" className="cc-sw" aria-checked={on} aria-labelledby={id} onClick={onToggle}><i aria-hidden="true" /></button>
);

export const CookieConsent = () => {
  const { consent, panel, opener } = useConsent();
  const view = panel ? 'panel' : consent ? null : 'bar';
  const [prefs, setPrefs] = useState(consent?.preferences ?? false);
  const surface = useRef<HTMLDivElement>(null);
  const intent = useRef<Intent>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const customise = useRef<HTMLButtonElement>(null);
  const shown = useRef(view); // the view last animated: nothing plays on the first render
  const switchId = useId();

  useEffect(() => { if (view === 'panel') setPrefs(consent?.preferences ?? false); }, [view, consent]);

  useLayoutEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    const from = calm() ? { opacity: 0 } : { opacity: 0, transform: `translateY(${token('--sp-3')})` };
    surface.current?.firstElementChild?.animate([from, { opacity: 1, transform: 'none' }], { duration: parseFloat(token('--dur-2')) * 1000, easing: token('--ease') });
  }, [view]);

  // focus: opening the panel focuses its heading (and scrolls to it if it sits in the page); closing it goes back to where it was opened,
  // else to the strip's Customise button, else to <main>
  useEffect(() => {
    const go = intent.current;
    intent.current = null;
    if (go) (opener?.isConnected ? opener : customise.current ?? document.getElementById('main'))?.focus({ preventScroll: go === 'save' });
    else if (view === 'panel') heading.current?.focus();
  }, [view, opener]);

  const cancel = () => { intent.current = 'cancel'; closeConsentPreferences(); };
  const save = (preferences: boolean) => { intent.current = 'save'; saveConsent(preferences); };
  useEffect(() => {
    if (view !== 'panel') return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [view]);

  if (!view) return null;
  return (
    <div ref={surface} className="cc lg" data-view={view} data-float={consent ? '' : undefined}>
      {view === 'bar' && (
        <div className="cc-face cc-bar" role="dialog" aria-modal="false" aria-label="Cookie choices">
          <p className="cc-msg">{NOTE} Remembering your currency and display choices is optional. <DetailsLink />.</p>
          <div className="cc-actions">
            {/* a plain button, not Pill: it needs a ref to get focus back when the panel closes */}
            <button ref={customise} type="button" className="pill pill-ghost" onClick={openConsentPreferences}>Customise</button>
            <Pill onClick={() => save(false)}>Reject all</Pill>
            <Pill onClick={() => save(true)}>Accept all</Pill>
          </div>
        </div>
      )}
      {view === 'panel' && (
        <div className="cc-face cc-panel" role="dialog" aria-modal="false" aria-labelledby={`${switchId}-h`}>
          <div className="cc-head">
            <h2 id={`${switchId}-h`} ref={heading} tabIndex={-1}>Cookie preferences</h2>
            <button type="button" className="share-x" aria-label="Close without saving" onClick={cancel}>&times;</button>
          </div>
          <p className="cc-msg">{NOTE} <DetailsLink />.</p>
          <div className="cc-row">
            <div>
              <b>Strictly necessary</b>
              <span>Your sign-in session, your Night or Day choice, this consent choice and calculator figures you ask to keep.</span>
            </div>
            <em>Always on</em>
          </div>
          <div className="cc-row">
            <div>
              <b id={switchId}>Preferences</b>
              <span>Remember my display currency, whether amounts are hidden, and my last tab and chart range in this browser.</span>
            </div>
            <Switch id={switchId} on={prefs} onToggle={() => setPrefs((p) => !p)} />
          </div>
          <div className="cc-actions">
            <Pill onClick={() => save(false)}>Reject all</Pill>
            <Pill onClick={() => save(true)}>Accept all</Pill>
            <Pill variant="primary" className="cc-save" onClick={() => save(prefs)}>Save choices</Pill>
          </div>
        </div>
      )}
    </div>
  );
};
