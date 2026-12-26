// Recommendations: a rule-based screen from /api/recommendations, one row per listing (ticker, name, price, swings). The ticker opens the Stock
// Deep-Dive; "Details" opens one plain-English line, the yearly range bar, the swing figures, up to 3 rule chips and up to 2 news links. Filters (region, type) work in the browser on one
// fetch. One disclaimer for the whole section. Loading, error and empty states are plain.
import { useId, useState } from 'react';
import { Pill } from '../../components/Pill';
import type { Recommendation } from '../../lib/apiTypes';
import '../../theme/watchlist.css';
import { shownPrice } from '../stock/stockMath';
import { TickerLink } from '../stock/TickerLink';
import { rangeMarker, safeHttpUrl } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { RadioGroup } from './RadioGroup';
import { betaText, countLabel, filterRecs, summaryLine, swingLabel, swingText } from './recView';
import type { RecTypeFilter } from './recView';
import { ruleLabel } from './ruleLabel';
import { useRecommendations } from './useRecommendations';
import type { RecRegion } from './useRecommendations';

const REGIONS = [
  { value: 'all', label: 'All' },
  { value: 'US', label: 'US' },
  { value: 'EU', label: 'EU' },
] as const;

const TYPES = [
  { value: 'all', label: 'All types' },
  { value: 'ETF', label: 'ETFs' },
  { value: 'Stock', label: 'Stocks' },
] as const;

const RecRow = ({ rec, open, onToggle }: { rec: Recommendation; open: boolean; onToggle: () => void }) => {
  const { convert, currency } = useCurrency();
  const panel = useId();
  // display currency when a rate exists, the item's own currency otherwise
  const money = (n: number | null) => (n === null ? <>&mdash;<span className="sr"> not available</span></> : shownPrice(n, rec.currency, currency, convert).text);
  const swing = swingLabel(rec.volatility);
  const marker = rangeMarker(rec.rangePosition);
  const range = rec.week52Low !== null && rec.week52High !== null ? [money(rec.week52Low), money(rec.week52High)] : null;
  const swings = swingText(rec.annualisedVolPct);
  const beta = betaText(rec.beta);
  const news = rec.news
    .flatMap((n) => {
      const href = safeHttpUrl(n.url);
      return href?.startsWith('https://') ? [{ ...n, href }] : [];
    })
    .slice(0, 2);
  const chips = rec.rules.slice(0, 3);

  return (
    <li className="rec-row">
      <div className="rec-line">
        <div className="rec-id">
          <TickerLink ticker={rec.symbol} />
          <span>{rec.name}</span>
        </div>
        <p className="rec-fig"><b>{money(rec.price)}</b><span>{[rec.kind, rec.region, swing].filter(Boolean).join(' · ')}</span></p>
        <button type="button" className="rec-btn" aria-expanded={open} aria-controls={panel} aria-label={`Details for ${rec.symbol}`} onClick={onToggle}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
      </div>

      <div id={panel} className={open ? 'dash-rec-more is-open' : 'dash-rec-more'}>
        <div className="dash-rec-more-in">
          <div className="dash-rec-body">
            <p>{summaryLine(rec)}</p>
            <div className="dash-range">
              <span className="dash-k">Yearly price range</span>
              {range ? (
                <>
                  <div className="dash-track" role="img" aria-label={`Yearly price range from ${range[0]} to ${range[1]}${marker === null ? '' : `, price at ${Math.round(marker)}% of the range`}`}>
                    {marker !== null && <i className="dash-marker" style={{ left: `${marker}%` }} />}
                  </div>
                  <div className="dash-range-ends" aria-hidden="true"><span>{range[0]}</span><span>{range[1]}</span></div>
                </>
              ) : (
                <span className="dash-muted">Not available</span>
              )}
            </div>
            {(swings || beta) && (
              <div className="dash-rec-facts">
                {swings && <p>{swings}</p>}
                {beta && <p>{beta.text} <span className="dash-muted">({beta.value})</span></p>}
              </div>
            )}
            {chips.length > 0 && <ul className="dash-chips" aria-label="Rules matched">{chips.map((r) => <li key={r} className="dash-chip" title={r}>{ruleLabel(r)}</li>)}</ul>}
            {news.length > 0 && (
              <ul className="dash-news" aria-label={`News about ${rec.symbol}`}>
                {news.map((n) => (
                  <li key={n.href}>
                    <a href={n.href} target="_blank" rel="noopener noreferrer">{n.headline}<span className="sr"> (opens in a new tab)</span></a>
                    <span className="dash-muted">{n.source}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </li>
  );
};

export const RecommendationsSection = () => {
  const [region, setRegion] = useState<RecRegion>('all');
  const [type, setType] = useState<RecTypeFilter>('all');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const { status, data, retry } = useRecommendations('all'); // one fetch; both filters work in the browser
  const asOf = data && Number.isFinite(Date.parse(data.asOf)) ? new Date(data.asOf).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null;
  const shown = data ? filterRecs(data.items, region, type) : [];
  const allOpen = shown.length > 0 && shown.every((r) => open.has(r.symbol));
  const toggle = (symbol: string) => setOpen((o) => { const n = new Set(o); if (!n.delete(symbol)) n.add(symbol); return n; });
  const toggleAll = () => setOpen((o) => { const n = new Set(o); for (const r of shown) { if (allOpen) n.delete(r.symbol); else n.add(r.symbol); } return n; });

  return (
    <section className="glass-card lg dash-card" aria-labelledby="recs-title">
      <h2 id="recs-title" className="dash-h">Recommendations</h2>
      <p className="dash-muted rec-intro">Well-known stocks and funds, described by simple rules. Not ranked, not financial advice.</p>
      <div className="dash-filters">
        <RadioGroup label="Region" value={region} options={REGIONS} onChange={setRegion} />
        <RadioGroup label="Type" value={type} options={TYPES} onChange={setType} />
      </div>

      {status === 'loading' && (
        <ul className="rec-list rec-skel" role="status" aria-busy="true" aria-label="Loading recommendations">
          {[0, 1, 2, 3].map((n) => <li key={n} className="rec-row" aria-hidden="true"><i className="dash-bone" /></li>)}
        </ul>
      )}
      {status === 'error' && (
        <div className="dash-empty">
          <p role="alert">Recommendations are unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={retry}>Try again</Pill>
        </div>
      )}
      {status === 'ready' && data && data.items.length === 0 && <p className="dash-empty-line">No recommendations right now.</p>}
      {status === 'ready' && data && data.items.length > 0 && (
        <>
          <div className="dash-recs-bar">
            <p className="dash-muted" role="status">{countLabel(shown.length, data.items.length)}</p>
            {shown.length > 0 && <Pill variant="ghost" size="compact" onClick={toggleAll}>{allOpen ? 'Collapse all' : 'Expand all'}</Pill>}
          </div>
          {shown.length === 0 ? (
            <p className="dash-empty-line">Nothing matches these filters. Try another region or type.</p>
          ) : (
            <ul className="rec-list">{shown.map((rec) => <RecRow key={rec.symbol} rec={rec} open={open.has(rec.symbol)} onToggle={() => toggle(rec.symbol)} />)}</ul>
          )}
          {asOf && <p className="dash-muted dash-asof">As of {asOf}</p>}
        </>
      )}
    </section>
  );
};
