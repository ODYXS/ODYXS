// Worker entry for `wrangler deploy` (Cloudflare Workers with static assets). It runs for /api/* (run_worker_first in wrangler.toml) and for
// any path that matches no static file. API paths map to the same onRequestGet / onRequestPost handler a Pages Function uses; each route lists
// the methods it allows, any other method is 405 with an Allow header. Other paths get the app shell: 200 for a real page, 404 otherwise.
// The functions folder still works unchanged as Pages Functions; this file exports no onRequest*, so Pages adds no route for it.
import * as ask from './api/ask';
import * as brief from './api/brief';
import { refreshBrief } from './_lib/brief';
import * as digest from './api/digest';
import * as earnings from './api/earnings';
import * as fx from './api/fx';
import * as health from './api/health';
import * as history from './api/history';
import * as intraday from './api/intraday';
import * as names from './api/names';
import * as profiles from './api/profiles';
import * as quotes from './api/quotes';
import * as recommendations from './api/recommendations';
import * as riskAdvice from './api/risk-advice';
import * as search from './api/search';
import * as stock from './api/stock';
import * as stressTest from './api/stress-test';
import { latestBotBrief } from './_lib/botBrief';
import { errorJson } from './_lib/http';
import { PAGE_META, pageKey } from '../src/lib/pages';
import type { Env } from './_lib/types';

type Handler = (context: { request: Request; env: Env }) => Response | Promise<Response>;
type WorkerEnv = Env & { ASSETS: { fetch: (request: Request) => Promise<Response> } };

type Route = { allow: string; handler: Handler };
const read = (handler: unknown): Route => ({ allow: 'GET, HEAD', handler: handler as Handler });

export const ROUTES: Record<string, Route | undefined> = {
  '/api/ask': { allow: 'POST', handler: ask.onRequestPost as unknown as Handler },
  '/api/brief': { allow: 'GET, HEAD, POST', handler: ((c) => (c.request.method === 'POST' ? brief.onRequestPost : brief.onRequestGet)(c as never)) as Handler },
  '/api/digest': read(digest.onRequestGet),
  '/api/earnings': read(earnings.onRequestGet),
  '/api/fx': read(fx.onRequestGet),
  '/api/health': read(health.onRequestGet),
  '/api/history': read(history.onRequestGet),
  '/api/intraday': read(intraday.onRequestGet),
  '/api/names': read(names.onRequestGet),
  '/api/profiles': read(profiles.onRequestGet),
  '/api/quotes': read(quotes.onRequestGet),
  '/api/recommendations': read(recommendations.onRequestGet),
  '/api/risk-advice': { allow: 'POST', handler: riskAdvice.onRequestPost as unknown as Handler },
  '/api/search': read(search.onRequestGet),
  '/api/stress-test': { allow: 'POST', handler: stressTest.onRequestPost as unknown as Handler },
  '/api/stock': read(stock.onRequestGet),
};

// The app shell is asked for as '/', because the assets layer redirects '/index.html' there.
const page = async (request: Request, env: WorkerEnv, pathname: string): Promise<Response> => {
  const shell = new URL('/', request.url);
  if (Object.hasOwn(PAGE_META, pageKey(pathname))) return env.ASSETS.fetch(new Request(shell, request));
  const file = await env.ASSETS.fetch(request);
  if (file.status !== 404) return file;
  // no conditional headers here: a 304 has no body to send with the 404
  const { body, headers } = await env.ASSETS.fetch(new Request(shell, { method: request.method === 'HEAD' ? 'HEAD' : 'GET' }));
  return new Response(body, { status: 404, headers });
};

export const route = async (request: Request, env: WorkerEnv): Promise<Response> => {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/') && pathname !== '/api') return page(request, env, pathname);
  const found = ROUTES[pathname.replace(/\/$/, '')];
  if (!found) return errorJson(404, 'Not found');
  if (!found.allow.split(', ').includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: found.allow } });
  return found.handler({ request, env });
};

// scheduled: the cron in wrangler.toml rebuilds the fallback brief ahead of visitors, without an AI call while the bot's own brief is up.
export default {
  fetch: route,
  scheduled: async (_event, env) => {
    await refreshBrief(env, !(await latestBotBrief(env)));
  },
} satisfies ExportedHandler<WorkerEnv>;
