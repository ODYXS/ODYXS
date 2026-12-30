"""Geometry audit: measures the real pages in Chromium and fails when something is off centre, uneven, overflowing or overlapping.

Usage: npx vite --port 5199 (in another terminal), then  python scripts/geometry_audit.py [http://localhost:5199]
Needs `pip install playwright` and `python -m playwright install chromium`. Exit code 0 when clean, 1 with the list of failures.
It starts no server. Every /api/ request is answered here with made-up data. There is no sign-in to mock: the signed-in pages are
the dev ones (/dev/dashboard, /dev/newsletter), so the base URL must be a Vite dev server.

Pages: / , /dev/dashboard, /brief (signed out), /dev/newsletter (signed in), /legal and a 404, at 1440x900, 820x1180 and 390x844.

What is compared (tolerance 1px unless said):
(a) centred on the viewport's middle (innerWidth / 2): the top bar, the top nav pill (768px up), every line of a centred page headline,
    the footer pill, the phone's page pill and tools tray, the Ask AI / Ctrl+K bar. The bar, nav, headline, footer and dock pieces must
    also stay where they are (0.5px) when the Tools dock or the Ctrl+K bar opens.
(b) pairs: Ask AI | Tools (bottom offset, height, side inset); header brand | Night / Day switch (top, height);
    from 768px, at the bottom of the page, footer pill | Ask AI (bottom offset, height).
(c) same vertical centre: header brand, nav pill, switch, account button; the nav links; the phone row (search circle, page pill, tools
    circle); the icons of the page pill; the Ask AI and Tools icons; the icon cells of the open dock (768px up).
(e) phones: the corner bubbles of every page sit on one inset (12px) and one centre line (40px off the bottom), with the bottom bar (on "/",
    the dashboard and the brief) on the same centre; the bar's items stay inside the capsule.
(f) "/" on phones (390x844, 360x800, 360x740): on a first visit the headline card and the first card down to its button, the carousel arrows
    and dots, the two cookie buttons (40px tall, in a strip of 52px at most) and the bottom bar are all what a finger would hit
    (elementFromPoint), and the cookie strip is the floor of the window with the bar above it; the headline card and the
    first card have the same box before and after the choice; every card ends 12px or more above the bottom bar;
    the arrows over the carousel bring each card fully into view and mark it; at the end of the page no text lies under a corner bubble or the bar.
(g) the bottom bar on phones (390x844, 360x740): Home, Dashboard, Plan, Brief, 44px targets, labels not cut, exactly one current item on every
    page and dashboard tab; the dashboard's own tabs are on screen and 44px tall.
(h) the first-visit cookie strip slim (64px at most) and the portrait scrollable clear of it, level card descriptions, full and level market tile rows, one baseline for the
    Overview's figures.
(d) no horizontal overflow, and no two visible controls overlapping: at the top of the page, everything except page content passing
    under the floating toolbar; at the bottom, everything except page content passing under the top bar (so footer links are measured
    against the fixed toolbar, Tools closed and open). The phone's open tray is a dismissible overlay over the page: only its own
    controls are compared with each other there, the row under it still counts against the footer.
"""
import datetime, json, sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5199').rstrip('/')
VIEWPORTS = {'desktop': (1440, 900), 'tablet': (820, 1180), 'phone': (390, 844)}
# path, has the floating toolbar, has a centred headline
PAGES = [
    ('/', False, True),
    ('/dev/dashboard', True, False),
    ('/brief', True, False),  # "Daily Brief" is left aligned by design
    ('/dev/newsletter', True, False),
    ('/legal', False, True),
    ('/this-page-does-not-exist', False, True),
]
# the pages with the phone's bottom bar, and the item that is current on each
BAR = {'/': 'Home', '/dev/dashboard': 'Dashboard', '/brief': 'Brief', '/dev/newsletter': 'Brief'}
CONSENT = "localStorage.setItem('fh-consent', JSON.stringify({v:1,preferences:false,at:'2026-01-01T00:00:00Z'}))"

NOW = datetime.datetime.now(datetime.timezone.utc)
TODAY = NOW.date().isoformat()


def api(route):
    url = urlparse(route.request.url)
    path, query = url.path, parse_qs(url.query)
    symbols = [s for s in query.get('symbols', [''])[0].split(',') if s]
    stamp = NOW.isoformat()
    if path == '/api/fx':
        body = {'base': 'EUR', 'rates': {'EUR': 1, 'USD': 1.1, 'GBP': 0.85, 'CHF': 0.95, 'JPY': 160}, 'asOf': stamp, 'source': 'audit'}
    elif path == '/api/quotes':
        body = {'quotes': [{'symbol': s, 'price': 123.45, 'change': 1.2, 'changePct': 0.98, 'currency': 'USD', 'asOf': stamp, 'source': 'audit'} for s in symbols], 'errors': []}
    elif path == '/api/history':
        days = [(NOW - datetime.timedelta(days=d)).date().isoformat() for d in range(60, 0, -1)]
        body = {'series': [{'symbol': s, 'currency': 'USD', 'points': [{'t': t, 'c': 100 + i % 9} for i, t in enumerate(days)]} for s in symbols],
                'errors': [], 'range': query.get('range', ['1y'])[0], 'asOf': stamp}
    elif path == '/api/brief':
        body = {'generatedAt': stamp, 'windowHours': 24, 'mode': 'ai', 'formatter': 'gemini', 'takeaways': ['Rates were kept on hold.', 'Chipmakers rose.'], 'raw': [],
                'stories': [{'id': 's1', 'group': 'macro', 'headline': 'Rates unchanged', 'what': 'The central bank waited.', 'why': 'Rates move prices.', 'tickers': ['NVDA'],
                             'sources': [{'name': 'ECB', 'url': 'https://example.com/a'}]}]}
    elif path == '/api/earnings':
        body = {'status': 'ok', 'from': TODAY, 'to': TODAY, 'asOf': stamp, 'events': [{'symbol': 'NVDA', 'date': TODAY, 'epsEstimate': 0.9, 'hour': 'amc', 'quarter': 3, 'year': 2026}]}
    elif path == '/api/names':
        body = {'names': {s: s + ' Holdings' for s in symbols}, 'sectors': {}, 'errors': [], 'asOf': stamp}
    elif path == '/api/profiles':
        body = {'status': 'ok', 'countries': {}, 'currencies': {}, 'errors': [], 'asOf': stamp}
    elif path == '/api/search':
        body = {'results': [], 'asOf': stamp}
    elif path == '/api/recommendations':
        body = {'items': [], 'asOf': stamp, 'disclaimer': 'Informational only.'}
    else:
        return route.fulfill(status=503, content_type='application/json', body='{"error":"Not available in the audit."}')
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))


# boxes of everything that is measured; null / [] when it is not on screen
MEASURE = """() => {
  const seen = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const rect = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
  const all = (sel) => [...document.querySelectorAll(sel)].filter(seen).map((el) => rect(el.getBoundingClientRect()));
  const one = (sel) => all(sel)[0] ?? null;
  const lines = [];
  const h1 = [...document.querySelectorAll('main h1')].find(seen);
  if (h1 && getComputedStyle(h1).textAlign === 'center') {
    const range = document.createRange();
    range.selectNodeContents(h1);
    for (const r of [...range.getClientRects()].filter((r) => r.width > 1).sort((a, b) => a.top - b.top)) {
      const line = lines.find((l) => Math.min(l.b, r.bottom) - Math.max(l.t, r.top) > r.height / 2);
      if (line) Object.assign(line, { l: Math.min(line.l, r.left), r: Math.max(line.r, r.right), t: Math.min(line.t, r.top), b: Math.max(line.b, r.bottom) });
      else lines.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
  }
  return {
    vw: innerWidth, vh: innerHeight,
    bar: one('.topbar'), nav: one('.topbar .topnav'), navLinks: all('.topnav .nav-i'), brand: one('.topbar .brand'), mode: one('.topbar .seg'), account: one('.acct-btn'),
    headline: lines.map((l) => ({ ...l, x: (l.l + l.r) / 2 })),
    foot: one('.foot-in'), ask: one('.tb-ask'), toggle: one('.tb-toggle'), dock: one('.tb-dock'), pill: one('.tb nav.tabdock'), tray: one('#tb-tools'), bar_k: one('.qj-panel'),
    cornerL: one('.bub.at-l'), cornerR: one('.bub.at-r, .tb-toggle'), pillItems: all('.tb nav.tabdock a'), pillIcons: all('.tb nav.tabdock .ic'), askIcon: one('.tb-ask .ic'), toggleIcon: one('.tb-toggle .ic'), toolCells: all('.tb-tools .tb-tool .tb-ic'),
  };
}"""

# horizontal overflow and overlapping controls, each control tagged with its layer
COLLIDE = """() => {
  const clips = (n) => n !== document.body && n !== document.documentElement && getComputedStyle(n).overflowX !== 'visible';
  const name = (el) => {
    const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || '').trim().replace(/\\s+/g, ' ').slice(0, 32);
    return `${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].join('.') : ''} "${label}"`;
  };
  const wide = [];
  for (const el of document.querySelectorAll('body *:not(canvas)')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || (r.right <= innerWidth + 1 && r.left >= -1)) continue;
    let held = false;
    for (let n = el.parentElement; n && !held; n = n.parentElement) held = clips(n);
    if (!held && getComputedStyle(el).visibility !== 'hidden') wide.push(`${name(el)} spans ${Math.round(r.left)}..${Math.round(r.right)} of ${innerWidth}`);
  }
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) wide.push(`the page is ${root.scrollWidth - root.clientWidth}px wider than the window`);

  const controls = [];
  for (const el of document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="radio"],[role="tab"],[role="switch"],[role="option"]')) {
    const own = el.getBoundingClientRect();
    let box = { l: Math.max(own.left, 0), t: Math.max(own.top, 0), r: Math.min(own.right, innerWidth), b: Math.min(own.bottom, innerHeight) };
    let hidden = false;
    for (let n = el; n && n !== root && !hidden; n = n.parentElement) {
      const s = getComputedStyle(n);
      hidden = s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0 || n.hasAttribute('inert') || (s.position === 'absolute' && n.offsetWidth <= 1 && n.offsetHeight <= 1);
      if (n !== el && clips(n)) {
        const c = n.getBoundingClientRect();
        box = { l: Math.max(box.l, c.left), t: Math.max(box.t, c.top), r: Math.min(box.r, c.right), b: Math.min(box.b, c.bottom) };
      }
    }
    if (hidden || box.r - box.l <= 1 || box.b - box.t <= 1) continue;
    const layer = el.closest('.topbar') ? 'bar' : el.closest('#tb-tools') ? 'tools' : el.closest('.tb') ? 'row' : 'page';
    controls.push({ el, box, layer, name: name(el) });
  }
  const hits = [];
  controls.forEach((a, i) => controls.slice(i + 1).forEach((b) => {
    if (a.el.contains(b.el) || b.el.contains(a.el)) return;
    const w = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l);
    const h = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t);
    if (w > 1 && h > 1) hits.push({ a: a.name, b: b.name, la: a.layer, lb: b.layer, w: Math.round(w), h: Math.round(h) });
  }));
  return { wide: wide.slice(0, 8), hits };
}"""


class Audit:
    def __init__(self):
        self.count = 0
        self.fails = []
        self.where = ''

    def ok(self, cond, message):
        self.count += 1
        if not cond:
            self.fails.append(f'{self.where}: {message}')

    def centred(self, box, vw, label):
        off = box['x'] - vw / 2
        self.ok(abs(off) <= 1, f'{label} is {off:+.1f}px off the viewport centre')

    def same(self, values, label, tol=1):
        if len(values) > 1:
            self.ok(max(values) - min(values) <= tol, f'{label} differ by {max(values) - min(values):.1f}px ({", ".join(f"{v:.1f}" for v in values)})')

    def landmarks(self, m, device, toolbar, headline, bar):
        vw, phone = m['vw'], device == 'phone'
        want = ['bar', 'foot', 'brand', 'mode'] + ([] if phone else ['nav']) + (['ask', 'toggle'] + ([] if phone else ['dock']) if toolbar else [])
        want += ['pill', 'cornerL', 'cornerR'] if phone and bar else []
        for key in want:
            self.ok(m[key] is not None, f'{key} is not on screen')
        if headline:
            self.ok(len(m['headline']) > 0, 'no centred headline found')
        for key, label in (('bar', 'top bar'), ('nav', 'nav pill'), ('foot', 'footer pill'), ('pill', 'phone page pill'), ('tray', 'phone tools tray')):
            if m[key] and (key not in ('pill', 'tray') or phone):
                self.centred(m[key], vw, label)
        for i, line in enumerate(m['headline']):
            self.centred(line, vw, f'headline line {i + 1}')
        if phone:
            for key, side in (('cornerL', lambda b: b['l']), ('cornerR', lambda b: vw - b['r'])):
                if m[key]:
                    self.same([12, side(m[key])], f'{key} side inset (12px)')
                    self.same([40, m['vh'] - m[key]['y']], f'{key} centre above the bottom (40px)')
            if m['pill']:
                out = [b for b in m['pillItems'] if b['l'] < m['pill']['l'] or b['r'] > m['pill']['r'] or b['t'] < m['pill']['t'] or b['b'] > m['pill']['b']]
                self.ok(not out, f'{len(out)} page pill item(s) reach outside the capsule')

    def shift(self, before, after, opened):
        for key in ('bar', 'nav', 'foot', 'pill', 'ask', 'toggle'):
            a, b = before[key], after[key]
            # the desktop toggle is the dock's own last button: it shrinks to a circle when the dock opens
            if a and b and not (key == 'toggle' and opened == 'Tools'):
                self.ok(abs(a['x'] - b['x']) <= 0.5, f'{key} shifts {b["x"] - a["x"]:+.1f}px when {opened} opens')
        for i, (a, b) in enumerate(zip(before['headline'], after['headline'])):
            self.ok(abs(a['x'] - b['x']) <= 0.5, f'headline line {i + 1} shifts {b["x"] - a["x"]:+.1f}px when {opened} opens')

    def pairs(self, m, device):
        ask, right = m['ask'], m['toggle'] if device == 'phone' else m['dock']
        if ask and right:
            self.same([m['vh'] - ask['b'], m['vh'] - right['b']], 'Ask AI | Tools bottom offsets')
            self.same([ask['h'], right['h']], 'Ask AI | Tools heights')
            self.same([ask['l'], m['vw'] - right['r']], 'Ask AI | Tools side insets')
        if m['brand'] and m['mode']:
            self.same([m['brand']['t'], m['mode']['t']], 'brand | Night / Day tops')
            self.same([m['brand']['h'], m['mode']['h']], 'brand | Night / Day heights')

    def siblings(self, m, device):
        self.same([m[k]['y'] for k in ('brand', 'nav', 'mode', 'account') if m[k]], 'header items: vertical centres')
        self.same([b['y'] for b in m['navLinks']], 'nav links: vertical centres')
        self.same([b['y'] for b in m['pillIcons']], 'page pill icons: vertical centres')
        self.same([m[k]['y'] for k in ('askIcon', 'toggleIcon') if m[k]], 'Ask AI and Tools icons: vertical centres')
        if device == 'phone':
            self.same([m[k]['y'] for k in ('cornerL', 'pill', 'cornerR') if m[k]], 'phone row pieces: vertical centres')
        elif m['toolCells']:
            cells = m['toolCells'] + ([m['toggleIcon']] if m['toggleIcon'] else [])
            axis, way = ('x', 'horizontal') if device == 'tablet' else ('y', 'vertical')  # the dock is a column below 900px
            self.same([b[axis] for b in cells], f'dock icons: {way} centres')

    def collide(self, page, skip, state):
        found = page.evaluate(COLLIDE)
        self.ok(not found['wide'], f'horizontal overflow ({state}): {"; ".join(found["wide"])}')
        hits = [h for h in found['hits'] if not skip({h['la'], h['lb']})]
        self.ok(not hits, f'overlapping controls ({state}): ' + '; '.join(f'{h["a"]} x {h["b"]} by {h["w"]}x{h["h"]}px' for h in hits[:6]))


def scroll(page, bottom):
    for _ in range(2):  # twice: content that arrives late makes the page taller
        page.evaluate('(y) => window.scrollTo({ top: y, behavior: "instant" })', 100000 if bottom else 0)
        page.wait_for_timeout(200)


# what is allowed to overlap, by the pair of layers
def at_top(layers):
    return layers in ({'page', 'row'}, {'page', 'tools'})


def at_bottom(layers):
    return layers == {'page', 'bar'}


def at_bottom_tray(layers):
    return layers in ({'page', 'bar'}, {'page', 'tools'})


def run_page(audit, page, device, path, toolbar, headline):
    audit.where = f'{device} {path}'
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(BASE + path, wait_until='networkidle')
    page.wait_for_selector('.foot-in')
    page.evaluate('() => document.fonts.ready.then(() => null)')
    page.wait_for_timeout(600)

    closed = page.evaluate(MEASURE)
    audit.landmarks(closed, device, toolbar, headline, path in BAR)
    audit.pairs(closed, device)
    audit.siblings(closed, device)
    audit.collide(page, at_top, 'top of page')

    if toolbar and closed['toggle']:
        page.click('.tb-toggle')
        page.wait_for_selector('#tb-tools')
        page.wait_for_timeout(300)
        opened = page.evaluate(MEASURE)
        audit.where = f'{device} {path} (Tools open)'
        audit.landmarks(opened, device, toolbar, headline, path in BAR)
        audit.siblings(opened, device)
        audit.shift(closed, opened, 'Tools')
        audit.collide(page, at_top, 'top of page')
        scroll(page, True)
        audit.collide(page, at_bottom_tray if device == 'phone' else at_bottom, 'bottom of page')
        page.keyboard.press('Escape')
        page.wait_for_selector('#tb-tools', state='detached')
        scroll(page, False)

    audit.where = f'{device} {path} (Ctrl+K open)'
    before = page.evaluate(MEASURE)
    page.keyboard.press('Control+k')
    page.wait_for_selector('.qj-panel')
    page.wait_for_timeout(300)
    search = page.evaluate(MEASURE)
    audit.ok(search['bar_k'] is not None, 'the Ctrl+K bar did not open')
    if search['bar_k']:
        audit.centred(search['bar_k'], search['vw'], 'Ctrl+K bar')
    audit.shift(before, search, 'Ctrl+K')
    page.keyboard.press('Escape')
    page.wait_for_selector('.qj-panel', state='detached')

    audit.where = f'{device} {path}'
    scroll(page, True)
    bottom = page.evaluate(MEASURE)
    audit.collide(page, at_bottom, 'bottom of page')
    if bottom['foot']:
        audit.centred(bottom['foot'], bottom['vw'], 'footer pill (bottom of page)')
    if device != 'phone' and toolbar and bottom['foot'] and bottom['ask']:
        audit.same([bottom['vh'] - bottom['foot']['b'], bottom['vh'] - bottom['ask']['b']], 'footer pill | Ask AI bottom offsets')
        audit.same([bottom['foot']['h'], bottom['ask']['h']], 'footer pill | Ask AI heights')
    audit.ok(not errors, f'page errors: {errors[:3]}')


# whether the middle of each match is what a finger would hit there
HIT = """(sel) => [...document.querySelectorAll(sel)].map((el) => {
  const r = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
})"""

BAR_ITEMS = """() => [...document.querySelectorAll('.tb nav.tabdock a')].map((a) => {
  const r = a.getBoundingClientRect(), s = a.querySelector('span');
  return { label: s.textContent, w: r.width, h: r.height, cut: s.scrollWidth > s.clientWidth, current: a.getAttribute('aria-current') === 'page' };
})"""


def check_bar(audit, page, current):
    items = page.evaluate(BAR_ITEMS)
    labels = [i['label'] for i in items]
    audit.ok(labels == ['Home', 'Dashboard', 'Plan', 'Brief'], f'bottom bar items {labels}')
    marked = [i['label'] for i in items if i['current']]
    audit.ok(marked == [current], f'current bar item(s) {marked} at {page.url}, expected {current}')
    audit.ok(all(i['w'] >= 44 and i['h'] >= 44 for i in items), f'a bar target is under 44px: {[(round(i["w"]), round(i["h"])) for i in items]}')
    audit.ok(not [i for i in items if i['cut']], f'bar labels cut: {[i["label"] for i in items if i["cut"]]}')
    try:  # a page transition still running covers everything: give it time to end
        page.wait_for_function(f"({HIT})('.tb nav.tabdock a').every(Boolean)", timeout=3000)
    except Exception:
        pass  # reported just below
    hit = page.evaluate(HIT, '.tb nav.tabdock a')
    audit.ok(all(hit), f'bar items covered at {page.url}: {hit}')


def bar_phone(audit, browser, width, height):
    audit.where = f'phone {width}x{height} bottom bar'
    context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=True, has_touch=True, reduced_motion='reduce')
    context.add_init_script(CONSENT)
    context.route(lambda url: urlparse(url).path.startswith('/api/'), api)
    page = context.new_page()

    def press(locator, current):
        locator.click()
        page.wait_for_timeout(400)
        check_bar(audit, page, current)

    def item(label):
        return page.locator('.tb nav.tabdock a', has_text=label)

    try:
        page.goto(BASE + '/', wait_until='networkidle')
        check_bar(audit, page, 'Home')
        for label in ('Dashboard', 'Plan', 'Brief', 'Home'):  # the real pages, signed out
            press(item(label), label)

        page.goto(BASE + '/dev/dashboard', wait_until='networkidle')
        tabs = page.locator('.dash-tabs [role="tab"]')
        heights = [round(b['height']) for b in (tabs.nth(i).bounding_box() for i in range(tabs.count())) if b]
        audit.ok(len(heights) == 3 and min(heights) >= 44, f'dashboard tabs on a phone: heights {heights}')  # My Plan is on the bar only
        for name, current in (('Holdings', 'Dashboard'), ('Watchlist', 'Dashboard'), ('Overview', 'Dashboard')):
            press(page.get_by_role('tab', name=name), current)
            audit.ok(page.get_by_role('tab', name=name).get_attribute('aria-selected') == 'true', f'the {name} tab did not open')
        press(item('Plan'), 'Plan')
        audit.ok(tabs.count() == 0, f'{tabs.count()} dashboard tabs on the Plan view')
        press(item('Dashboard'), 'Dashboard')
        audit.ok(page.get_by_role('tab', name='Overview').get_attribute('aria-selected') == 'true', 'Dashboard does not leave My Plan')
    except Exception as e:
        audit.ok(False, f'could not be audited: {str(e).splitlines()[0]}')
    context.close()
    print(f'phone    bottom bar {width}x{height}', flush=True)


# the rows of the first card down to its button, and those where a corner or the middle belongs to something over the card (cookie card, bar, screen edge).
# "Inside the card", not inside the row: the card's stretched link lies over its rows.
CARD_ROWS = """() => {
  const card = document.querySelector('.dc-card');
  const rows = [...card.querySelectorAll('.dc-head h2, .dc-head p, .dc-act a')];
  const covered = rows.filter((el) => {
    const r = el.getBoundingClientRect();
    return ![[r.left + 4, r.top + 2], [r.left + r.width / 2, r.top + r.height / 2], [r.right - 4, r.bottom - 2]].every(([x, y]) => card.contains(document.elementFromPoint(x, y)));
  });
  return { count: rows.length, covered: covered.map((el) => el.textContent.trim().slice(0, 32) || el.getAttribute('class')) };
}"""

# text lines of the page and the footer that lie under a corner bubble or the bottom bar
UNDER_BUBBLES = """() => {
  const bubs = [...document.querySelectorAll('.bub.at-l, .bub.at-r, .tb nav.tabdock')].map((b) => b.getBoundingClientRect());
  const found = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.trim() || !n.parentElement.closest('main, footer')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width > 1 && bubs.some((b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)) found.push(n.textContent.trim().slice(0, 32));
    }
  }
  return found;
}"""


def home_phone(audit, browser, width, height):
    audit.where = f'phone {width}x{height} / (first visit)'
    context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=True, has_touch=True, reduced_motion='reduce')
    context.route(lambda url: urlparse(url).path.startswith('/api/'), api)
    page = context.new_page()
    try:
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_selector('.cc')
        page.evaluate('() => document.fonts.ready.then(() => null)')
        page.wait_for_timeout(600)
        go, cc = page.locator('.dc-go').first.bounding_box(), page.locator('.cc').bounding_box()
        audit.ok(go['y'] + go['height'] <= cc['y'], f'the first button ends at {go["y"] + go["height"]:.0f}px, under the cookie card from {cc["y"]:.0f}px')
        nav, pill = page.locator('.dc-nav').bounding_box(), page.locator('.tb nav.tabdock').bounding_box()
        audit.ok(nav['y'] + nav['height'] <= cc['y'], f'the dots end at {nav["y"] + nav["height"]:.0f}px, under the cookie card from {cc["y"]:.0f}px')
        audit.ok(pill['y'] + pill['height'] <= cc['y'], f'the bar ends at {pill["y"] + pill["height"]:.0f}px, under the cookie strip from {cc["y"]:.0f}px')
        audit.ok(page.evaluate(HIT, '.dc-go')[0], 'the first card button cannot be tapped')
        rows = page.evaluate(CARD_ROWS)
        audit.ok(rows['count'] == 3 and not rows['covered'], f'card 1 rows covered on a first visit ({rows["count"]} measured): {rows["covered"]}')
        hero = page.locator('.dc-hero').bounding_box()
        audit.ok(hero['y'] + hero['height'] <= cc['y'], f'the headline card ends at {hero["y"] + hero["height"]:.0f}px, under the cookie card from {cc["y"]:.0f}px')
        heights = [round(b.bounding_box()['height']) for b in page.locator('.cc-b').all()]
        audit.ok(len(heights) == 2 and min(heights) >= 40, f'two cookie buttons of 40px or more expected: {heights}')
        audit.ok(cc['height'] <= 52, f'the first-visit cookie bar is {cc["height"]:.0f}px tall')
        for sel in ('.dc-nav button', '.cc-b', '.bub.at-l'):
            hit = page.evaluate(HIT, sel)
            audit.ok(hit and all(hit), f'{sel} covered on a first visit: {hit}')
        check_bar(audit, page, 'Home')

        card_box = lambda: [page.locator(sel).first.bounding_box() for sel in ('.dc-hero', '.dc-card')]
        before = card_box()
        page.get_by_role('button', name='Essential').click()
        page.wait_for_selector('.cc', state='detached')
        page.wait_for_timeout(300)
        for name, a, b in zip(('headline card', 'first card'), before, card_box()):
            audit.ok(all(abs(a[k] - b[k]) <= 0.5 for k in a), f'the {name} moves with the cookie choice: {a} then {b}')
        low = max(c['y'] + c['height'] for c in (card.bounding_box() for card in page.locator('.dc-card').all()))
        pill = page.locator('.tb nav.tabdock').bounding_box()  # the strip is gone: the bar is back at its own height
        audit.ok(low <= pill['y'] - 12, f'the cards end at {low:.0f}px, the bottom bar starts at {pill["y"]:.0f}px')
        for control, card in (('.dc-next', 2), ('.dc-next', 3), ('.dc-prev', 2), ('.dc-dot >> nth=0', 1)):
            page.focus(control)
            page.keyboard.press('Enter')
            page.wait_for_timeout(300)
            box = page.locator('.dc-card').nth(card - 1).bounding_box()
            audit.ok(box['x'] >= 0 and box['x'] + box['width'] <= width, f'card {card} is not fully in view after {control}')
            current = page.evaluate("() => [...document.querySelectorAll('.dc-dot')].findIndex((d) => d.getAttribute('aria-current')) + 1")
            audit.ok(current == card, f'dot {current} is marked after {control}, expected {card}')
            audit.ok(page.evaluate('() => document.documentElement.scrollWidth <= document.documentElement.clientWidth'), f'the page scrolls sideways after {control}')
        scroll(page, True)
        under = page.evaluate(UNDER_BUBBLES)
        audit.ok(not under, f'text under a corner bubble or the bar at the end of the page: {under[:4]}')
    except Exception as e:
        audit.ok(False, f'could not be audited: {str(e).splitlines()[0]}')
    context.close()
    print(f'phone    / {width}x{height} first visit', flush=True)


def rows_click(audit, browser, width, height):
    # motion on: a press effect once shrank the row's hit area mid-click, which a reduced-motion run cannot see
    audit.where = f'{width}x{height} watchlist row click'
    context = browser.new_context(viewport={'width': width, 'height': height})
    context.add_init_script(CONSENT)
    context.route(lambda url: urlparse(url).path.startswith('/api/'), api)
    page = context.new_page()
    try:
        page.goto(BASE + '/dev/dashboard?tab=watchlist', wait_until='networkidle')
        page.wait_for_selector('li.wl-row')
        for part in ('.wl-go', '.wl-fig'):
            page.evaluate("document.querySelector('li.wl-row').scrollIntoView({block: 'center'})")
            page.wait_for_timeout(800)
            box = page.locator('li.wl-row').first.locator(part).bounding_box()
            page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2, delay=200)
            page.wait_for_timeout(1500)
            audit.ok(page.locator('[role=dialog]').count() > 0, f'a click on {part} opens nothing')
            page.keyboard.press('Escape')
            page.wait_for_timeout(900)
    except Exception as e:
        audit.ok(False, f'could not be audited: {str(e).splitlines()[0]}')
    context.close()


# tiles of one card: every row full, and in each row one top for the values and one for the changes
MK_GRIDS = """() => [...document.querySelectorAll('.mk-grid')].map((g) => {
  const rows = {};
  for (const tile of g.children) (rows[Math.round(tile.getBoundingClientRect().top)] ||= []).push(tile);
  const level = (sel) => Object.values(rows).every((row) => new Set(row.map((t) => Math.round(t.querySelector(sel).getBoundingClientRect().top))).size === 1);
  return { sizes: Object.values(rows).map((r) => r.length), dead: g.getBoundingClientRect().right - Math.max(...[...g.children].map((c) => c.getBoundingClientRect().right)), level: level('.mk-value') && level('.mk-change') };
})"""

# the baseline of every headline figure of the Overview, by the row of the band it is in
KPI_BASELINES = """() => [...document.querySelectorAll('.dash-band .dash-stat')].filter((s) => s.getClientRects().length).map((s) => {
  const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block;width:0;height:0';
  s.querySelector('.dash-stat-num').appendChild(probe);
  const y = probe.getBoundingClientRect().top; probe.remove();
  return [Math.round(s.getBoundingClientRect().top), y];
})"""


def alignment(audit, browser, width, height):
    audit.where = f'{width}x{height} alignment'
    phone = width < 700
    stamp = NOW.isoformat()
    figure = lambda s: {'symbol': s, 'name': s, 'value': 123.4, 'change': 0.01, 'day': 0.4, 'month': 1, 'ytd': 2, 'spark': [1, 2, 3], 'asOf': stamp, 'open': False}

    def fake(route):
        path = urlparse(route.request.url).path
        if path == '/api/markets/overview':
            body = {'indices': [figure(s) for s in ('^GSPC', '^NDX', '^FCHI', '^STOXX50E', '^FTSE', '^N225')],
                    'gauges': [figure(s) for s in ('^TNX', '^VIX', 'EURUSD=X', 'GC=F', 'BZ=F', 'BTC-USD')], 'sectors': [], 'movers': None, 'asOf': stamp}
        elif path == '/api/fx':  # every currency, or the Overview shows dashes
            body = {'base': 'EUR', 'rates': dict({k: 1.3 for k in 'USD GBP JPY KRW CHF CAD AUD CNY INR SEK NOK DKK SGD HKD'.split()}, EUR=1), 'asOf': stamp, 'source': 'audit'}
        else:
            return api(route)
        route.fulfill(status=200, content_type='application/json', body=json.dumps(body))

    try:
        context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=phone, has_touch=phone, reduced_motion='reduce')
        context.route(lambda url: urlparse(url).path.startswith('/api/'), fake)
        page = context.new_page()

        # first visit: the cookie strip is slim, and the end of the page is clear of it
        page.goto(BASE + '/', wait_until='networkidle')
        page.wait_for_selector('.cc')
        page.wait_for_timeout(600)
        tall = page.locator('.cc').bounding_box()['height']
        audit.ok(tall <= 64, f'the first-visit cookie strip is {tall:.0f}px tall')
        scroll(page, True)
        cc, photo = page.locator('.cc').bounding_box(), page.locator('.dc-photo').bounding_box()
        audit.ok(photo['y'] + photo['height'] <= cc['y'], f'at the end of the page the portrait ends at {photo["y"] + photo["height"]:.0f}px, under the cookie strip from {cc["y"]:.0f}px')
        scroll(page, False)
        tops = [round(b['y']) for b in (page.locator('.dc-head p').nth(i).bounding_box() for i in range(2 if width < 1025 else 3))] if not phone else []
        audit.same(tops, 'card descriptions: tops')

        context.add_init_script(CONSENT)
        page.goto(BASE + '/brief', wait_until='networkidle')
        page.get_by_role('tab', name='Markets').click()
        page.wait_for_selector('.mk-grid')
        columns = 2 if width < 640 else 3 if width < 1121 else 6
        for grid in page.evaluate(MK_GRIDS):
            audit.ok(grid['sizes'] == [columns] * (6 // columns), f'market tiles per row {grid["sizes"]}, expected {columns}')
            audit.ok(grid['dead'] <= 1, f'{grid["dead"]:.0f}px empty right of the market tiles')
            audit.ok(grid['level'], 'market tile values or changes are not level within a row')

        page.goto(BASE + '/dev/dashboard', wait_until='networkidle')
        page.wait_for_selector('.dash-band .an')
        page.wait_for_timeout(600)
        rows = {}
        for top, baseline in page.evaluate(KPI_BASELINES):
            rows.setdefault(top, []).append(baseline)
        for values in rows.values():
            audit.same(values, 'Overview figures: baselines')
        context.close()
    except Exception as e:
        audit.ok(False, f'could not be audited: {str(e).splitlines()[0]}')
    print(f'alignment {width}x{height}', flush=True)


def main():
    audit = Audit()
    with sync_playwright() as pw:
        # real scrollbars: they are what moves a centred thing off the middle
        browser = pw.chromium.launch(ignore_default_args=['--hide-scrollbars'])
        for device, (width, height) in VIEWPORTS.items():
            phone = device == 'phone'
            context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=phone, has_touch=phone, reduced_motion='reduce')
            context.add_init_script(CONSENT)
            context.route(lambda url: urlparse(url).path.startswith('/api/'), api)
            for path, toolbar, headline in PAGES:
                page = context.new_page()
                try:
                    run_page(audit, page, device, path, toolbar, headline)
                except Exception as e:  # a page that cannot be driven is a failure, and the others still run
                    audit.ok(False, f'could not be audited: {str(e).splitlines()[0]}')
                page.close()
                print(f'{device:8} {path}', flush=True)
            context.close()
        for width, height in ((390, 844), (360, 740)):
            home_phone(audit, browser, width, height)
            bar_phone(audit, browser, width, height)
        home_phone(audit, browser, 360, 800)
        for width, height in ((390, 844), (1440, 900)):
            rows_click(audit, browser, width, height)
        for width, height in VIEWPORTS.values():
            alignment(audit, browser, width, height)
        browser.close()
    print()
    for line in audit.fails:
        print('FAIL', line)
    print(f'geometry audit: {audit.count} checks, {len(audit.fails)} failures ({len(PAGES)} pages x {len(VIEWPORTS)} viewports, {BASE})')
    return 1 if audit.fails else 0


if __name__ == '__main__':
    sys.exit(main())
