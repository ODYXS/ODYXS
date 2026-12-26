// Dev-only /dev/newsletter: the real views over hand-written FAKE data, with a switch for the four brief modes, a quiet day and the other states,
// a signed-in switch for the portfolio strip (its tickers come from the in-memory portfolio, DevPortfolioProvider) and an owner toggle with a
// fake publish result, so the page can be inspected without the API. Tree-shaken from production; the marker below is what the build check greps for.
import { useMemo, useState } from 'react';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import type { Brief, BriefGroup, EarningsEvent, EarningsResponse } from '../../lib/apiTypes';
import { localToday } from '../dashboard/dashboardMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { DevPortfolioProvider } from '../portfolio/DevPortfolioProvider';
import { usePortfolio } from '../portfolio/PortfolioContext';
import { BriefView } from './BriefView';
import { EarningsView } from './EarningsView';
import type { GrokPayload } from './grokBrief';
import type { GrokBriefRow } from './grokData';
import type { EarningsWindow } from './newsletterMath';
import { NewsletterView } from './NewsletterView';
import { OwnerTools } from './OwnerTools';
import type { PublishResult } from './publishBrief';
import { NextEarnings } from './QuietDay';
import type { EarningsScope } from './useEarnings';

const FAKE = 'fh-dev-fake-newsletter';

type DevState = 'editorial' | 'direct' | 'ai' | 'rules' | 'quiet' | 'loading' | 'error' | 'unconfigured';
const STATES = (['editorial', 'direct', 'ai', 'rules', 'quiet', 'loading', 'error', 'unconfigured'] as const).map((v) => ({ value: v, label: v }));

const OWNER = [{ value: 'off', label: 'visitor' }, { value: 'on', label: 'owner' }] as const;
const SIGNED = [{ value: 'off', label: 'signed out' }, { value: 'on', label: 'signed in' }] as const;
const RESULTS = [{ value: 'ok', label: 'formatted' }, { value: 'plain', label: 'as written' }, { value: 'refused', label: 'refused' }] as const;

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const day = (n: number) => localToday(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + n));

const story = (n: number, group: BriefGroup, headline: string, what: string, why: string, tickers: string[] = [], url = 'https://example.com/story') => ({
  id: `${FAKE}-${n}`, group, headline, what, why, tickers, sources: [{ name: 'Reuters', url }, { name: 'CNBC', url }],
});

// built inside a function (not at module level) so the bundler can drop this whole file from production
const makeBrief = (): Brief => ({
  generatedAt: ago(1),
  windowHours: 24,
  mode: 'editorial',
  formatter: 'gemini',
  takeaways: ['The Federal Reserve kept interest rates on hold.', 'Chipmakers rose after a stronger sales forecast.', 'Oil slipped as stockpiles built up.'],
  stories: [
    story(1, 'macro', 'Federal Reserve keeps rates unchanged', 'The central bank left its main rate where it was and said it will wait for more data.', 'Rates set what savings earn and what loans cost.'),
    story(2, 'macro', 'Euro-area inflation slows again', 'A first estimate showed prices rising more slowly than a month earlier.', 'Slower inflation can open the way to lower rates.'),
    story(3, 'tech', 'Nvidia lifts its sales forecast', 'The chipmaker expects higher revenue next quarter.', 'It is a large weight in many index funds.', ['NVDA', 'AMD']),
    story(4, 'tech', 'Tesla deliveries miss expectations', 'The carmaker delivered fewer vehicles than analysts had forecast.', 'A miss can move a share price sharply.', ['TSLA']),
    story(5, 'markets', 'Oil slips as stockpiles build', 'Crude fell for a second session.', 'Cheaper oil lowers costs for many companies.', [], 'javascript:alert(1)'),
    story(6, 'markets', 'A very-long-unbroken-token-' + 'x'.repeat(60), 'Long words wrap instead of pushing the page sideways.', 'Layout check.'),
  ],
  raw: [],
});

const DIRECT = [
  '# Markets, last 24 hours',
  '',
  'The **Federal Reserve** held rates. Read the [statement](https://example.com/fed).',
  '',
  '## Companies',
  '- **Nvidia** lifted its sales forecast ([Reuters](https://example.com/chips))',
  '- Tesla delivered fewer cars than expected',
  '',
  '1. Oil fell for a second session',
  '2. Gold rose',
  '',
  'Hostile input stays text: <script>alert(1)</script> [bad link](javascript:alert(1)) ![image](https://example.com/x.png)',
  'https://example.com/a-very-long-address/' + 'x'.repeat(120),
].join('\n');

const makeRaw = (): Brief['raw'] => Array.from({ length: 12 }, (_, i) => ({ title: `Raw headline number ${i + 1}`, url: 'https://example.com/raw', source: 'ECB', publishedAt: ago(i + 1) }));

const briefFor = (state: DevState, base: Brief): Brief => {
  if (state === 'direct') return { ...base, mode: 'direct', formatter: undefined, direct: DIRECT, takeaways: [], stories: [] };
  if (state === 'ai') return { ...base, mode: 'ai', formatter: 'groq', raw: makeRaw() };
  if (state === 'rules') return { ...base, mode: 'rules', formatter: undefined, raw: makeRaw() };
  if (state === 'quiet') return { ...base, takeaways: [], stories: [] };
  return base;
};

const makeBriefs = (): GrokBriefRow[] => [{ id: `${FAKE}-b1`, created_at: ago(3), title: 'Daily markets desk', items: [{ title: 'Chipmakers lead a broad rally' }] }];

// every state of a row: reported and beat, reported and missed, in line, a loss expected, no estimate, each timing value and no timing
const makeEvents = (): EarningsEvent[] => [
  { symbol: 'NVDA', date: day(0), epsEstimate: 0.89, hour: 'amc', quarter: 3, year: 2026, epsActual: 0.96, revenueEstimate: 32_000_000_000, revenueActual: 35_100_000_000 },
  { symbol: 'AAPL', date: day(0), epsEstimate: 1.62, hour: 'bmo', quarter: 4, year: 2026, epsActual: 1.55, revenueEstimate: 124_500_000_000, revenueActual: 123_900_000_000 },
  { symbol: 'KO', date: day(0), epsEstimate: 0.77, hour: 'bmo', quarter: 3, year: 2026, epsActual: 0.78, revenueEstimate: 11_900_000_000, revenueActual: 11_920_000_000 },
  { symbol: 'MSFT', date: day(1), epsEstimate: null, hour: 'dmh', quarter: 2, year: 2026 },
  { symbol: 'ZZZZ', date: day(1), epsEstimate: -0.35 },
  { symbol: 'TSLA', date: day(1), epsEstimate: 1.93, hour: 'amc', quarter: 3, year: 2026, revenueEstimate: 25_400_000_000 },
  { symbol: 'SMLC', date: day(1), epsEstimate: null, quarter: 3, year: 2026, revenueEstimate: 41_200_000 },
  { symbol: 'NOEST', date: day(3), epsEstimate: null },
  { symbol: 'WMT', date: day(3), epsEstimate: 0.6, hour: 'bmo', quarter: 3, year: 2026, revenueEstimate: 170_000_000_000 },
  // a Chinese company reporting in yuan (Kanzhun-like): the amounts carry CNY, not a dollar sign
  { symbol: 'KZ', date: day(0), epsEstimate: 2.4, hour: 'bmo', quarter: 3, year: 2026, epsActual: 2.1, revenueEstimate: 2_529_260_099, revenueActual: 2_380_000_000 },
  { symbol: 'LOSS', date: day(8), epsEstimate: -0.14, hour: 'amc', quarter: 3, year: 2026, epsActual: -0.05 },
];

// ZZZZ has no name on purpose: the row shows the ticker alone
const NAMES: Record<string, string> = { KZ: 'Kanzhun Limited', NVDA: 'NVIDIA Corporation', AAPL: 'Apple Inc.', MSFT: 'Microsoft Corporation', KO: 'The Coca-Cola Company', TSLA: 'Tesla, Inc.', SMLC: 'Small Cap Holdings Incorporated of the Northern Territories', WMT: 'Walmart Inc.' };
const SECTORS = { KZ: 'Communication Services', NVDA: 'Technology', AAPL: 'Technology', MSFT: 'Technology', KO: 'Consumer Defensive', TSLA: 'Consumer Cyclical', WMT: 'Consumer Defensive' };
// SMLC has no sector and LOSS (no name) is in the UAE: a long country name; WMT has none on purpose
const COUNTRIES = { NVDA: 'US', AAPL: 'US', MSFT: 'US', KO: 'US', TSLA: 'US', SMLC: 'GB', LOSS: 'AE', KZ: 'CN' };
// the filing currency per ticker; ZZZZ, LOSS, SMLC and the others have none known on purpose: bare numbers, no symbol
const CURRENCIES = { NVDA: 'USD', AAPL: 'USD', KO: 'USD', TSLA: 'USD', KZ: 'CNY' };

type Signed = 'off' | 'on';

export const DevNewsletterPage = () => {
  const [signed, setSigned] = useState<Signed>('on');
  return <DevPortfolioProvider scenario="news" signedIn={signed === 'on'}><Page signed={signed} setSigned={setSigned} /></DevPortfolioProvider>;
};

const Page = ({ signed, setSigned }: { signed: Signed; setSigned: (v: Signed) => void }) => {
  const { signedIn, positions, watchlist } = usePortfolio();
  const [BRIEF] = useState(makeBrief);
  const [EVENTS] = useState(makeEvents);
  const [state, setState] = useState<DevState>('editorial');
  const [owner, setOwner] = useState<'off' | 'on'>('off');
  const [result, setResult] = useState<'ok' | 'plain' | 'refused'>('ok'); // what the fake publish and delete answer
  const [briefs, setBriefs] = useState(makeBriefs);
  const wait = () => new Promise((r) => setTimeout(r, 1500));
  const publish = async (p: GrokPayload): Promise<PublishResult> => {
    await wait();
    if (result === 'refused') return { ok: false, message: 'Only the site owner can publish.' };
    setBriefs((cur) => [{ id: `${FAKE}-new-${Date.now()}`, created_at: new Date().toISOString(), title: p.title, items: p.items }, ...cur]);
    setState(result === 'ok' ? 'editorial' : 'direct');
    return { ok: true, line: result === 'ok' ? 'Published and formatted by Google Gemini.' : 'Published. It could not be formatted, so it is shown as written.', brief: BRIEF };
  };
  const remove = async (id: string): Promise<MutationResult> => {
    await wait();
    if (result === 'refused') return { ok: false, message: 'Only the site owner can delete.' };
    setBriefs((cur) => cur.filter((b) => b.id !== id));
    return { ok: true };
  };
  const [scope, setScope] = useState<EarningsScope>('market');
  const [win, setWin] = useState<EarningsWindow>('two-weeks');
  const status = state === 'loading' ? 'loading' : state === 'error' ? 'error' : 'ready';
  const mine = useMemo(() => (signedIn ? { status: 'ready' as const, holdings: [...positions.items, ...watchlist.items].map(({ ticker }) => ({ ticker, name: NAMES[ticker] })) } : undefined), [signedIn, positions.items, watchlist.items]);
  const earnings: EarningsResponse = {
    status: state === 'unconfigured' ? 'unconfigured' : 'ok',
    events: scope === 'mine' ? EVENTS.filter((e) => e.symbol === 'AAPL' || e.symbol === 'NVDA') : EVENTS,
    from: day(0), to: day(14), asOf: ago(0),
  };

  return (
    <>
      <div className="dash nl">
        <div className="dash-ccy"><span className="dash-k">Dev state</span><RadioGroup label="Dev state" value={state} options={STATES} layout="wrap" onChange={setState} /></div>
        <div className="dash-ccy"><span className="dash-k">Visitor</span><RadioGroup label="Signed in" value={signed} options={SIGNED} onChange={setSigned} /></div>
        <div className="dash-ccy"><span className="dash-k">Owner mode</span><RadioGroup label="Owner mode" value={owner} options={OWNER} onChange={setOwner} /></div>
        <div className="dash-ccy"><span className="dash-k">Fake publish result</span><RadioGroup label="Fake publish result" value={result} options={RESULTS} onChange={setResult} /></div>
      </div>
      <NewsletterView
        brief={
          <BriefView status={status} data={status === 'ready' ? briefFor(state, BRIEF) : null} onRefresh={() => setState('editorial')} mine={mine}
            owner={owner === 'on' ? <OwnerTools latest={briefs[0]} onPublish={publish} onDelete={remove} /> : undefined}
            lastBriefAt={briefs[0]?.created_at}
            earnings={signedIn ? <NextEarnings status="ready" events={EVENTS.filter((e) => e.symbol === 'AAPL' || e.symbol === 'NVDA' || e.symbol === 'WMT')} /> : undefined} />
        }
        earnings={
          <EarningsView status={status} data={earnings} scope={scope} onScope={setScope} canFilterMine={signedIn} signedIn={signedIn} win={win} onWin={setWin} mine={new Set(['AAPL', 'NVDA'])} onRetry={() => setState('editorial')} names={NAMES} sectors={SECTORS} countries={COUNTRIES} currencies={CURRENCIES} />
        }
      />
    </>
  );
};
