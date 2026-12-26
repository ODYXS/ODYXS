// Proves the Worker entry: /api/* goes to the right handler, unknown API paths 404, a method a route does not list is 405 with Allow,
// a page path gets the app shell with 200, an unknown path gets it with 404.
import { describe, expect, it, vi } from 'vitest';
import { ROUTES, route } from '../functions/entry';

const assets = () => ({ fetch: vi.fn(async () => new Response('<html></html>', { status: 200 })) });
const get = (path: string, init?: RequestInit) => new Request(`https://example.test${path}`, init);

describe('worker entry', () => {
  it('lists every API endpoint under /api/', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(['/api/ask', '/api/brief', '/api/digest', '/api/earnings', '/api/fx', '/api/health', '/api/history', '/api/intraday', '/api/names', '/api/profiles', '/api/quotes', '/api/recommendations', '/api/risk-advice', '/api/search', '/api/stock', '/api/stress-test']);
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
    const posts = ['/api/ask', '/api/risk-advice', '/api/stress-test'];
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
    for (const path of ['/', '/dashboard', '/dashboard/', '/savings', '/newsletter', '/brief', '/legal', '/legal?x=1']) {
      const res = await route(get(path), env);
      expect([path, res.status]).toEqual([path, 200]);
      expect(await res.text()).toBe('<html>app</html>');
    }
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

  it('passes a file the assets layer has through unchanged', async () => {
    const res = await route(get('/robots.txt'), { ASSETS: files() });
    expect([res.status, await res.text()]).toEqual([200, 'User-agent: *']);
  });
});
