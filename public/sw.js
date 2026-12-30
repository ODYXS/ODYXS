// ODYXS service worker: keeps copies of the site's own public files (page shell, scripts, styles, icons) so the installed app opens without a
// network. A page or dialog that loads on demand (src/lib/onDemand.tsx, the lazy routes) is kept once it has been fetched. It never answers or stores /api/*, another origin (Supabase, fonts), a request that is not a GET or one with an Authorization header:
// those go to the network as if there were no worker.
// A new deploy: pages are network-first, so the next load or reload gets the new HTML and, through it, the new hashed files.
// Change VERSION when the rules below change: the old caches are then deleted.
const VERSION = 'v1';
const SHELL = `odyxs-shell-${VERSION}`;   // the page shell, under '/', and the unhashed static files
const ASSETS = `odyxs-assets-${VERSION}`;  // hashed build files: one name is always the same content
const KEEP = 200;                          // hashed files kept (several builds of about 55): the oldest drop out, so one build must fit with room to spare

const isHtml = (res) => (res.headers.get('Content-Type') || '').includes('text/html');
const isFile = (res) => res.status === 200 && !isHtml(res);
const saved = (name, key) => caches.match(key, { cacheName: name, ignoreVary: true });

const put = async (name, key, res) => {
  const cache = await caches.open(name);
  await cache.put(key, res);
  if (name === ASSETS) for (const old of (await cache.keys()).slice(0, -KEEP)) await cache.delete(old);
};

// the shell and the files it names, so the app opens offline after the first visit
const precache = async () => {
  const page = await fetch('/', { cache: 'no-cache' });
  if (page.status !== 200) throw new Error('no page shell');
  const files = [...(await page.clone().text()).matchAll(/(?:src|href)="(\/(?:assets|kit)\/[^"]+)"/g)].map((m) => m[1]);
  const shell = await caches.open(SHELL);
  await shell.put('/', page);
  await shell.addAll(['/favicon.svg', ...files.filter((f) => f.startsWith('/kit/'))]);
  await (await caches.open(ASSETS)).addAll(files.filter((f) => f.startsWith('/assets/')));
};

self.addEventListener('install', (event) => event.waitUntil(precache().then(() => self.skipWaiting())));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('odyxs-') && name !== SHELL && name !== ASSETS) await caches.delete(name);
  await self.clients.claim();
})()));

// network first; the saved shell only when there is no network. A 404 or an error page is passed on as it is and never saved.
const page = async (event) => {
  try {
    const res = await fetch(event.request);
    if (res.status === 200 && isHtml(res)) event.waitUntil(put(SHELL, '/', res.clone()));
    return res;
  } catch (err) {
    const shell = await saved(SHELL, '/');
    if (shell) return shell;
    throw err;
  }
};

// cache first
const hashed = async (event) => {
  const hit = await saved(ASSETS, event.request);
  if (hit) return hit;
  const res = await fetch(event.request);
  if (isFile(res)) event.waitUntil(put(ASSETS, event.request, res.clone()));
  return res;
};

// the saved copy at once, refreshed behind it
const stale = async (event) => {
  const hit = await saved(SHELL, event.request);
  const update = fetch(event.request).then(async (res) => {
    if (isFile(res)) await put(SHELL, event.request, res.clone());
    return res;
  });
  if (!hit) return update;
  event.waitUntil(update.catch(() => {}));
  return hit;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/api(\/|$)/i.test(url.pathname)) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(hashed(event));
  else if (/\.(js|css|png|jpg|svg|webmanifest|woff2)$/.test(url.pathname)) event.respondWith(stale(event));
});
