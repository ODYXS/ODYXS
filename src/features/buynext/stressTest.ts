// "Check this idea": what is sent to /api/stress-test, and what comes back. The body is built field by field from percentages, scores and the
// ticker, so an amount, a quantity or the cash can never travel with it. Fixed texts for every failure: never the server's message or the token.
import type { Brief, HistoryPoint, HistoryResponse, StockDetail, StressSide, StressTestRequest, StressTestResponse } from '../../lib/apiTypes';
import { apiFetch } from '../dashboard/data/apiFetch';
import { historyPath } from '../dashboard/evolutionMath';
import { annualisedVolatility, RISK_RULES } from '../dashboard/riskMath';
import type { Kind } from '../dashboard/riskMath';
import { cleanBrief } from '../newsletter/briefMath';
import type { Simulation } from '../plan/buyNextMath';

export type Idea = { ticker: string; kind: Kind | null; sim: Simulation; corePct: number; comfort: StressTestRequest['comfort'] };
export type Facts = Pick<StressTestRequest, 'metrics' | 'briefHeadlines'>;

const HEADLINES_MAX = 3;
const HEADLINE_MAX = 200;
const FACTS_TIMEOUT_MS = 8000; // market data and the brief are extras: without them the check still runs
const TIMEOUT_MS = 35_000; // the server's worst case is about 30 s (sign-in check, then two providers of 12 s)
const DAY = 86_400_000;

const side = ({ weight, score, topTicker, topWeight, us, eu }: StressSide): StressSide => ({ weight, score, topTicker, topWeight, us, eu });

export const stressBody = ({ ticker, kind, sim, corePct, comfort }: Idea, { metrics, briefHeadlines }: Facts): StressTestRequest => ({
  ticker, kind, before: side(sim.before), after: side(sim.after), corePct, bufferPct: sim.buffer?.before ?? null, comfort, metrics, briefHeadlines,
});

// what the server accepts, to one decimal; anything else counts as not known
const within = (n: number | null | undefined, min: number, max: number): number | null => (typeof n === 'number' && n >= min && n <= max ? Math.round(n * 10) / 10 : null);

// points: daily closes of the last year. A listing younger than a year has no one-year change.
export const metricsOf = (detail: StockDetail | null, points: HistoryPoint[], today: string): StressTestRequest['metrics'] => {
  const [first, last] = [points[0], points[points.length - 1]];
  const fullYear = first && Date.parse(last.t) - Date.parse(first.t) >= 350 * DAY;
  const returns = points.slice(1).map((p, i) => p.c / points[i].c - 1);
  const next = detail?.nextEarnings?.date;
  return {
    changePct1y: fullYear ? within((last.c / first.c - 1) * 100, -100, 100_000) : null,
    from52High: detail?.week52High ? within((detail.price / detail.week52High - 1) * 100, -100, 100) : null,
    pe: within(detail?.pe, 0, 100_000),
    volatility: points.length >= RISK_RULES.minHistoryPoints ? within(annualisedVolatility(returns, RISK_RULES.periodsPerYear.daily), 0, 1000) : null,
    daysToEarnings: next ? within(Math.round((Date.parse(next) - Date.parse(today)) / DAY), 0, 400) : null,
  };
};

// /api/brief can answer with a brief up to 96 h old (holidays): only one of the last 24 h counts as today's news
export const headlinesFor = (brief: Brief | null, ticker: string, now = Date.now()): string[] =>
  (brief && now - Date.parse(brief.generatedAt) <= DAY ? brief.stories : [])
    .filter((s) => s.tickers.some((t) => t.toUpperCase() === ticker))
    .map((s) => s.headline.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, HEADLINE_MAX))
    .filter(Boolean)
    .slice(0, HEADLINES_MAX);

// public market data of the ticker and today's headlines, asked only when the user presses the button. Whatever fails is simply not known.
export const loadFacts = async (ticker: string, today: string, signal: AbortSignal): Promise<Facts> => {
  const get = <T>(path: string) => apiFetch<T>(path, { signal, timeoutMs: FACTS_TIMEOUT_MS }).catch(() => null);
  const [detail, history, brief] = await Promise.all([get<StockDetail>(`/api/stock?symbol=${encodeURIComponent(ticker)}`), get<HistoryResponse>(historyPath([ticker], '1y')), get<unknown>('/api/brief')]);
  return { metrics: metricsOf(detail, history?.series?.[0]?.points ?? [], today), briefHeadlines: headlinesFor(cleanBrief(brief), ticker) };
};

export type StressResult = { ok: true; answer: StressTestResponse } | { ok: false; message: string; retry: boolean };

const fail = (message: string, retry = true): StressResult => ({ ok: false, message, retry });
const FAILURES: Record<number, StressResult> = {
  401: fail('Sign in to check this idea.'),
  429: fail('You have run several checks already. Try again in a few minutes.'),
  502: fail('The AI is busy. Try again in a minute.'),
  503: fail('The AI check is not set up yet. The figures above do not need it.', false),
};
const FAILED = fail('The AI check did not work this time. Try again in a minute.');

const lines = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 3) : []);

export const parseStressAnswer = (raw: unknown): StressTestResponse | null => {
  const r = raw as Partial<Record<keyof StressTestResponse, unknown>> | null;
  const [good, bad] = [lines(r?.good), lines(r?.bad)];
  if (!r || good.length === 0 || bad.length === 0 || typeof r.verdict !== 'string' || !r.verdict.trim() || typeof r.disclaimer !== 'string') return null;
  if (r.provider !== 'gemini' && r.provider !== 'groq') return null;
  return { good, bad, verdict: r.verdict, provider: r.provider, disclaimer: r.disclaimer };
};

export const askStressTest = async (body: StressTestRequest, token: () => Promise<string | null>, signal: AbortSignal, send: typeof fetch = fetch): Promise<StressResult> => {
  try {
    const jwt = await token();
    if (!jwt) return FAILURES[401];
    const res = await send('/api/stress-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${jwt}` },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!res.ok) return FAILURES[res.status] ?? FAILED;
    const answer = parseStressAnswer(await res.json().catch(() => null));
    return answer ? { ok: true, answer } : FAILED;
  } catch (err) {
    return err instanceof Error && err.name === 'TimeoutError' ? FAILURES[502] : fail('Could not reach the server. Check your connection.');
  }
};
