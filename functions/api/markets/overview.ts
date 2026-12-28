// GET /api/markets/overview -> MarketsResponse: indices, macro gauges, S&P 500 sector ETFs and S&P 500 movers. The three parts are
// fetched and cached on their own, so one that fails leaves the others: its figures are null (movers: null). 502 only when all fail.
// A complete answer may be reused for 5 minutes and served stale while it is refreshed; a partial one is never cached downstream.
import { cached } from '../../_lib/cache';
import { errorJson, json } from '../../_lib/http';
import { GAUGES, INDICES, SECTORS, figureOf, getFigures, getMovers, withOpen } from '../../_lib/markets';
import { rateLimited } from '../../_lib/ratelimit';
import type { Env } from '../../_lib/types';
import type { MarketFigure, MarketMovers, MarketsResponse } from '../../../src/lib/apiTypes';

const FIGURES_TTL = 300;
const MOVERS_TTL = 600; // 26 upstream requests: asked less often

const soft = <T>(promise: Promise<T>): Promise<T | null> => promise.catch(() => null);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const limited = rateLimited(request);
  if (limited) return limited;
  const lead = [...INDICES, ...GAUGES];
  const [main, sectors, movers] = await Promise.all([
    soft(cached(env, 'markets:main', FIGURES_TTL, () => getFigures(lead))),
    soft(cached(env, 'markets:sectors', FIGURES_TTL, () => getFigures(SECTORS))),
    soft(cached(env, 'markets:movers', MOVERS_TTL, getMovers)),
  ]);
  if (!main && !sectors && !movers) return errorJson(502, 'markets unavailable');
  const now = Date.now();
  const figures = (found: typeof main, list: typeof INDICES) => (found ?? list.map(([s, n]) => figureOf(s, n, undefined))).map((f) => withOpen<MarketFigure>(f, now));
  const leading = figures(main, lead);
  const body: MarketsResponse = {
    indices: leading.slice(0, INDICES.length),
    gauges: leading.slice(INDICES.length),
    sectors: figures(sectors, SECTORS),
    movers: movers && withOpen<MarketMovers>(movers, now),
    asOf: new Date(now).toISOString(),
  };
  const complete = movers !== null && [...leading, ...body.sectors].every((f) => f.value !== null);
  const response = json(body, complete ? FIGURES_TTL : 0);
  if (complete) response.headers.set('Cache-Control', `public, max-age=${FIGURES_TTL}, stale-while-revalidate=${MOVERS_TTL}`);
  return response;
};
