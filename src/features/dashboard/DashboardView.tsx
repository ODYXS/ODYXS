// The dashboard screen. The data comes from usePortfolio (the real one, or the dev page's in-memory one), so nothing here talks to Supabase.
// Display currency and hidden amounts come from CurrencyProvider. A compact cockpit bar (title, how fresh the prices are, currency, hide amounts,
// add) over four tabs; the tab is in the address (?tab=), so it can be linked, and the last one is remembered when the visitor allows it.
// Up to 640px the bottom dock (components/Dock.tsx) replaces the tab bar, the top bar carries the eye, and a small switch leads to the watchlist.
import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/icons';
import { LiquidTabs } from '../../components/LiquidTabs';
import { Pill } from '../../components/Pill';
import { PrivacyEye } from '../../components/PrivacyEye';
import { Select } from '../../components/Select';
import { CURRENCIES } from '../../lib/currency';
import { summarise } from '../../lib/portfolio';
import { dashTab, readPrefs, useRemember } from '../../lib/prefs';
import type { DashTab } from '../../lib/prefs';
import '../../theme/dashboard.css';
import { BuyNextLine } from '../buynext/BuyNextLine';
import { MoneyCalendar } from '../overview/MoneyCalendar';
import { MonthWrap } from '../overview/MonthWrap';
import { CashDialog } from '../plan/CashDialog';
import { NextMoveCard } from '../plan/NextMoveCard';
import { PlanTab } from '../plan/PlanTab';
import { usePlanModel } from '../plan/usePlanModel';
import { useLivePrices, usePortfolio } from '../portfolio/PortfolioContext';
import { dailyPulse, planFocus, priceStatus } from './cockpitMath';
import { useCurrency } from './data/CurrencyContext';
import { useEvolution } from './data/usePortfolioHistory';
import { EvolutionCard } from './EvolutionCard';
import { lastMonthValues } from './evolutionMath';
import { HoldingsComposition } from './HoldingsComposition';
import { NoPositions, PositionsSection } from './PositionsSection';
import { RecommendationsSection } from './RecommendationsSection';
import { RiskCard } from './RiskCard';
import { SummaryTiles } from './SummaryTiles';
import { usePositionDialog } from './usePositionDialog';
import { WatchlistSection } from './WatchlistSection';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'holdings', label: 'Holdings' },
  { value: 'plan', label: 'My Plan' },
  { value: 'watchlist', label: 'Watchlist' },
] as const satisfies readonly { value: DashTab; label: string }[];

// phones: the dock's Holdings item holds both
const LISTS = [{ value: 'holdings', label: 'Holdings' }, { value: 'watchlist', label: 'Watchlist' }] as const;

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }));

export const DashboardView = () => {
  const { positions, watchlist, plan: stored, extras, quotes, quotesStatus, lastUpdated, refresh } = usePortfolio();
  useLivePrices();
  const { currency, setCurrency, rates, format } = useCurrency();
  const positionDialog = usePositionDialog();
  // with no rates only same-currency positions are valued; the rest are counted as excluded
  const summary = useMemo(() => summarise(positions.items, quotes, rates ?? {}, currency), [positions.items, quotes, rates, currency]);
  // the evolution data feeds both the evolution card and the net worth sparkline, so one history request serves both
  const evo = useEvolution(positions.items);
  const trend = useMemo(() => lastMonthValues(evo.series?.points ?? []), [evo.series]);
  const plan = usePlanModel({ stored, summary, quotes, positionsStatus: positions.status, quotesStatus });

  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab = useMemo(() => dashTab(asked, readPrefs().tab), [asked]);
  useRemember('tab', tab);
  const pickTab = (next: DashTab) => setParams((cur) => { cur.set('tab', next); cur.delete('focus'); return cur; }, { replace: true });
  // a panel mounts on its first visit and then stays, so folded lots and a running AI check survive a tab change
  const [visited, setVisited] = useState<ReadonlySet<DashTab>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  // numbers waiting from the calculator open My Plan, also after Google sign-in, which returns to /dashboard without the ?tab
  useEffect(() => { if (plan.handoff && !params.get('tab')) pickTab('plan'); }, []);

  const [cashOpener, setCashOpener] = useState<HTMLElement | null>(null); // the button that opened the cash dialog
  const add = (e: MouseEvent) => positionDialog.open({ opener: e.currentTarget as HTMLElement });
  const now = new Date(); // read on every render: the quotes poll renders at least once a minute
  const price = priceStatus(quotes, quotesStatus, now);
  const nothing = positions.status === 'ready' && positions.items.length === 0;
  const noMoney = nothing && stored.status !== 'loading' && !(stored.plan.cash > 0);

  const panel = (id: DashTab, content: ReactNode) => (
    <div role="tabpanel" id={`dash-panel-${id}`} aria-labelledby={`dash-tab-${id}`} className="dash-panel" hidden={id !== tab}>
      {visited.has(id) && content}
    </div>
  );

  return (
    <div className="dash dash-view">
      <section className="glass-card lg dash-card dash-cockpit" aria-labelledby="dash-title">
        <h1 id="dash-title" className="dash-cockpit-h">Your portfolio</h1>
        {(price || positions.status === 'error') && (
          <button type="button" className="live" data-state={price?.state} title={price?.at ? `Newest prices: ${new Date(price.at).toLocaleString()}` : undefined} onClick={refresh}>
            <i aria-hidden="true" />
            <span>{price?.label ?? 'Not updated'}</span>
            <span className="sr">, refresh</span>
            <Icon name="refresh" />
          </button>
        )}
        <div className="dash-cockpit-tools">
          <Select label="Display currency" value={currency} options={CURRENCY_OPTIONS} onValueChange={setCurrency} />
          <PrivacyEye className="eye-cockpit" />
          <Pill variant="primary" size="compact" onClick={add}><Icon name="plus" /><span>Add<span className="sr-phone"> position</span></span></Pill>
        </div>
      </section>

      <LiquidTabs
        kind="tab"
        label="Portfolio sections"
        className="dash-tabs"
        items={TABS.map((t) => ({ ...t, id: `dash-tab-${t.value}`, controls: `dash-panel-${t.value}` }))}
        value={tab}
        onChange={pickTab}
      />
      {(tab === 'holdings' || tab === 'watchlist') && <LiquidTabs kind="radio" label="Holdings or watchlist" className="dash-lists" items={LISTS} value={tab} onChange={pickTab} />}

      {panel('overview', (
        <>
          {positions.status === 'error' && <p className="dash-err" role="alert">{positions.error ?? 'Could not load your positions.'}</p>}
          {!noMoney && <SummaryTiles summary={summary} lastUpdated={lastUpdated} quotesStatus={quotesStatus} positionsStatus={positions.status} trend={trend} cash={stored} onEditCash={setCashOpener} pulse={dailyPulse(summary.rows, watchlist.items, quotes, now, format)} />}
          {nothing && (
            <NoPositions onAdd={add}>
              {noMoney && stored.status === 'ready' && <Pill variant="ghost" size="compact" onClick={(e) => setCashOpener(e.currentTarget as HTMLElement)}>+ Add cash</Pill>}
            </NoPositions>
          )}
          <MonthWrap now={now} model={plan} />
          <NextMoveCard model={plan} />
          {!nothing && (
            <>
              <EvolutionCard evo={evo} positionCount={positions.items.length} positionsStatus={positions.status} plan={plan.overlay} />
              <RiskCard rows={summary.rows} quotes={quotes} evo={evo} positionsStatus={positions.status} quotesStatus={quotesStatus} extras={extras} onSetType={positions.setAssetType} />
            </>
          )}
          <MoneyCalendar now={now} monthly={plan.input.monthly} />
        </>
      ))}
      {panel('holdings', nothing ? <NoPositions onAdd={add} /> : (
        <>
          <PositionsSection rows={summary.rows} quotes={quotes} status={positions.status} error={positions.error} extras={extras} onUpdate={positions.update} onRemove={positions.remove} />
          {positions.status !== 'error' && <HoldingsComposition rows={summary.rows} quotes={quotes} positionsStatus={positions.status} quotesStatus={quotesStatus} />}
        </>
      ))}
      {panel('plan', <PlanTab model={plan} rows={summary.rows} quotes={quotes} evo={evo} focus={planFocus(params.get('focus'))} />)}
      {panel('watchlist', (
        <>
          <BuyNextLine />
          <WatchlistSection items={watchlist.items} quotes={quotes} status={watchlist.status} error={watchlist.error} onAdd={watchlist.add} onRemove={watchlist.remove} />
          <RecommendationsSection />
        </>
      ))}

      {cashOpener && <CashDialog state={stored} display={currency} opener={cashOpener} onClose={() => setCashOpener(null)} />}
    </div>
  );
};
