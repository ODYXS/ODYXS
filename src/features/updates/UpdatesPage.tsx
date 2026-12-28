// "/updates" (public): the patch notes, newest first. Entries: updatesData.ts. Opening the page marks the latest big release as seen.
import { useEffect, useState } from 'react';
import { Icon } from '../../components/icons';
import { LiquidTabs } from '../../components/LiquidTabs';
import { Pill } from '../../components/Pill';
import { useRemember } from '../../lib/prefs';
import '../../theme/dashboard.css';
import '../../theme/updates.css';
import { canStorePreferences, useConsent } from '../cookies/consentStore';
import { LATEST_BIG, RELEASES } from './updatesData';
import { updateChoices } from './updatesStore';

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const CHOICES = [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] as const;

export const UpdatesPage = () => {
  const [alerts, setAlerts] = useState(() => updateChoices().updateAlerts === true);
  const allowed = canStorePreferences(useConsent().consent);
  useEffect(() => {
    Object.assign(updateChoices(), { updateAlerts: alerts, updatesSeen: LATEST_BIG });
  }, [alerts]);
  useRemember('updateAlerts', alerts);
  useRemember('updatesSeen', LATEST_BIG);

  return (
    <div className="wn">
      <Pill to="/" size="compact" className="wn-back">
        <Icon name="chevronRight" />
        <span>Back</span>
      </Pill>
      <section className="glass-card lg wn-card" aria-labelledby="wn-title">
        <p className="eyebrow"><i aria-hidden="true" /><span>Patch notes</span></p>
        <h1 id="wn-title" className="display">What's new</h1>
        <div className="wn-alerts">
          <div>
            <h2>Big update notifications</h2>
            <p id="wn-alerts-text">{alerts ? 'On: a dot shows on the Updates button after a big update.' : 'Off: no dot on the Updates button.'}</p>
            {!allowed && <p>Without preference cookies, this choice lasts for this visit only.</p>}
          </div>
          <LiquidTabs kind="radio" label="Big update notifications" describedBy="wn-alerts-text" items={CHOICES} value={alerts ? 'on' : 'off'} onChange={(v) => setAlerts(v === 'on')} />
        </div>
        <ol className="wn-list">
          {RELEASES.map((r) => (
            <li key={r.version}>
              <article className="wn-big">
                <p className="wn-meta">
                  <span className="wn-v">v{r.version}</span>
                  <span className="wn-tag">Big update</span>
                  <time dateTime={r.date}>{day(r.date)}</time>
                </p>
                <h2>{r.title}</h2>
                <ul>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              </article>
              {r.patches.length > 0 && (
                <ol className="wn-patches">
                  {r.patches.map((p) => (
                    <li key={p.version}>
                      <p className="wn-meta">
                        <span className="wn-v">v{p.version}</span>
                        <time dateTime={p.date}>{day(p.date)}</time>
                      </p>
                      <p>{p.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};
