// Markets tab of /brief as a view: global indices, macro gauges, S&P 500 sector ETFs and S&P 500 movers. Every block says when its figures
// are from, and says "Closed" when its market is not in session, so a last close is never read as today's. A missing figure reads "n/a".
// Gains and losses always carry an arrow and a sign (and the sector bars a side), never colour alone. Sparklines are decoration only.
// Every tile and row is one button: an index, a gauge or a sector opens the market sheet, a mover the stock sheet.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Pill } from '../../components/Pill';
import { Sparkline } from '../../components/charts/Sparkline';
import type { MarketFigure, MarketMover, MarketMovers, MarketsResponse } from '../../lib/apiTypes';
import { formatPct } from '../../lib/currency';
import { toneOf } from '../dashboard/dashboardMath';
import { formatDate } from '../legal/legalContent';
import { RadioGroup } from '../dashboard/RadioGroup';
import { Signed, SignedPct } from '../dashboard/Signed';
import { TickerLink } from '../stock/TickerLink';
import { amount, bpsText, GAUGES, vixLabel, YIELD } from './marketMath';
import { absoluteTime } from './newsletterMath';
import type { FeedStatus } from './useBrief';
import { useMarketSheet } from './useMarketSheet';
import '../../theme/markets.css';

const NA = <span className="dash-muted">n/a</span>;

const AsOf = ({ asOf, open }: { asOf: string | null; open: boolean }) =>
  asOf ? <span className="mk-asof">{open ? 'Open · as of ' : 'Closed · as of '}<time dateTime={asOf}>{absoluteTime(asOf)}</time></span> : null;

const Change = ({ label, value }: { label: string; value: number | null }) => (
  <span className="mk-change"><span className="dash-k">{label}</span>{value === null ? NA : <SignedPct value={value} />}</span>
);

// one block's time: its newest figure, open if any of them is still trading
const blockTime = (figures: readonly MarketFigure[]) => ({
  asOf: figures.reduce<string | null>((max, f) => (f.asOf && (!max || f.asOf > max) ? f.asOf : max), null),
  open: figures.some((f) => f.open),
});

const Card = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section className="glass-card lg dash-card" aria-labelledby={id}>
    <h2 id={id} className="bf-h">{title}</h2>
    {children}
  </section>
);

// named by its own text, so what it shows is also read out
const OpenMarket = ({ symbol, className, children }: { symbol: string; className: string; children: ReactNode }) => {
  const { open } = useMarketSheet();
  return (
    <button type="button" className={className} aria-haspopup="dialog" onClick={(e) => open(symbol, e.currentTarget)}>
      {children}<span className="sr"> Open details</span>
    </button>
  );
};

const Indices = ({ figures }: { figures: MarketFigure[] }) => (
  <Card id="mk-indices" title="Global indices">
    <ul className="mk-grid">
      {figures.map((f) => (
        <li key={f.symbol}><OpenMarket symbol={f.symbol} className="mk-tile">
          <span className="mk-name">{f.name}</span>
          <b className="mk-value">{f.value === null ? NA : amount(f.value)}</b>
          <Change label="1D" value={f.day} />
          <Change label="YTD" value={f.ytd} />
          {f.spark.length > 1 && (
            <div className="mk-spark" aria-hidden="true">
              <Sparkline data={f.spark} label="" tone={f.spark[f.spark.length - 1] >= f.spark[0] ? 'success' : 'danger'} height={36} area={false} interactive={false} />
            </div>
          )}
          <AsOf asOf={f.asOf} open={f.open} />
        </OpenMarket></li>
      ))}
    </ul>
    <p className="dash-muted mk-note">Price change. YTD is since the last close of the year before. Lines show about three months.</p>
  </Card>
);

const Gauges = ({ figures }: { figures: MarketFigure[] }) => (
  <Card id="mk-gauges" title="Macro gauges">
    <ul className="mk-grid">
      {figures.map((f) => {
        const gauge = GAUGES[f.symbol];
        const bps = f.change === null ? 0 : Math.round(f.change * 1000) / 10; // the yield is in percent
        return (
          <li key={f.symbol}><OpenMarket symbol={f.symbol} className="mk-tile">
            <span className="mk-name">{f.name}</span>
            <b className="mk-value">{f.value === null ? NA : gauge ? gauge.show(f.value) : amount(f.value)}</b>
            {/* under the value, never beside the name: a wrapped name pushed this tile's value off its neighbours' line */}
            {gauge && <small className="mk-unit dash-muted">{gauge.unit}</small>}
            {f.symbol === YIELD ? (
              <span className="mk-change"><span className="dash-k">1D</span>{f.change === null ? NA : <Signed tone={toneOf(bps, 1)}>{bpsText(bps)}</Signed>}</span>
            ) : <Change label="1D" value={f.day} />}
            {f.symbol === '^VIX' && f.value !== null && <span className="bf-tag">{vixLabel(f.value)}</span>}
            <AsOf asOf={f.asOf} open={f.open} />
          </OpenMarket></li>
        );
      })}
    </ul>
    <p className="dash-muted mk-note">VIX label: calm under 20, elevated from 20 to under 30, high from 30.</p>
  </Card>
);

const PERIODS = [{ value: 'day', label: '1D' }, { value: 'month', label: '1M' }] as const;

const Sectors = ({ figures }: { figures: MarketFigure[] }) => {
  const [period, setPeriod] = useState<'day' | 'month'>('day');
  const max = Math.max(...figures.map((f) => Math.abs(f[period] ?? 0)));
  const sorted = [...figures].sort((a, b) => (b[period] ?? -Infinity) - (a[period] ?? -Infinity));
  const time = blockTime(figures);
  return (
    <Card id="mk-sectors" title="S&P 500 sectors">
      <RadioGroup label="Sector change period" value={period} options={PERIODS} onChange={setPeriod} />
      <ul className="mk-sectors" aria-label={`Sector price change, ${period === 'day' ? 'one day' : 'one month'}, highest first`}>
        {sorted.map((f) => {
          const value = f[period];
          return (
            <li key={f.symbol}><OpenMarket symbol={f.symbol} className="mk-row">
              <span className="mk-sector">{f.name}</span>
              <span className="mk-tick">{f.symbol}</span>
              <span className="mk-bar" aria-hidden="true">
                {value !== null && max > 0 && <i className={toneOf(value)} style={{ transform: `scaleX(${Math.abs(value) / max})` }} />}
              </span>
              <span className="mk-num">{value === null ? NA : <SignedPct value={value} />}</span>
            </OpenMarket></li>
          );
        })}
      </ul>
      <p className="dash-muted mk-note">Price change of the eleven SPDR sector ETFs. <AsOf {...time} /></p>
    </Card>
  );
};

const MoverList = ({ title, rows }: { title: string; rows: MarketMover[] }) => (
  <div>
    <h3 className="dash-k">{title}</h3>
    {rows.length === 0 ? <p className="dash-empty-line">None in this session.</p> : (
      <ol className="mk-movers">
        {rows.map((m) => (
          <li key={m.symbol}>
            <TickerLink ticker={m.symbol} className="mk-row" label={`${m.symbol}${m.name ? `, ${m.name}` : ''}, $${amount(m.price)}, ${formatPct(m.day)} on the day, open details`}>
              <span className="mk-tick">{m.symbol}</span>
              <span className="mk-company dash-muted">{m.name}</span>
              <span className="mk-num">${amount(m.price)}</span>
              <span className="mk-num"><SignedPct value={m.day} /></span>
            </TickerLink>
          </li>
        ))}
      </ol>
    )}
  </div>
);

const Movers = ({ movers, onRetry }: { movers: MarketMovers | null; onRetry: () => void }) => (
  <Card id="mk-movers" title="S&P 500 movers">
    {movers ? (
      <>
        <div className="mk-cols">
          <MoverList title="Top gainers" rows={movers.gainers} />
          <MoverList title="Top losers" rows={movers.losers} />
        </div>
        <p className="dash-muted mk-note">
          One-day price change over {movers.priced} of the {movers.total} S&amp;P 500 stocks (list from Wikipedia, {formatDate(movers.listDate)}). <AsOf asOf={movers.asOf} open={movers.open} />
        </p>
      </>
    ) : (
      <div className="dash-empty">
        <p>Movers are n/a right now.</p>
        <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
      </div>
    )}
  </Card>
);

export const MarketsView = ({ status, data, onRetry }: { status: FeedStatus; data: MarketsResponse | null; onRetry: () => void }) => {
  if (status === 'loading') {
    return (
      <section className="glass-card lg dash-card" role="status" aria-busy="true" aria-label="Loading the markets">
        <div className="bf-skel bf-skel-sum"><i /><i /><i /><i /></div>
      </section>
    );
  }
  if (status === 'error' || !data) {
    return (
      <section className="glass-card lg dash-card">
        <div className="dash-empty">
          <p role="alert">The markets overview is unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
        </div>
      </section>
    );
  }
  return (
    <div className="bf mk">
      <Indices figures={data.indices} />
      <Gauges figures={data.gauges} />
      <Sectors figures={data.sectors} />
      <Movers movers={data.movers} onRetry={onRetry} />
      <p className="dash-muted bf-end">Source: Yahoo Finance, an unofficial feed; quotes can be delayed. Informational, not financial advice.</p>
    </div>
  );
};
