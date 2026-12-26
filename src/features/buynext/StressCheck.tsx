// The optional AI part of one idea: reasons for, reasons against and a verdict line, only when the user presses the button. The figures above it never
// wait for it. AI text is rendered as text nodes only.
import { useEffect, useRef, useState } from 'react';
import { Pill } from '../../components/Pill';
import { supabase } from '../../lib/supabase';
import { localToday } from '../dashboard/dashboardMath';
import { Spin } from '../dashboard/MarketHint';
import { PROVIDER_LABEL } from '../newsletter/askAi';
import { askStressTest, loadFacts, stressBody } from './stressTest';
import type { Idea, StressResult } from './stressTest';

const token = async () => (await supabase?.auth.getSession())?.data.session?.access_token ?? null;

const Reasons = ({ title, items }: { title: string; items: string[] }) => (
  <div>
    <h4 className="dash-k">{title}</h4>
    <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>
  </div>
);

export const StressCheck = ({ idea }: { idea: Idea }) => {
  const [result, setResult] = useState<StressResult | null>(null);
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const check = async () => {
    if (busy) return;
    const { signal } = (ctrl.current = new AbortController());
    setBusy(true);
    setResult(null);
    const jwt = await token().catch(() => null); // signed out: nothing to look up
    const facts = jwt ? await loadFacts(idea.ticker, localToday(), signal) : { metrics: { changePct1y: null, from52High: null, pe: null, volatility: null, daysToEarnings: null }, briefHeadlines: [] };
    const next = await askStressTest(stressBody(idea, facts), async () => jwt, signal);
    if (signal.aborted) return;
    setBusy(false);
    setResult(next);
  };

  const answer = result?.ok ? result.answer : null;
  const failure = result && !result.ok ? result : null;
  return (
    <div className="bn-check" aria-busy={busy}>
      <div className="bn-check-go">
        <Pill size="compact" onClick={() => void check()} disabled={busy || failure?.retry === false}>{busy ? <><Spin />Checking</> : answer ? 'Check again' : 'Check this idea'}</Pill>
        {!answer && !failure && <p className="dash-note-sm">Sends the ticker, percentages and scores to an AI. Never your amounts.</p>}
      </div>
      <div role="status">
        {failure && <p className="dash-muted">{failure.message}</p>}
        {answer && (
          <div className="bn-answer">
            <div className="bn-sides">
              <Reasons title="Why it could be a good idea" items={answer.good} />
              <Reasons title="Why it could be a bad idea" items={answer.bad} />
            </div>
            <p className="bn-verdict">{answer.verdict}</p>
            <p className="dash-note-sm">{PROVIDER_LABEL[answer.provider]}. {answer.disclaimer}</p>
          </div>
        )}
      </div>
    </div>
  );
};
