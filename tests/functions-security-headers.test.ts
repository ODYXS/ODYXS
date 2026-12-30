// Proves the security headers: every kind of Worker answer carries them and keeps its own Cache-Control, public/_headers holds the same set for
// the static files, and index.html loads nothing the policy blocks.
import { describe, expect, it } from 'vitest';
import worker from '../functions/entry';
import { SECURITY_HEADERS } from '../functions/_lib/securityHeaders';
import headersFile from '../public/_headers?raw';
import indexHtml from '../index.html?raw';

// only '/' exists, answered as the assets layer does
const ASSETS = {
  fetch: async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/') return new Response(indexHtml, { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Frame-Options': 'DENY' } });
    return new Response('', { status: 404 });
  },
};
const call = (path: string, method = 'GET') => (worker.fetch as unknown as (request: Request, env: unknown) => Promise<Response>)(new Request(`https://example.test${path}`, { method }), { ASSETS });

// { path: { header: value } }
const rules: Record<string, Record<string, string>> = {};
let path = '';
for (const line of headersFile.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'))) {
  if (line.startsWith('/')) rules[(path = line.trim())] = {};
  else rules[path][line.slice(0, line.indexOf(':')).trim()] = line.slice(line.indexOf(':') + 1).trim();
}

describe('security headers', () => {
  it.each([['/', 200], ['/dashboard', 200], ['/nope', 404], ['/savings', 301], ['/api/health', 200], ['/api/nope', 404]])('are on the Worker answer for %s', async (url, status) => {
    const res = await call(url);
    expect(res.status).toBe(status);
    expect(Object.fromEntries(res.headers)).toMatchObject(Object.fromEntries(Object.entries(SECURITY_HEADERS).map(([k, v]) => [k.toLowerCase(), v])));
  });

  it('leave the status, body, Allow, Location and Cache-Control of an answer alone', async () => {
    expect((await call('/dashboard')).headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect((await call('/savings')).headers.get('Location')).toBe('https://example.test/dashboard');
    const missing = await call('/api/nope');
    expect([missing.headers.get('Cache-Control'), await missing.json()]).toEqual(['no-store', { error: 'Not found' }]);
    const post = await call('/api/health', 'POST');
    expect([post.status, post.headers.get('Allow')]).toEqual([405, 'GET, HEAD']);
  });

  it('are the same in public/_headers, which also caches the hashed files for a year', () => {
    expect(rules).toEqual({ '/*': SECURITY_HEADERS, '/assets/*': { 'Cache-Control': 'public, max-age=31536000, immutable' } });
    for (const line of headersFile.split(/\r?\n/)) expect(line.length).toBeLessThan(2000); // wrangler skips longer lines
  });

  it('allow no inline script, and index.html has none', () => {
    const csp = SECURITY_HEADERS['Content-Security-Policy'];
    expect(csp).toContain("script-src 'self';");
    for (const [, attrs, body] of indexHtml.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) expect([/ src="\//.test(attrs), body]).toEqual([true, '']);
    expect(indexHtml).not.toMatch(/<[^>]+ on[a-z]+=/);
  });
});
