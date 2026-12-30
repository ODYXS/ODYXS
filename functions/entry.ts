// Worker entry for `wrangler deploy` (Cloudflare Workers with static assets). It runs for /api/* (run_worker_first in wrangler.toml) and for
// any path that matches no static file. API paths map to the same onRequestGet / onRequestPost handler a Pages Function uses; each route lists
// the methods it allows, any other method is 405 with an Allow header. Other paths get the app shell: 200 for a real page, 404 otherwise,
// with that page's title, description, sharing tags and canonical URL already in the HTML (for readers that run no script).
// The functions folder still works unchanged as Pages Functions; this file exports no onRequest*, so Pages adds no route for it.
import * as ask from './api/ask';
import * as brief from './api/brief';
import { ProviderError } from './_lib/backoff';
import { refreshBrief } from './_lib/brief';
import * as digest from './api/digest';
import * as earnings from './api/earnings';
import * as fx from './api/fx';
import * as health from './api/health';
import * as history from './api/history';
import * as intraday from './api/intraday';
import * as marketsChart from './api/markets/chart';
import * as marketsDetail from './api/markets/detail';
import * as marketsOverview from './api/markets/overview';
import * as names from './api/names';
import * as parseScreenshot from './api/positions/parse-screenshot';
import * as expectedGrowth from './api/portfolio/expected-growth';
import * as profiles from './api/profiles';
import * as quotes from './api/quotes';
import * as recommendations from './api/recommendations';
import * as riskAdvice from './api/risk-advice';
import * as search from './api/search';
import * as stock from './api/stock';
import * as stockDeepDive from './api/stock/[symbol]/deep-dive';
import * as stockFinancials from './api/stock/[symbol]/financials';
import * as stressTest from './api/stress-test';
import { botBriefFormatting, latestBotBrief } from './_lib/botBrief';
import { errorJson } from './_lib/http';
import { withSecurityHeaders } from './_lib/securityHeaders';
import { NOT_FOUND_META, PAGE_META, pageKey, SITE_URL } from '../src/lib/pages';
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
  '/api/markets/chart': read(marketsChart.onRequestGet),
  '/api/markets/detail': read(marketsDetail.onRequestGet),
  '/api/markets/overview': read(marketsOverview.onRequestGet),
  '/api/names': read(names.onRequestGet),
  '/api/portfolio/expected-growth': read(expectedGrowth.onRequestGet),
  '/api/positions/parse-screenshot': { allow: 'POST', handler: parseScreenshot.onRequestPost as unknown as Handler },
  '/api/profiles': read(profiles.onRequestGet),
  '/api/quotes': read(quotes.onRequestGet),
  '/api/recommendations': read(recommendations.onRequestGet),
  '/api/risk-advice': { allow: 'POST', handler: riskAdvice.onRequestPost as unknown as Handler },
  '/api/search': read(search.onRequestGet),
  '/api/stress-test': { allow: 'POST', handler: stressTest.onRequestPost as unknown as Handler },
  '/api/stock': read(stock.onRequestGet),
};

// the routes with a value in their path; the handlers check the symbol
const STOCK_ROUTES: Record<string, Route> = { financials: read(stockFinancials.onRequestGet), 'deep-dive': read(stockDeepDive.onRequestGet) };
const STOCK_PATH = /^\/api\/stock\/[^/]+\/(financials|deep-dive)$/;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Rewrites the head of index.html. Only text from pages.ts goes in: `key` comes from the request and is used only when it is a listed page.
const withMeta = (html: string, key: string): string => {
  const known = Object.hasOwn(PAGE_META, key);
  const { title, description } = known ? PAGE_META[key] : NOT_FOUND_META;
  const values: Record<string, string> = { description, 'og:title': title, 'og:description': description, 'twitter:title': title, 'twitter:description': description };
  if (known) values['og:url'] = `${SITE_URL}${key}`;
  const extra = known ? `<link rel="canonical" href="${escapeHtml(`${SITE_URL}${key}`)}" />` : '<meta name="robots" content="noindex" />';
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*/g, (tag, start: string, name: string) => (Object.hasOwn(values, name) ? start + escapeHtml(values[name]) : tag))
    .replace('</head>', () => `${extra}</head>`);
};

// The app shell is asked for as '/', because the assets layer redirects '/index.html' there. None of the visitor's headers go with it: a 304
// would keep another version of the page, and the body has to arrive uncompressed to be rewritten.
const page = async (request: Request, env: WorkerEnv, pathname: string): Promise<Response> => {
  const key = pageKey(pathname);
  const known = Object.hasOwn(PAGE_META, key);
  if (!known) {
    const file = await env.ASSETS.fetch(request);
    if (file.status !== 404) return file;
  }
  const head = request.method === 'HEAD';
  const method = known ? request.method : head ? 'HEAD' : 'GET';
  const shell = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method }));
  if (shell.status !== 200) return shell;
  // these describe the file on disk, not the rewritten page
  const headers = new Headers(shell.headers);
  for (const name of ['ETag', 'Content-Length', 'Last-Modified']) headers.delete(name);
  return new Response(head ? null : withMeta(await shell.text(), key), { status: known ? 200 : 404, headers });
};

export const route = async (request: Request, env: WorkerEnv): Promise<Response> => {
  const { pathname } = new URL(request.url);
  // the savings calculator is gone: old bookmarks land on the dashboard
  if (pageKey(pathname) === '/savings') return Response.redirect(new URL('/dashboard', request.url).href, 301);
  if (!pathname.startsWith('/api/') && pathname !== '/api') return page(request, env, pathname);
  const path = pathname.replace(/\/$/, '');
  const tab = STOCK_PATH.exec(path)?.[1];
  const found = tab ? STOCK_ROUTES[tab] : ROUTES[path];
  if (!found) return errorJson(404, 'Not found');
  if (!found.allow.split(', ').includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: found.allow } });
  return found.handler({ request, env });
};

// scheduled: the cron in wrangler.toml formats a bot brief stored without formatting (one AI call) and rebuilds the fallback brief ahead of visitors.
// One log line per run; a failure is logged and still thrown, so Cloudflare counts the run as failed.
export default {
  fetch: async (request, env) => withSecurityHeaders(await route(request, env)),
  scheduled: async (_event, env) => {
    try {
      const bot = await latestBotBrief(env);
      const feed = await refreshBrief(env, !bot);
      await botBriefFormatting(); // the run waits for it, so it is not cut off and its outcome is logged
      console.log(`cron: ok, bot brief ${bot?.mode ?? 'none'}, feed brief rebuilt (${feed.mode}, ${feed.stories.length} stories)`);
    } catch (err) {
      const kind = err instanceof ProviderError ? err.message : err instanceof Error ? err.name : 'unknown'; // other messages may hold an address
      console.error(`cron: failed (${kind})`);
      throw err;
    }
  },
} satisfies ExportedHandler<WorkerEnv>;
