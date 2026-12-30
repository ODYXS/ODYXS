// Cookie consent, Revision Hub's (base/cookies.js), never in the page flow: a slim strip along the foot of the window on the first visit, then the
// preferences panel, a glass card floating bottom right. On phones the strip has two equal answers, and Customise is left to the footer's "Cookies" and
// /legal. Once a choice exists it collapses into the round Cookies bubble on "/" from 768px and disappears elsewhere; "Cookies" in the footer reopens
// it on every page. Choices live in consentStore. Styles: theme/cookies.css. Reduced motion: the new face only fades.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { usePhone } from '../../components/usePhone';
import { pageKey } from '../../lib/pages';
import '../../theme/cookies.css';
import { closeConsentPreferences, openConsentPreferences, saveConsent, useConsent } from './consentStore';

type Intent = 'save' | 'cancel' | null;

const NOTE = 'No analytics, advertising or tracking cookies are used.';
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// already on the Legal page the link only scrolls (no page transition); from another page the route transition runs first
const DetailsLink = ({ children = 'What is stored' }: { children?: string }) => {
  const { pathname } = useLocation();
  return <Link to="/legal#cookies" viewTransition={pathname !== '/legal'}>{children}</Link>;
};

type SwitchProps = { id: string; on: boolean; onToggle: () => void };
const Switch = ({ id, on, onToggle }: SwitchProps) => (
  <button type="button" role="switch" className="cc-sw" aria-checked={on} aria-labelledby={id} onClick={onToggle}><i aria-hidden="true" /></button>
);

export const CookieConsent = () => {
  const { consent, panel, opener } = useConsent();
  const home = pageKey(useLocation().pathname) === '/';
  const phone = usePhone();
  const view = panel ? 'panel' : consent ? (home && !phone ? 'dot' : null) : 'bar'; // phones: the Tools button has that corner
  const [prefs, setPrefs] = useState(consent?.preferences ?? false);
  const surface = useRef<HTMLDivElement>(null);
  const intent = useRef<Intent>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const customise = useRef<HTMLButtonElement>(null);
  const dot = useRef<HTMLButtonElement>(null);
  const shown = useRef(view); // the view last animated: nothing plays on the first render
  const switchId = useId();

  useEffect(() => { if (view === 'panel') setPrefs(consent?.preferences ?? false); }, [view, consent]);

  useLayoutEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    const from = calm() ? { opacity: 0 } : { opacity: 0, transform: `translateY(${token('--sp-3')})` };
    surface.current?.firstElementChild?.animate([from, { opacity: 1, transform: 'none' }], { duration: parseFloat(token('--dur-2')) * 1000, easing: token('--ease') });
    // after a choice the card collapses into the bubble
    dot.current?.animate(calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, scale: '1.6' }, { opacity: 1, scale: '1' }], { duration: parseFloat(token('--dur-2')) * 1000, easing: token('--ease') });
  }, [view]);

  // the first-visit strip lies over the foot of the window: the page keeps this much room after its end for it (theme/cookies.css)
  useLayoutEffect(() => {
    const el = surface.current;
    if (view !== 'bar' || !el) return;
    const root = document.documentElement.style;
    const reserve = () => root.setProperty('--cc-room', `${el.offsetHeight + 8}px`);
    reserve();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve);
    watch?.observe(el);
    return () => { watch?.disconnect(); root.removeProperty('--cc-room'); };
  }, [view]);

  // focus: opening the panel focuses its heading; closing it goes back to where it was opened, else to the bubble, else to the bar's Customise
  // button, else to <main>
  useEffect(() => {
    const go = intent.current;
    intent.current = null;
    if (go) (opener?.isConnected ? opener : dot.current ?? customise.current ?? document.getElementById('main'))?.focus({ preventScroll: true });
    else if (view === 'panel') heading.current?.focus({ preventScroll: true });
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
  if (view === 'dot') {
    return (
      <button ref={dot} type="button" className="cc-dot bub at-r" aria-label="Cookie preferences" aria-haspopup="dialog" onClick={openConsentPreferences}>
        <Icon name="cookie" />
        <span className="bub-tip" aria-hidden="true">Cookies</span>
      </button>
    );
  }
  return (
    <div ref={surface} className="cc lg" data-view={view}>
      {view === 'bar' && (
        <div className="cc-face cc-bar" role="dialog" aria-modal="false" aria-label="Cookie choices">
          <p className="cc-msg">
            {phone ? <DetailsLink>Save your choices? No tracking.</DetailsLink> : <>No analytics, ad or tracking cookies. Saving currency and display choices is optional. <DetailsLink />.</>}
          </p>
          <div className="cc-actions">
            {/* a plain button, not Pill: it needs a ref to get focus back when the panel closes */}
            {!phone && <button ref={customise} type="button" className="cc-b ghost" onClick={openConsentPreferences}>Customise</button>}
            <button type="button" className="cc-b" onClick={() => save(false)}>{phone ? 'Essential' : 'Reject all'}</button>
            <button type="button" className="cc-b" onClick={() => save(true)}>{phone ? 'Accept' : 'Accept all'}</button>
          </div>
        </div>
      )}
      {view === 'panel' && (
        <div className="cc-face cc-panel" role="dialog" aria-modal="false" aria-labelledby={`${switchId}-h`}>
          <div className="cc-head">
            <h2 id={`${switchId}-h`} ref={heading} tabIndex={-1}>Cookie preferences</h2>
            <button type="button" className="cc-x" aria-label="Close without saving" onClick={cancel}>&times;</button>
          </div>
          <p className="cc-msg">{NOTE} <DetailsLink />.</p>
          <div className="cc-row">
            <div>
              <b>Strictly necessary</b>
              <span>Your sign-in session, your Night or Day choice and this consent choice.</span>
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
            <button type="button" className="cc-b" onClick={() => save(false)}>Reject all</button>
            <button type="button" className="cc-b" onClick={() => save(true)}>Accept all</button>
            <button type="button" className="cc-b primary cc-save" onClick={() => save(prefs)}>Save choices</button>
          </div>
        </div>
      )}
    </div>
  );
};
