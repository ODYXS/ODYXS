// Brief tab view, made to be read in two minutes: the takeaways under one attribution pill, the stories that touch the user's tickers
// (signed in), the stories by theme with their sources, the raw list folded under them, then the Ask AI answers and one short line. A quiet
// day is one calm card. A 'direct' brief is the bot's Markdown. Refresh and Ask AI go up into the page header (NewsletterView).
// Feed, bot and AI text is rendered as text nodes only. The loading skeletons have fixed heights so nothing jumps.
import { useContext, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import type { Brief, BriefStory } from '../../lib/apiTypes';
import { safeHttpUrl } from '../dashboard/dashboardMath';
import { TickerLink } from '../stock/TickerLink';
import { AskInfo, AskPreview } from './AskPreview';
import { BriefMarkdown } from './BriefMarkdown';
import { attribution, bottomLine, clockTime, GROUPS, matchStories } from './briefMath';
import type { Holding, Match } from './briefMath';
import { ExpandingSearch } from './ExpandingSearch';
import { reducedMotion } from './morph';
import { absoluteTime, relativeTime } from './newsletterMath';
import { HeaderSlot } from './NewsletterView';
import { useAsk } from './useAsk';
import type { FeedStatus } from './useBrief';

// the signed-in user's tickers; absent for a visitor
export type Mine = { status: FeedStatus; holdings: readonly Holding[] };

type BriefViewProps = {
  status: FeedStatus;
  data: Brief | null;
  onRefresh: () => void;
  mine?: Mine;
  owner?: ReactNode; // the owner's Post and Delete controls, shown whatever the brief status
  earnings?: ReactNode; // the next results of the user's tickers, shown on a quiet day only
  lastBriefAt?: string; // when the last ODYXS brief came out, when it is not the one on screen
  now?: number;
};

const Source = ({ name, url }: { name: string; url: string }) => {
  const href = safeHttpUrl(url);
  return (
    <li>
      {href ? (
        <a className="bf-chip" href={href} target="_blank" rel="noopener noreferrer">{name}<span className="sr"> (opens in a new tab)</span></a>
      ) : <span className="bf-chip">{name}</span>}
    </li>
  );
};

const Story = ({ story, id, rules }: { story: BriefStory; id: string; rules: boolean }) => (
  <li id={id} className="bf-story">
    <h3 className="bf-title">{story.headline}</h3>
    {story.what && <p>{!rules && <b>What happened. </b>}{story.what}</p>}
    {/* in rules mode the text says itself that it is general context, not an analysis of this story */}
    {story.why && <p className={rules ? 'dash-muted' : undefined}>{!rules && <b>Why it matters. </b>}{story.why}</p>}
    {story.tickers.length > 0 && (
      <ul className="bf-chips" aria-label="Tickers">
        {story.tickers.map((t) => <li key={t}><TickerLink ticker={t} /></li>)}
      </ul>
    )}
    {story.sources.length > 0 && (
      <ul className="bf-chips bf-src" aria-label="Sources">
        {story.sources.map((s, n) => <Source key={n} {...s} />)}
      </ul>
    )}
  </li>
);

const MineStrip = ({ mine, matches }: { mine: Mine; matches: Match[] }) => (
  <section className="glass-card lg dash-card bf-mine" aria-labelledby="bf-mine-title">
    <h2 id="bf-mine-title" className="bf-h">Affecting your portfolio &amp; watchlist</h2>
    {mine.status === 'loading' ? <i className="dash-bone" role="status" aria-label="Loading your tickers" />
      : mine.status === 'error' ? <p className="dash-empty-line">Your tickers could not be loaded.</p>
      : mine.holdings.length === 0 ? <p className="dash-empty-line">Add positions or watchlist tickers on the <Link to="/dashboard" viewTransition>dashboard</Link> to see what concerns you.</p>
      : matches.length === 0 ? <p className="dash-empty-line">None of today&apos;s stories mentions your tickers.</p>
      : (
        <ul className="bf-matches">
          {matches.map(({ story, index, tickers }) => (
            <li key={story.id}>
              {tickers.map((t) => <TickerLink key={t} ticker={t} />)}
              <Link to={`#bf-s-${index}`}>{story.headline}</Link>
            </li>
          ))}
        </ul>
      )}
  </section>
);

const RawSources = ({ raw, now }: { raw: Brief['raw']; now: number }) => (
  <details className="bf-raw">
    <summary>Raw sources ({raw.length})</summary>
    <ul>
      {raw.map((r, n) => {
        const href = safeHttpUrl(r.url);
        return (
          <li key={n}>
            {href ? <a href={href} target="_blank" rel="noopener noreferrer">{r.title}<span className="sr"> (opens in a new tab)</span></a> : <span>{r.title}</span>}
            <span className="dash-muted">{r.source} · {relativeTime(r.publishedAt, now)}</span>
          </li>
        );
      })}
    </ul>
  </details>
);

const Skeleton = () => (
  <section className="glass-card lg dash-card" aria-hidden="true">
    <ul className="bf-stories">
      {[0, 1, 2, 3].map((n) => <li key={n} className="bf-story bf-skel bf-skel-story"><i /><i /><i /></li>)}
    </ul>
    <div className="bf-skel bf-skel-src"><i /></div>
  </section>
);

export const BriefView = ({ status, data, onRefresh, mine, owner, earnings, lastBriefAt, now = Date.now() }: BriefViewProps) => {
  const stories = data?.stories ?? [];
  const ready = status === 'ready' && data !== null;
  const direct = ready && data.mode === 'direct';
  const quiet = ready && !direct && stories.length === 0;
  const matches = useMemo(() => matchStories(data?.stories ?? [], mine?.holdings ?? []), [data, mine]);
  const ai = useAsk(mine?.holdings.map((h) => h.ticker) ?? []);
  const asked = useSearchParams()[0].get('ask') ?? '';
  const answers = useRef<HTMLElement>(null);
  const slot = useContext(HeaderSlot);
  const updated = data ? clockTime(data.generatedAt) : '';
  // a quiet ODYXS brief is itself the last one; the news feed fallback is not
  const last = data?.mode === 'editorial' ? data.generatedAt : lastBriefAt;

  // the answer cards sit below the stories: bring them into view once a question is taken
  const onAsk = (question: string) => {
    const sent = ai.ask(question);
    if (sent) requestAnimationFrame(() => answers.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }));
    return sent;
  };

  const actions = (
    <>
      <Pill variant="ghost" size="compact" className="nl-icon" aria-label="Refresh" disabled={status === 'loading'} onClick={onRefresh}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" /></svg>
      </Pill>
      <AskInfo />
      <ExpandingSearch className="nl-ask" onAsk={onAsk} prefill={asked} />
    </>
  );

  return (
    <div className="bf">
      {slot === undefined ? <div className="nl-actions">{actions}</div> : slot && createPortal(actions, slot)}
      <section className="glass-card lg dash-card" aria-labelledby="bf-sum-title">
        <h2 id="bf-sum-title" className={quiet ? 'dash-h' : 'sr'}>{quiet ? 'A quiet day' : 'Today\u2019s brief'}</h2>
        {(ready || owner) && (
          <div className="bf-top">
            {ready && (
              <p className="bf-by">
                <span className={direct ? 'bf-pill is-plain' : 'bf-pill'}>{attribution(data)}</span>
                {updated && <span className="dash-muted">Updated <time dateTime={data.generatedAt}>{updated}</time></span>}
              </p>
            )}
            {owner}
          </div>
        )}
        {status === 'loading' && <div className="bf-skel bf-skel-sum" role="status" aria-busy="true" aria-label="Loading today's brief"><i /><i /><i /><i /></div>}
        {status === 'error' && (
          <div className="dash-empty">
            <p role="alert">Today&apos;s brief is unavailable right now.</p>
            <Pill variant="ghost" size="compact" onClick={onRefresh}>Try again</Pill>
          </div>
        )}
        {ready && data.takeaways.length > 0 && <ul className="bf-take">{data.takeaways.map((t, n) => <li key={n}>{t}</li>)}</ul>}
        {direct && <BriefMarkdown source={data.direct ?? ''} />}
        {quiet && (
          <>
            {data.takeaways.length === 0 && <p>Nothing from the last 24 hours needs your attention.</p>}
            {earnings}
            {last && (
              <p className="dash-muted nl-notes">
                Last ODYXS brief: <time dateTime={last}>{relativeTime(last, now)}</time> · {absoluteTime(last)}
              </p>
            )}
            {data.raw.length > 0 && <RawSources raw={data.raw} now={now} />}
          </>
        )}
      </section>

      {status === 'loading' && <Skeleton />}
      {ready && mine && stories.length > 0 && <MineStrip mine={mine} matches={matches} />}
      {ready && stories.length > 0 && (
        <section className="glass-card lg dash-card" aria-label="Stories">
          {GROUPS.map(([group, label]) => {
            const found = stories.map((story, index) => ({ story, index })).filter((s) => s.story.group === group);
            if (found.length === 0) return null;
            return (
              <div key={group} className="bf-group">
                <h2 className="bf-h">{label}</h2>
                <ul className="bf-stories">
                  {found.map(({ story, index }) => <Story key={story.id} story={story} id={`bf-s-${index}`} rules={data.mode === 'rules'} />)}
                </ul>
              </div>
            );
          })}
          {data.raw.length > 0 && <RawSources raw={data.raw} now={now} />}
        </section>
      )}

      {/* mounted only after loading (or once something was asked), so it is never pushed down by the stories */}
      {(status !== 'loading' || ai.openId !== null) && (
        <section ref={answers} className="glass-card lg dash-card bf-ask" aria-label="Ask AI answers">
          <AskPreview entries={ai.entries} openId={ai.openId} onToggle={ai.toggle} onRetry={ai.retry} />
        </section>
      )}
      <p className="dash-muted bf-end">{bottomLine(ready ? data.mode : undefined)}</p>
    </div>
  );
};
