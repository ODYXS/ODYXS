// The installed-app side of the site: <meta name="theme-color"> follows the room colour of the mood, a line says when the browser is offline, and
// production builds register the service worker (public/sw.js).
// --rh-room of each mood (theme/site.css Night, kit/design.css Day); tests/pwa.test.ts keeps them equal. Read as constants: the token itself eases
// for .7s after a switch, so its computed value is not the new colour yet.
export const ROOM = { night: '#0b1324', day: '#e6e9f1' };

export const startPwa = () => {
  const root = document.documentElement;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const paint = () => { if (meta) meta.content = root.dataset.mood === 'day' ? ROOM.day : ROOM.night; };
  paint();
  addEventListener('rh:mood', paint); // design.js sends it on every change of data-mood

  // in the page from the start and empty while online, so screen readers announce the text when it arrives
  const line = document.createElement('p');
  line.className = 'offline';
  line.setAttribute('role', 'status');
  document.body.append(line);
  const say = () => { line.textContent = navigator.onLine ? '' : 'You are offline. Prices and changes need a connection.'; };
  say();
  addEventListener('online', say);
  addEventListener('offline', say);

  if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
};
