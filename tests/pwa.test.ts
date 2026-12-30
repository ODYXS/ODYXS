// The installed app: what the service worker (public/sw.js, run here against fake caches and network) may answer and store, and that the manifest,
// the head tags and the theme colours agree with the files.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOM } from '../src/app/pwa';

const file = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const SITE = 'https://site.test';

const worker = () => {
  const stores = new Map<string, Map<string, Response>>();
  const key = (k: string | { url: string }) => new URL(typeof k === 'string' ? k : k.url, SITE).href;
  const open = (name: string) => {
    const s = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return { put: async (k: string, res: Response) => { s.set(key(k), res); }, keys: async () => [...s.keys()], delete: async (k: string) => s.delete(k) };
  };
  const caches = { open: async (name: string) => open(name), match: async (k: string, o: { cacheName: string }) => stores.get(o.cacheName)?.get(key(k))?.clone() };
  const net = { online: true, asked: 0, status: 200, type: 'text/javascript' };
  const fetch = async () => {
    net.asked++;
    if (!net.online) throw new TypeError('offline');
    return new Response('net', { status: net.status, headers: { 'Content-Type': net.type } });
  };
  let onFetch!: (event: unknown) => void;
  const self = { location: new URL(SITE), addEventListener: (type: string, handler: typeof onFetch) => { if (type === 'fetch') onFetch = handler; } };
  new Function('self', 'caches', 'fetch', file('public/sw.js'))(self, caches, fetch);

  // undefined: the worker leaves the request to the browser
  const ask = async (path: string, { method = 'GET', mode = 'cors', headers = {} as Record<string, string> } = {}) => {
    let answer: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    onFetch({ request: { url: new URL(path, SITE).href, method, mode, headers: new Headers(headers) }, respondWith: (p: Promise<Response>) => { answer = p; }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    const res = await answer;
    await Promise.all(waits);
    return res;
  };
  return { ask, net, stored: () => [...stores.values()].flatMap((s) => [...s.keys()]) };
};

describe('service worker', () => {
  it('leaves the API, other origins, writes and requests with a token to the network, storing nothing', async () => {
    const { ask, stored } = worker();
    for (const path of ['/api/quotes?symbols=AAPL', '/api', '/API/brief', 'https://abc.supabase.co/rest/v1/positions', 'https://fonts.gstatic.com/s/geist.woff2']) {
      expect(await ask(path)).toBeUndefined();
      expect(await ask(path, { mode: 'navigate' })).toBeUndefined();
    }
    expect(await ask('/assets/a.js', { method: 'POST' })).toBeUndefined();
    expect(await ask('/assets/a.js', { headers: { Authorization: 'Bearer x' } })).toBeUndefined();
    expect(stored()).toEqual([]);
  });

  it('serves pages from the network first and the saved shell only offline', async () => {
    const { ask, net, stored } = worker();
    net.type = 'text/html';
    await ask('/dashboard?code=abc', { mode: 'navigate' });
    await ask('/brief', { mode: 'navigate' });
    expect(net.asked).toBe(2);
    expect(stored()).toEqual([`${SITE}/`]); // one shell, never an address with its query
    net.online = false;
    expect(await (await ask('/legal', { mode: 'navigate' }))!.text()).toBe('net');
  });

  it('passes a 404 on and saves neither it nor a non-HTML page', async () => {
    const { ask, net, stored } = worker();
    net.status = 404;
    net.type = 'text/html';
    expect((await ask('/nope', { mode: 'navigate' }))!.status).toBe(404);
    expect((await ask('/assets/gone.js'))!.status).toBe(404);
    net.status = 200;
    await ask('/assets/fallback.js'); // HTML where a file was asked for
    net.type = 'application/xml';
    await ask('/sitemap.xml', { mode: 'navigate' });
    expect(stored()).toEqual([]);
  });

  it('serves hashed files from the cache, keeps a bounded number, and refreshes the other files behind the saved copy', async () => {
    const { ask, net, stored } = worker();
    await ask('/assets/app-1.js');
    await ask('/assets/app-1.js');
    expect(net.asked).toBe(1);
    await ask('/favicon.svg');
    await ask('/favicon.svg');
    expect(net.asked).toBe(3);
    for (let i = 0; i < 260; i++) await ask(`/assets/chunk-${i}.js`);
    expect(stored().filter((url) => url.includes('/assets/'))).toHaveLength(200);
  });
});

describe('manifest and head', () => {
  const manifest = JSON.parse(file('public/manifest.webmanifest'));
  const html = file('index.html');

  it('opens the dashboard standalone, without locking the orientation, with icons that exist at their size', () => {
    expect([manifest.start_url, manifest.scope, manifest.display, manifest.orientation]).toEqual(['/dashboard', '/', 'standalone', undefined]);
    for (const { src, sizes } of [...manifest.icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
      const path = resolve(__dirname, '../public', `.${src}`);
      expect(existsSync(path), src).toBe(true);
      const png = readFileSync(path); // a PNG states its width and height at bytes 16 and 20
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
    }
    expect(manifest.icons.map((i: { purpose?: string }) => i.purpose)).toContain('maskable');
    for (const need of ['viewport-fit=cover', 'rel="manifest"', 'rel="apple-touch-icon"', 'name="theme-color"']) expect(html).toContain(need);
  });

  it('uses the room colours of the two moods', () => {
    const room = (css: string, mood: string) => css.match(new RegExp(`data-mood="${mood}"\\]\\{[^}]*?--rh-room:(#[0-9a-f]{6})`))![1];
    expect(ROOM.night).toBe(room(file('src/theme/site.css'), 'night'));
    expect(ROOM.day).toBe(room(file('src/kit/design.css'), 'day'));
    expect([manifest.theme_color, manifest.background_color]).toEqual([ROOM.night, ROOM.night]);
    expect(html).toContain(`<meta name="theme-color" content="${ROOM.night}" />`);
  });
});
