// /brief (alias /newsletter): wires the real data hooks into the views. Public page; the user's tickers come from the
// shared portfolio, which is empty (and asks for nothing) signed out. No live prices here, so no quotes poll.
import { useMemo, useState } from 'react';
import { isAuthConfigured } from '../../lib/supabase';
import { useAuth } from '../auth/useAuth';
import { useCompanyInfo, useNames } from '../dashboard/data/useNames';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { BriefView } from './BriefView';
import type { Mine } from './BriefView';
import { isOwner } from './grokData';
import { useGrokBriefs } from './useGrokBriefs';
import { OwnerTools } from './OwnerTools';
import { QuietEarnings } from './QuietDay';
import { EarningsView } from './EarningsView';
import { earningsTickers, windowRange } from './newsletterMath';
import type { EarningsWindow } from './newsletterMath';
import { MarketsView } from './MarketsView';
import { NewsletterView } from './NewsletterView';
import { useBrief } from './useBrief';
import { useEarnings } from './useEarnings';
import type { EarningsScope } from './useEarnings';
import { useMarkets } from './useMarkets';

const MAX_SYMBOLS = 40; // keeps the request URL short; the calendar is a filter, not an export

const BriefTab = () => {
  const { status, data, refresh, show } = useBrief();
  const { status: auth, user } = useAuth();
  const { briefs, failed, publish, remove } = useGrokBriefs();
  const { signedIn, positions, watchlist } = usePortfolio();
  const tickers = useMemo(() => [...new Set([...positions.items, ...watchlist.items].map((i) => i.ticker.toUpperCase()))].sort(), [positions.items, watchlist.items]);
  const names = useNames(tickers);
  const rows = [positions.status, watchlist.status];
  const rowsStatus = rows.includes('error') ? 'error' : rows.includes('loading') ? 'loading' : 'ready';
  const mine = useMemo<Mine | undefined>(
    () => (signedIn ? { status: rowsStatus, holdings: tickers.map((ticker) => ({ ticker, name: names[ticker] })) } : undefined),
    [signedIn, rowsStatus, tickers, names],
  );
  // the owner controls need Supabase and the owner's sign-in; the database policy is the real guard
  const owner = isAuthConfigured && auth === 'signed-in' && isOwner(user?.email) ? (
    <OwnerTools latest={briefs[0]} failed={failed}
      onPublish={async (payload) => {
        const result = await publish(payload);
        if (result.ok) show(result.brief);
        return result;
      }}
      onDelete={async (id) => {
        const result = await remove(id);
        if (result.ok) refresh();
        return result;
      }} />
  ) : undefined;
  return (
    <BriefView status={status} data={data} onRefresh={refresh} mine={mine} owner={owner} lastBriefAt={briefs[0]?.created_at}
      earnings={<QuietEarnings signedIn={signedIn} ready={rowsStatus !== 'loading'} tickers={tickers} />} />
  );
};

const EarningsTab = () => {
  const { signedIn, positions, watchlist, buyNext } = usePortfolio();
  const [pref, setPref] = useState<EarningsScope | null>(null); // null = not chosen yet: follow the default
  const [win, setWin] = useState<EarningsWindow>('two-weeks');

  const { us } = useMemo(() => earningsTickers([...positions.items, ...watchlist.items, ...buyNext.items].map((i) => i.ticker)), [positions.items, watchlist.items, buyNext.items]);
  const canFilterMine = signedIn && us.length > 0;
  const scope: EarningsScope = canFilterMine && pref !== 'market' ? 'mine' : 'market';
  const symbols = useMemo(() => us.slice(0, MAX_SYMBOLS), [us]);
  const { from, to } = useMemo(() => windowRange(win), [win]);
  const ready = [positions, watchlist, buyNext].every((l) => l.status !== 'loading'); // know the tickers before the first request
  const { status, data, retry } = useEarnings({ scope, symbols, from, to, enabled: ready });
  const mine = useMemo(() => new Set(us), [us]);
  const [visible, setVisible] = useState<string[]>([]); // tickers on screen: names, sectors and countries are asked only for these
  const { names, sectors, countries, currencies, pending } = useCompanyInfo(visible);

  return (
    <EarningsView status={status} data={data} scope={scope} onScope={setPref} canFilterMine={canFilterMine} signedIn={signedIn} win={win} onWin={setWin} mine={mine} onRetry={retry}
      names={names} sectors={sectors} countries={countries} currencies={currencies} pending={pending} onVisible={setVisible} />
  );
};

const MarketsTab = () => {
  const { status, data, retry } = useMarkets();
  return <MarketsView status={status} data={data} onRetry={retry} />;
};

export const NewsletterPage = () => <NewsletterView brief={<BriefTab />} earnings={<EarningsTab />} markets={<MarketsTab />} />;
