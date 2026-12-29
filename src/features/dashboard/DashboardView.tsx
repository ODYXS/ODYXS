// The dashboard screen. The data comes from usePortfolio (the real one, or the dev page's in-memory one), so nothing here talks to Supabase.
// Display currency and hidden amounts come from CurrencyProvider. The controls for them, and for adding and
// refreshing, are in the floating toolbar (features/dock). Here: four tabs; the tab is in the address (?tab=), so it can be linked, and the last one is remembered when the visitor allows it.
// Phones: My Plan is reached from the bottom row (components/Dock.tsx) alone, so the tab bar holds the other three and is away on the Plan view.
import { useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { LiquidTabs } from '../../components/LiquidTabs';
import { Pill } from '../../components/Pill';
import { usePhone } from '../../components/usePhone';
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
import { dailyPulse, planFocus } from './cockpitMath';
import { useCurrency } from './data/CurrencyContext';
import { useEvolution } from './data/usePortfolioHistory';
import { EvolutionCard } from './EvolutionCard';
import { lastMonthValues } from './evolutionMath';
import { HoldingsComposition } from './HoldingsComposition';
import { NoPositions, PositionsSection } from './PositionsSection';
import { RecommendationsSection } from './RecommendationsSection';
import { RiskCard } from './RiskCard';
import { CashChip, SummaryTiles } from './SummaryTiles';
import { usePositionDialog } from './usePositionDialog';
import { WatchlistSection } from './WatchlistSection';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'holdings', label: 'Holdings' },
  { value: 'plan', label: 'My Plan' },
  { value: 'watchlist', label: 'Watchlist' },
] as const satisfies readonly { value: DashTab; label: string }[];


export const DashboardView = () => {
  const { positions, watchlist, plan: stored, extras, quotes, quotesStatus, lastUpdated } = usePortfolio();
  useLivePrices();
  const { currency, rates, format } = useCurrency();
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
  const [payDay, setPayDay] = useState(() => readPrefs().payDay ?? 31); // chosen in the chart, read by the calendar too
  useRemember('payDay', payDay);
  const phone = usePhone();
  const soloPlan = phone && tab === 'plan';
  const tabs = phone ? TABS.filter((t) => t.value !== 'plan') : TABS;
  const pickTab = (next: DashTab) => setParams((cur) => { cur.set('tab', next); cur.delete('focus'); return cur; }, { replace: true });
  // a panel mounts on its first visit and then stays, so folded lots and a running AI check survive a tab change
  const [visited, setVisited] = useState<ReadonlySet<DashTab>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));
  // cards rise on the first page of the visit (arriving by a link, the page transition already does it); from the first tab switch the
  // shown panel fades in instead (theme/transitions.css), never both
  const landed = useLocation().key === 'default';
  const [direct] = useState(landed); // picking a tab changes the location key
  const [firstTab] = useState(tab);
  const [switched, setSwitched] = useState(false);
  if (!switched && tab !== firstTab) setSwitched(true);
  const [cashOpener, setCashOpener] = useState<HTMLElement | null>(null); // the button that opened the cash dialog
  const add = (e: MouseEvent) => positionDialog.open({ opener: e.currentTarget as HTMLElement });
  const now = new Date(); // read on every render: the quotes poll renders at least once a minute
  const nothing = positions.status === 'ready' && positions.items.length === 0;
  const noMoney = nothing && stored.status !== 'loading' && !(stored.plan.cash > 0);
  const cashChip = <CashChip cash={stored} onEditCash={setCashOpener} />;

  const panel = (id: DashTab, content: ReactNode) => {
    const untabbed = phone && id === 'plan'; // no tab to be the panel of
    return (
      <div role={untabbed ? 'region' : 'tabpanel'} id={`dash-panel-${id}`} aria-label={untabbed ? 'Plan' : undefined} aria-labelledby={untabbed ? undefined : `dash-tab-${id}`} className="dash-panel" hidden={id !== tab} data-enter={switched || undefined}>
        {visited.has(id) && content}
      </div>
    );
  };

  return (
    <div className="dash dash-view" data-enter={(direct && !switched) || undefined}>
      <h1 className="sr">Your portfolio</h1>
      {!soloPlan && (
        <LiquidTabs
          kind="tab"
          label="Portfolio sections"
          className="dash-tabs"
          items={tabs.map((t) => ({ ...t, id: `dash-tab-${t.value}`, controls: `dash-panel-${t.value}` }))}
          value={tab}
          onChange={pickTab}
        />
      )}

      {panel('overview', (
        <>
          {positions.status === 'error' && <p className="dash-err" role="alert">{positions.error ?? 'Could not load your positions.'}</p>}
          {!noMoney && <SummaryTiles summary={summary} lastUpdated={lastUpdated} quotesStatus={quotesStatus} positionsStatus={positions.status} trend={trend} cash={stored} onEditCash={setCashOpener} pulse={dailyPulse(summary.rows, watchlist.items, quotes, now, format)} />}
          {nothing && (
            <NoPositions onAdd={add}>
              {noMoney && stored.status === 'ready' && <Pill variant="ghost" size="compact" onClick={(e) => setCashOpener(e.currentTarget as HTMLElement)}>Update cash</Pill>}
            </NoPositions>
          )}
          <MonthWrap now={now} model={plan} />
          <NextMoveCard model={plan} />
          {!nothing && (
            <>
              <EvolutionCard evo={evo} rows={summary.rows} positionCount={positions.items.length} positionsStatus={positions.status} plan={plan.loading || plan.status === 'error' ? undefined : plan.overlay} day={payDay} onDay={setPayDay} />
              <RiskCard rows={summary.rows} quotes={quotes} evo={evo} positionsStatus={positions.status} quotesStatus={quotesStatus} extras={extras} onSetType={positions.setAssetType} />
            </>
          )}
          <MoneyCalendar now={now} monthly={plan.input.monthly} payDay={payDay} />
        </>
      ))}
      {panel('holdings', nothing ? <NoPositions onAdd={add}>{cashChip}</NoPositions> : (
        <>
          <PositionsSection rows={summary.rows} quotes={quotes} status={positions.status} error={positions.error} extras={extras} onUpdate={positions.update} onRemove={positions.remove} cash={cashChip} />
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
