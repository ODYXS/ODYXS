// Proves the Worker entry: /api/* goes to the right handler, unknown API paths 404, a method a route does not list is 405 with Allow,
// a page path gets the app shell with 200, an unknown path gets it with 404, each with its own head tags.
import { describe, expect, it, vi } from 'vitest';
import { ROUTES, route } from '../functions/entry';
import { NOT_FOUND_META, PAGE_META, SITE_URL } from '../src/lib/pages';
import indexHtml from '../index.html?raw';

const assets = () => ({ fetch: vi.fn(async () => new Response('<html></html>', { status: 200 })) });
const get = (path: string, init?: RequestInit) => new Request(`https://example.test${path}`, init);

describe('worker entry', () => {
  it('lists every API endpoint under /api/', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(['/api/ask', '/api/brief', '/api/digest', '/api/earnings', '/api/fx', '/api/health', '/api/history', '/api/intraday', '/api/markets/chart', '/api/markets/detail', '/api/markets/overview', '/api/names', '/api/portfolio/expected-growth', '/api/positions/parse-screenshot', '/api/profiles', '/api/quotes', '/api/recommendations', '/api/risk-advice', '/api/search', '/api/stock', '/api/stress-test']);
  });

  it('answers /api/health and tolerates a trailing slash', async () => {
    const env = { ASSETS: assets() };
    for (const path of ['/api/health', '/api/health/']) {
      const res = await route(get(path), env);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('routes the two tabs under /api/stock/:symbol and nothing around them, and refuses a bad symbol or a write', async () => {
    const env = { ASSETS: assets() };
    const status = async (path: string, init?: RequestInit) => (await route(get(path, init), env)).status;
    for (const bad of ['VOD.L', 'AAPL,MSFT', '%3Cx%3E', '%2e%2e%2fx', 'TOOLONGSYMBOL']) expect(await status(`/api/stock/${bad}/financials`), bad).toBe(400);
    expect(await status('/api/stock/VOD.L/deep-dive')).toBe(400);
    for (const tab of ['financials', 'deep-dive']) expect(await status(`/api/stock/AAPL/${tab}`, { method: 'POST' })).toBe(405);
    for (const path of ['/api/stock/AAPL', '/api/stock/AAPL/x/financials', '/api/stock//financials', '/api/stock/AAPL/deep-dive/x', '/api/stock/AAPL/constructor']) expect(await status(path), path).toBe(404);
  });

  it('is 404 for an unknown API path and 405 for a write', async () => {
    const env = { ASSETS: assets() };
    expect((await route(get('/api/nope'), env)).status).toBe(404);
    const post = await route(get('/api/health', { method: 'POST' }), env);
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
  });

  it('lets read routes answer HEAD and keeps the AI endpoints POST only, /api/brief answering both', async () => {
    const env = { ASSETS: assets() };
    expect((await route(get('/api/health', { method: 'HEAD' }), env)).status).toBe(200);
    const posts = ['/api/ask', '/api/risk-advice', '/api/stress-test', '/api/positions/parse-screenshot'];
    for (const path of posts) {
      for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) {
        const res = await route(get(path, { method }), env);
        expect(res.status).toBe(405);
        expect(res.headers.get('Allow')).toBe('POST');
      }
    }
    for (const r of Object.entries(ROUTES)) expect(r[1]?.allow).toBe(posts.includes(r[0]) ? 'POST' : r[0] === '/api/brief' ? 'GET, HEAD, POST' : 'GET, HEAD');
  });

  it('routes a POST to /api/brief and to /api/stress-test to their handlers (401 without a session)', async () => {
    const env = { ASSETS: assets() };
    for (const [path, error] of [['/api/brief', 'Sign in to publish.'], ['/api/stress-test', 'Sign in to run the stress test.']] as const) {
      const res = await route(get(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), env);
      expect([res.status, await res.json()]).toEqual([401, { error }]);
    }
    expect((await route(get('/api/brief', { method: 'DELETE' }), env)).status).toBe(405);
  });

  it('routes a POST to /api/ask to its handler (503 with no AI key set)', async () => {
    const env = { ASSETS: assets() };
    const res = await route(get('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'What is an ETF?' }) }), env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'AI answers are not set up yet.' });
  });

  it('routes a POST to /api/risk-advice to its handler (503 without the Supabase variables)', async () => {
    const env = { ASSETS: assets(), GEMINI_API_KEY: 'k' };
    const res = await route(get('/api/risk-advice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), env);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'Daily AI check is not set up yet.' });
  });

  // behaves like the assets layer with not_found_handling = "none": only files that exist are answered
  const files = () => ({
    fetch: vi.fn(async (request: Request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/') return new Response('<html>app</html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
      if (pathname === '/robots.txt') return new Response('User-agent: *', { status: 200 });
      return new Response('', { status: 404 });
    }),
  });

  it('answers 200 with the app shell for every page, on a direct visit or refresh', async () => {
    const env = { ASSETS: files() };
    for (const path of ['/', '/dashboard', '/dashboard/', '/newsletter', '/brief', '/legal', '/legal?x=1']) {
      const res = await route(get(path), env);
      expect([path, res.status]).toEqual([path, 200]);
      expect(await res.text()).toBe('<html>app</html>');
    }
  });

  it('sends the removed /savings address to the dashboard with a 301', async () => {
    const env = { ASSETS: files() };
    for (const path of ['/savings', '/savings/', '/Savings?x=1']) {
      const res = await route(get(path), env);
      expect([path, res.status, res.headers.get('Location')]).toEqual([path, 301, 'https://example.test/dashboard']);
    }
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it('answers 404 with the app shell for an unknown path', async () => {
    const env = { ASSETS: files() };
    for (const path of ['/nope', '/apiary', '/dashboard/nope', '/assets/gone.js', '/toString', '/design']) {
      const res = await route(get(path, { headers: { 'If-None-Match': '"abc"' } }), env);
      expect([path, res.status]).toEqual([path, 404]);
      expect(res.headers.get('Content-Type')).toBe('text/html');
      expect(await res.text()).toBe('<html>app</html>');
    }
    // the shell is requested without the visitor's conditional headers, so it can never come back as an empty 304
    for (const [req] of env.ASSETS.fetch.mock.calls) if (new URL(req.url).pathname === '/') expect(req.headers.has('If-None-Match')).toBe(false);
  });

  // the real index.html, served the way the assets layer does
  const site = () => ({
    fetch: vi.fn(async (request: Request) =>
      new URL(request.url).pathname === '/'
        ? new Response(request.method === 'HEAD' ? null : indexHtml, { headers: { 'Content-Type': 'text/html', ETag: '"abc"', 'Content-Length': '9', 'Last-Modified': 'Sat, 26 Dec 2026 10:00:00 GMT', 'X-Frame-Options': 'DENY' } })
        : new Response('', { status: 404 })),
  });
  const tags = (html: string) => ({
    title: [...html.matchAll(/<title>(.*?)<\/title>/g)].map((m) => m[1]),
    canonical: [...html.matchAll(/<link rel="canonical" href="(.*?)"/g)].map((m) => m[1]),
    robots: html.includes('<meta name="robots" content="noindex" />'),
    meta: Object.fromEntries([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map((m) => [m[1], m[2]])),
  });
  const text = (title: string, description: string) => ({ description, 'og:title': title, 'og:description': description, 'twitter:title': title, 'twitter:description': description });

  it.each([['/', '/'], ['/dashboard', '/dashboard'], ['/Dashboard/', '/dashboard'], ['/brief', '/brief'], ['/newsletter', '/brief'], ['/legal?x=1', '/legal']])(
    'writes the head of %s into the raw HTML',
    async (path, key) => {
      const res = await route(get(path), { ASSETS: site() });
      const { title, description } = PAGE_META[key];
      const found = tags(await res.text());
      expect(res.status).toBe(200);
      expect(found.title).toEqual([title]);
      expect(found.canonical).toEqual([`${SITE_URL}${key}`]);
      expect(found.meta).toMatchObject({ ...text(title, description), 'og:url': `${SITE_URL}${key}`, 'og:image': `${SITE_URL}/og-image.png` });
      expect(found.robots).toBe(false);
    },
  );

  it('writes the 404 head with noindex, no canonical and nothing from the path', async () => {
    const res = await route(get('/zzz"><script>$&'), { ASSETS: site() });
    const html = await res.text();
    const found = tags(html);
    expect(res.status).toBe(404);
    expect(found.title).toEqual([NOT_FOUND_META.title]);
    expect(found.meta).toMatchObject(text(NOT_FOUND_META.title, NOT_FOUND_META.description));
    expect(found.canonical).toEqual([]);
    expect(found.robots).toBe(true);
    expect(html).not.toContain('zzz');
  });

  it('drops the file validators, keeps the other headers, and answers HEAD with no body', async () => {
    for (const [path, status] of [['/', 200], ['/dashboard', 200], ['/nope', 404]] as const) {
      for (const method of ['GET', 'HEAD']) {
        const env = { ASSETS: site() };
        const res = await route(get(path, { method, headers: { 'If-None-Match': '"abc"', 'Accept-Encoding': 'br' } }), env);
        expect([path, method, res.status]).toEqual([path, method, status]);
        for (const name of ['ETag', 'Content-Length', 'Last-Modified']) expect(res.headers.has(name)).toBe(false);
        expect(res.headers.get('X-Frame-Options')).toBe('DENY');
        expect((await res.text()).length > 0).toBe(method === 'GET');
        for (const [req] of env.ASSETS.fetch.mock.calls) {
          if (new URL(req.url).pathname === '/') expect([req.method, [...req.headers.keys()]]).toEqual([method, []]);
        }
      }
    }
  });

  it('passes a failed shell fetch through unchanged', async () => {
    const failed = new Response('down', { status: 500, headers: { ETag: '"e"' } });
    for (const path of ['/', '/dashboard']) {
      expect(await route(get(path), { ASSETS: { fetch: async () => failed } })).toBe(failed);
    }
  });

  it('passes a file the assets layer has through unchanged', async () => {
    const res = await route(get('/robots.txt'), { ASSETS: files() });
    expect([res.status, await res.text()]).toEqual([200, 'User-agent: *']);
  });
});
