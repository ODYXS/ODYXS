// Brief tab view, made to be scanned: a 30-second recap under one attribution pill, the stories that touch the user's tickers (signed in),
// one card per story (topic and tickers, headline, summary, why it can matter, one source chip per site), the raw list folded under them and one
// short line.
// A quiet day is one calm card.
// A 'direct' brief (the bot's text as written) is read into the same cards without AI (directMath.ts), the whole text folded under them; a text
// that cannot be read that way is shown as Markdown. A brief older than 24 h says its date. Refresh goes up into the page header (NewsletterView).
// Feed, bot and AI text is rendered as text nodes only. The loading skeletons have fixed heights so nothing jumps.
import { useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import type { Brief, BriefStory } from '../../lib/apiTypes';
import { safeHttpUrl } from '../dashboard/dashboardMath';
import { TickerLink } from '../stock/TickerLink';
import { BriefMarkdown } from './BriefMarkdown';
import { attribution, bottomLine, clockTime, matchStories, recap, topic } from './briefMath';
import type { Holding, Match } from './briefMath';
import { directStories, recapOrder } from './directMath';
import type { DirectStory } from './directMath';
import { absoluteTime, relativeTime } from './newsletterMath';
import { HeaderSlot } from './NewsletterView';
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

// One chip per site, the first one kept: a story can cite the same site twice. A source with no usable address goes by its name.
const siteOf = ({ name, url }: BriefStory['sources'][number]) => {
  const href = safeHttpUrl(url);
  return href ? new URL(href).hostname.replace(/^www\./, '') : name;
};
const perSite = (sources: BriefStory['sources']) => sources.filter((s, i) => sources.findIndex((x) => siteOf(x) === siteOf(s)) === i);

// strip: a direct brief says whether its own sentence is something to watch
type Card = BriefStory & { strip?: DirectStory['strip'] };

const Story = ({ story, id, rules }: { story: Card; id: string; rules: boolean }) => (
  <li id={id} className="bf-story">
    <ul className="bf-chips bf-meta" aria-label="Topic and tickers">
      <li><span className="bf-tag">{topic(story.group)}</span></li>
      {story.tickers.map((t) => <li key={t}><TickerLink ticker={t} /></li>)}
    </ul>
    <h3 className="bf-title">{story.headline}</h3>
    {story.what && <p>{story.what}</p>}
    {/* in rules mode the text says itself that it is general context, not an analysis of this story */}
    {story.why && (rules ? <p className="dash-muted">{story.why}</p> : <p className="bf-why"><b>{story.strip ?? 'Impact'}:</b> {story.why}</p>)}
    {story.sources.length > 0 && (
      <ul className="bf-chips bf-src" aria-label="Sources">
        {perSite(story.sources).map((s, n) => <Source key={n} {...s} />)}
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
      : matches.length === 0 ? <p className="dash-empty-line">None of these stories mentions your tickers.</p>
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
      {[0, 1, 2, 3].map((n) => <li key={n} className="bf-story bf-skel bf-skel-story"><i /><i /><i /><i /></li>)}
    </ul>
    <div className="bf-skel bf-skel-src"><i /></div>
  </section>
);

export const BriefView = ({ status, data, onRefresh, mine, owner, earnings, lastBriefAt, now = Date.now() }: BriefViewProps) => {
  const cards = useMemo(() => (data?.mode === 'direct' ? directStories(data.direct ?? '') : []), [data]);
  const ready = status === 'ready' && data !== null;
  const direct = ready && data.mode === 'direct';
  const stories: readonly Card[] = direct ? cards : data?.stories ?? [];
  const asWritten = direct && cards.length === 0;
  const quiet = ready && !direct && stories.length === 0;
  const old = ready && now - Date.parse(data.generatedAt) > 24 * 3_600_000; // the server's holiday fallback: never passed off as today's
  const points = ready ? recap(direct ? recapOrder(cards) : data.stories, data.mode) : [];
  const day = old ? 'Latest brief' : 'Today\u2019s brief';
  const matches = useMemo(() => matchStories(data?.mode === 'direct' ? cards : data?.stories ?? [], mine?.holdings ?? []), [data, cards, mine]);
  const slot = useContext(HeaderSlot);
  const updated = data ? clockTime(data.generatedAt) : '';
  // a quiet ODYXS brief is itself the last one; the news feed fallback is not
  const last = data?.mode === 'editorial' ? data.generatedAt : lastBriefAt;

  const actions = (
    <Pill variant="ghost" size="compact" className="nl-icon" aria-label="Refresh" disabled={status === 'loading'} onClick={onRefresh}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" /></svg>
    </Pill>
  );

  return (
    <div className="bf">
      {slot === undefined ? <div className="nl-actions">{actions}</div> : slot && createPortal(actions, slot)}
      <section className="glass-card lg dash-card" aria-labelledby="bf-sum-title">
        <h2 id="bf-sum-title" className={quiet ? 'dash-h' : points.length ? 'bf-h' : 'sr'}>{quiet ? 'A quiet day' : !points.length ? day : old ? `${day}: 30-second recap` : '30-second recap'}</h2>
        {(ready || owner) && (
          <div className="bf-top">
            {ready && (
              <p className="bf-by">
                <span className={direct ? 'bf-pill is-plain' : 'bf-pill'}>{attribution(data)}</span>
                {old ? <span className="dash-muted">From <time dateTime={data.generatedAt}>{absoluteTime(data.generatedAt)}</time>, not from the last 24 hours</span>
                  : updated && <span className="dash-muted">Updated <time dateTime={data.generatedAt}>{updated}</time></span>}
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
        {points.length > 0 && <ul className="bf-take">{points.map((p) => <li key={p.id}><b>{p.lead}:</b> {p.text}</li>)}</ul>}
        {asWritten && <BriefMarkdown source={data.direct ?? ''} />}
        {quiet && (
          <>
            {data.takeaways.length === 0 ? <p>Nothing from the last 24 hours needs your attention.</p>
              : <ul className="bf-take">{data.takeaways.map((t, n) => <li key={n}>{t}</li>)}</ul>}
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
          <ul className="bf-stories">
            {stories.map((story, index) => <Story key={story.id} story={story} id={`bf-s-${index}`} rules={data.mode === 'rules'} />)}
          </ul>
          {data.raw.length > 0 && <RawSources raw={data.raw} now={now} />}
          {direct && (
            <details className="bf-raw">
              <summary>Read the full brief</summary>
              <BriefMarkdown source={data.direct ?? ''} />
            </details>
          )}
        </section>
      )}

      <p className="dash-muted bf-end">{bottomLine(ready ? data.mode : undefined, direct && !asWritten)}</p>
    </div>
  );
};
