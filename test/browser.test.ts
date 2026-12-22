// The fixture pages built as an app (sinter with the library, temper with its icons) and used in Chromium under a
// strict CSP (`script-src 'self'`, `style-src 'self'`, Trusted Types; below), against a small API: a mouse drag and a
// keyboard move trigger the page's action (PUT /api/tasks/order), a refused order goes back and the page says so, a
// touch drag from the handle works, and an API of another shape gets its own body. Any CSP violation,
// console error or page error fails the test.
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { chromium, devices, firefox, webkit, type Browser, type BrowserContextOptions, type Page } from 'playwright';

/** The engine: BROWSER=chromium (default), firefox or webkit (Safari's). CI runs all three. */
const engine = { chromium, firefox, webkit }[(process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit'];
if (!engine) throw new Error(`BROWSER must be chromium, firefox or webkit, not ${process.env.BROWSER}`);
/** A phone: touch, a narrow screen (Firefox has no mobile mode, only touch at that size). */
const phone: BrowserContextOptions = engine === firefox ? (({ isMobile: _, ...rest }) => rest)(devices['Pixel 7']) : devices['Pixel 7'];
import sinter from '@tiaforge-ui/sinter/vite';
import temper from '@tiaforge-ui/temper/vite';
import { app, PKG } from './app.js';

// what a sinter app with temper's icons needs and no more: sinter's Speculation Rules (this app has no swaps) and temper's
// icons, which are data: SVG masks
// no inline script at all (the app is built without sinter's prefetching, whose speculation rules are inline and need
// a keyword WebKit does not know)
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; require-trusted-types-for 'script'";
const a = app();
const dist = join(a.root, 'dist');
const START = [{ id: 'a', title: 'Alpha', rank: 0 }, { id: 'b', title: 'Beta', rank: 1 }, { id: 'c', title: 'Gamma', rank: 2 }];
let tasks = structuredClone(START);
const CARDS = [
  { id: 'a', title: 'Alpha', status: 'todo', rank: 0 }, { id: 'b', title: 'Beta', status: 'todo', rank: 1 },
  { id: 'c', title: 'Gamma', status: 'doing', rank: 0 },
];
let cards = structuredClone(CARDS);
let refuse = false;
const CONTACTS = [{ id: '1', name: 'Alice Ames', email: 'alice@x.org' }, { id: '2', name: 'Bob Alder', email: 'bob@x.org' }];
/** the combobox's queries, in order; its answers wait `slow` ms */
const asked: string[] = [];
let slow: (q: string) => number = () => 0;
/** the files sent to /api/files, in order; each is answered by its turn in `answers`, called with the status */
const files: string[] = [];
const answers: Array<(status: number) => void> = [];
const writes: Array<[string, string, unknown]> = [];
let server: Server;
let base: string;
let browser: Browser;

beforeAll(async () => {
  await build({
    root: a.root, logLevel: 'silent',
    plugins: [
      sinter({ libraries: ['@tiavision/sinter-alloy'], prefetch: false }),
      temper({ paths: [join(PKG, 'sinter/components'), a.root], icons: { lucide: true } }),
    ],
    build: {
      outDir: dist, emptyOutDir: true,
      rollupOptions: { input: Object.fromEntries(['index', 'manual', 'text', 'board', 'board-state', 'split', 'dates', 'palette', 'virtual', 'drop', 'nested', 'combobox', 'multiselect', 'tabs', 'upload'].map((n) => [n, join(a.root, `${n}.html`)])) },
    },
  });
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = (status: number, v: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v)); };
      if (url.pathname === '/api/tasks' && req.method === 'GET') return json(200, tasks);
      if (url.pathname === '/api/cards' && req.method === 'GET') return json(200, cards);
      if (url.pathname === '/api/contacts') return json(200, CONTACTS);
      if (url.pathname === '/api/names' || url.pathname === '/api/suggest-addrs') {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        asked.push(q);
        const answer = url.pathname === '/api/names' ? ['Ann', 'Anna', 'Ben'].filter((n) => n.toLowerCase().startsWith(q))
          : { addrs: ['alice@x.org', 'alfred@y.org'].filter((n) => n.includes(q)) };
        return void setTimeout(() => json(q === 'boom' ? 500 : 200, answer), slow(q));
      }
      if (url.pathname === '/api/people') {
        const limit = Number(url.searchParams.get('limit') ?? 100), after = url.searchParams.get('after');
        const from = after ? Number(after.slice(1)) + 1 : 0;
        const people = Array.from({ length: Math.max(0, Math.min(limit, 2000 - from)) }, (_, i) => {
          const n = from + i;
          return { id: `p${n}`, name: `Person ${n}`, note: n % 7 === 0 ? 'A longer row: a note that makes this one taller than the others.' : null };
        });
        return json(200, { people, total: 2000 });
      }
      if (url.pathname === '/api/commands') {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        asked.push(q);
        return json(200, [{ id: 'inv', label: 'Invoice #2405', href: '/split/', group: 'Messages' }, { id: 'team', label: 'Team sync', group: 'Events' }]
          .filter((c) => c.label.toLowerCase().includes(q)));
      }
      if (url.pathname === '/api/files') {
        files.push(`${/filename="([^"]*)"/.exec(body)?.[1]} ${/name="note"\r\n\r\n(.*)\r\n/.exec(body)?.[1]}`);
        return void answers.push((status) => json(status, status === 200 ? { ok: true } : { error: 'Disk full' }));
      }
      if (url.pathname.startsWith('/api/')) {
        writes.push([req.method!, url.pathname, body ? JSON.parse(body) : null]);
        if (refuse) return json(500, { error: 'no' });
        if (url.pathname === '/api/cards/order') {
          const { group, order } = JSON.parse(body) as { group: string; order: string[] };
          cards = [...cards.filter((c) => !order.includes(c.id)), ...order.map((id, rank) => ({ ...cards.find((c) => c.id === id)!, status: group, rank }))];
          return json(200, { cards });
        }
        if (url.pathname === '/api/tasks/order') {
          const order = (JSON.parse(body) as { order: string[] }).order;
          tasks = order.map((id, rank) => ({ ...tasks.find((t) => t.id === id)!, rank }));
          return json(200, { tasks });
        }
        res.statusCode = 204;
        return res.end();
      }
      let path = url.pathname;
      if (path.endsWith('/')) path += 'index.html';
      try {
        const file = readFileSync(join(dist, path));
        const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream';
        res.setHeader('Content-Type', type);
        // the split's first frame needs its style attribute (alloy-split.html, "CSP"); `?strict` serves it without
        if (type === 'text/html') res.setHeader('Content-Security-Policy', path.startsWith('/split/') && !url.searchParams.has('strict') ? CSP + "; style-src-attr 'unsafe-inline'" : CSP);
        res.end(file);
      } catch { res.statusCode = 404; res.end(); }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  browser = await engine.launch();
}, 180_000);
afterAll(async () => {
  await browser?.close();
  server?.close();
  if (!process.env.KEEP_APP) a.remove();
});
beforeEach(() => {
  tasks = structuredClone(START);
  cards = structuredClone(CARDS);
  refuse = false;
  writes.length = 0;
  asked.length = 0;
  files.length = 0;
  answers.length = 0;
  slow = () => 0;
});

/** a tab on `path` that records policy violations and console and page errors */
async function open(path: string, options = {}): Promise<{ page: Page; check: () => Promise<void> }> {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  const errors: string[] = [];
  // Chromium's note when a navigation (a range written to the URL twice in a row, a link followed from the palette)
  // interrupts the last one's view transition: the page is right, the transition is skipped. It comes as a console
  // error or, as an unhandled rejection of the transition's promise, a page error
  const skipped = (text: string) => text.startsWith('Transition was aborted because of invalid state');
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('500') && !skipped(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => { if (!skipped(e.message)) errors.push(e.message); });
  await page.addInitScript(() => {
    (window as unknown as { __v: string[] }).__v = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __v: string[] }).__v.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(base + path);
  await page.waitForSelector('li[data-al-key], [role="separator"], .alloy-date, .alloy-palette, .alloy-virtual, .alloy-combobox, .alloy-multiselect, .alloy-tabs, .alloy-upload, [data-al-drag]');
  // the scripts have connected: a handle has its description, or (a split page) the page module has loaded
  await page.waitForFunction(() => !!document.querySelector('.al-handle[aria-description]') || !document.querySelector('.al-handle'));
  await page.waitForLoadState('networkidle');
  return { page, check: async () => {
    expect(await page.evaluate(() => (window as unknown as { __v: string[] }).__v)).toEqual([]);
    expect(errors).toEqual([]);
    await ctx.close();
  } };
}
/**
 * A touch drag through `points` (page coordinates). Chromium gets real touch input (CDP); Firefox and WebKit have no
 * way to drive a touch drag, so they get the pointer events a touch makes (pointerType 'touch'), sent to the element
 * the touch starts on, as pointer capture would.
 */
async function touchDrag(page: Page, points: Array<{ x: number; y: number }>) {
  if (engine === chromium) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]!] });
    for (const p of points.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return;
  }
  await page.evaluate(async (points) => {
    const target = document.elementFromPoint(points[0]!.x, points[0]!.y)!;
    const send = (type: string, p: { x: number; y: number }) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true,
      clientX: p.x, clientY: p.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1,
    }));
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    send('pointerdown', points[0]!);
    for (const p of points.slice(1)) { await frame(); send('pointermove', p); }
    await frame();
    send('pointerup', points.at(-1)!);
  }, points);
}

const order = (p: Page) => p.$$eval('li[data-al-key]', (rows) => rows.map((r) => r.getAttribute('data-al-key')));
const handle = (p: Page, name: string) => p.locator(`button.al-handle[aria-label="Move ${name}"]`);
async function settled(p: Page, want: string[]) {
  await expect.poll(() => order(p), { timeout: 3000 }).toEqual(want);
}

test('a mouse drag triggers the page\'s action: the row moves at once, the server gets the whole order', async () => {
  const { page, check } = await open('');
  const from = (await handle(page, 'Gamma').boundingBox())!;
  const to = (await page.locator('li[data-al-key="a"]').boundingBox())!;
  expect(from.width).toBeGreaterThan(10); // the grip icon is served: the handle has a size
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + (to.y + 3 - from.y - from.height / 2) * i / 8);
  await expect.poll(() => page.locator('li[data-al-line="before"]').getAttribute('data-al-key')).toBe('a');
  await page.mouse.up();
  await settled(page, ['c', 'a', 'b']);
  await expect.poll(() => writes).toEqual([['PUT', '/api/tasks/order', { order: ['c', 'a', 'b'] }]]);
  // saved: a reload shows it
  await page.reload();
  await page.waitForSelector('li[data-al-key]');
  expect(await order(page)).toEqual(['c', 'a', 'b']);
  await check();
});

test('a keyboard move saves too; a refused one goes back and the page says so', async () => {
  const { page, check } = await open('');
  await handle(page, 'Alpha').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('End');
  await page.keyboard.press('Space');
  await settled(page, ['b', 'c', 'a']);
  // the handle gets the focus back once the row has moved (the next frame)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Move Alpha');
  refuse = true;
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await page.keyboard.press('Space');
  await settled(page, ['b', 'c', 'a']);
  await expect.poll(() => page.locator('main > [role="alert"]').textContent()).toBe('The new order could not be saved.');
  expect(writes.map((w) => w[2])).toEqual([{ order: ['b', 'c', 'a'] }, { order: ['a', 'b', 'c'] }]);
  await check();
});

test('a touch drag from the handle moves a row on a phone', async () => {
  const { page, check } = await open('', phone);
  const from = (await handle(page, 'Alpha').boundingBox())!;
  const to = (await page.locator('li[data-al-key="c"]').boundingBox())!;
  const x = from.x + from.width / 2, y0 = from.y + from.height / 2, y1 = to.y + to.height - 3;
  await touchDrag(page, Array.from({ length: 9 }, (_, i) => ({ x, y: y0 + (y1 - y0) * i / 8 })));
  await settled(page, ['b', 'c', 'a']);
  await check();
});

test('another API shape: the same action with another body', async () => {
  const { page, check } = await open('manual/');
  await handle(page, 'Beta').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await settled(page, ['b', 'a', 'c']);
  await expect.poll(() => writes).toEqual([['POST', '/api/tasks/move', { id: 'b', after: null }]]);
  await check();
});

// ── the board ──

const board = (p: Page) => p.$$eval('[data-al-group]', (cols) => Object.fromEntries(cols.map((c) =>
  [(c as HTMLElement).dataset.alGroup, [...c.querySelectorAll('li[data-al-key]')].map((li) => li.getAttribute('data-al-key'))])));

/** drags `from`'s centre to (x, y) in small steps, checking `during` before letting go */
async function drag(p: Page, from: { x: number; y: number; width: number; height: number }, x: number, y: number, during?: () => Promise<void>) {
  const sx = from.x + from.width / 2, sy = from.y + from.height / 2;
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(sx + (x - sx) * i / 10, sy + (y - sy) * i / 10);
  await during?.();
  await p.mouse.up();
}

test('nested sortables: a mouse drag in the outer list measures only its own rows, not those of the lists inside', async () => {
  const { page, check } = await open('nested/');
  const outer = () => page.$$eval('ul[aria-label="Groups"] > li', (rows) => rows.map((r) => r.getAttribute('data-al-key')));
  const fruit = () => page.$$eval('ul[aria-label="Fruit"] > li', (rows) => rows.map((r) => r.getAttribute('data-al-key')));
  expect(await outer()).toEqual(['g1', 'g2']);
  // a drag inside one of the inner lists moves only its items
  const plum = (await handle(page, 'Plum').boundingBox())!;
  const apple = (await page.locator('li[data-al-key="f1"]').boundingBox())!;
  await drag(page, plum, plum.x + plum.width / 2, apple.y + 3, async () => {
    await expect.poll(() => page.locator('li[data-al-line="before"]').getAttribute('data-al-key')).toBe('f1');
  });
  await expect.poll(fruit, { timeout: 3000 }).toEqual(['f3', 'f1', 'f2']);
  expect(await outer()).toEqual(['g1', 'g2']);
  // Fruit (open, with its three items) to the bottom of Vegetables: with the inner rows measured too, the pointer
  // would be past the end of a list of seven rows, and the line would not show after Vegetables
  const from = (await handle(page, 'Fruit').boundingBox())!;
  const to = (await page.locator('li[data-al-key="g2"]').boundingBox())!;
  await drag(page, from, from.x + from.width / 2, to.y + to.height - 3, async () => {
    await expect.poll(() => page.locator('li[data-al-line="after"]').getAttribute('data-al-key')).toBe('g2');
  });
  await expect.poll(outer, { timeout: 3000 }).toEqual(['g2', 'g1']);
  expect(await fruit()).toEqual(['f3', 'f1', 'f2']);
  expect(writes).toEqual([]);
  await check();
});

test('board: a mouse drag to another column moves the card at once and saves that column', async () => {
  const { page, check } = await open('board/');
  const from = (await handle(page, 'Alpha').boundingBox())!;
  const target = (await page.locator('li[data-al-key="c"]').boundingBox())!;
  await drag(page, from, target.x + target.width / 2, target.y + 3, async () => {
    expect(await page.locator('li[data-al-lifted="pointer"]').getAttribute('data-al-key')).toBe('a');
    await expect.poll(() => page.locator('li[data-al-line="before"]').getAttribute('data-al-key')).toBe('c');
  });
  await expect.poll(() => board(page)).toEqual({ todo: ['b'], doing: ['a', 'c'], done: [] });
  await expect.poll(() => writes).toEqual([['PUT', '/api/cards/order', { group: 'doing', order: ['a', 'c'] }]]);
  await page.reload();
  await page.waitForSelector('li[data-al-key]');
  expect(await board(page)).toEqual({ todo: ['b'], doing: ['a', 'c'], done: [] });
  await check();
});

test('board: an empty column is outlined and takes the card', async () => {
  const { page, check } = await open('board/');
  const from = (await handle(page, 'Beta').boundingBox())!;
  const done = (await page.locator('[data-al-group="done"] ul').boundingBox())!;
  await drag(page, from, done.x + done.width / 2, done.y + done.height / 2, async () => {
    await expect.poll(() => page.locator('[data-al-group="done"] ul').getAttribute('data-al-line')).toBe('empty');
  });
  await expect.poll(() => board(page)).toEqual({ todo: ['a'], doing: ['c'], done: ['b'] });
  await expect.poll(() => writes).toEqual([['PUT', '/api/cards/order', { group: 'done', order: ['b'] }]]);
  await check();
});

test('board over state: keyboard across columns, no request', async () => {
  const { page, check } = await open('board-state/');
  await handle(page, 'Write the brief').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect.poll(() => board(page)).toEqual({ todo: [], doing: ['2', '3'], done: ['1'] });
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Move Write the brief');
  expect(writes).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'board-state.png') });
  await check();
});

// ── split panes ──

const box = (p: Page, sel: string) => p.locator(sel).boundingBox().then((b) => b!);

test('split: a mouse drag resizes the pane, the size is kept for the next visit, a double-click puts it back', async () => {
  const { page, check } = await open('split/');
  const sep = page.locator('#own [role="separator"]');
  const s = await box(page, '#own [role="separator"]');
  const nav = await box(page, '#folders');
  expect(Math.round(nav.width)).toBe(200);
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(s.x + s.width / 2 + 60 * i / 6, s.y + s.height / 2);
  await expect.poll(() => page.locator('#own .alloy-split').evaluate((el) => el.classList.contains('dragging'))).toBe(true);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await box(page, '#folders')).width)).toBe(260);
  expect(await sep.getAttribute('aria-valuenow')).toBe('260');
  // past max: clamped
  const s2 = await box(page, '#own [role="separator"]');
  await page.mouse.move(s2.x + s2.width / 2, s2.y + s2.height / 2);
  await page.mouse.down();
  await page.mouse.move(s2.x + 500, s2.y + s2.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => sep.getAttribute('aria-valuenow')).toBe('360');
  await page.reload();
  await page.waitForFunction(() => !!document.querySelector('#own [role="separator"]'));
  await expect.poll(async () => Math.round((await box(page, '#folders')).width)).toBe(360);
  await page.locator('#own [role="separator"]').dblclick();
  await expect.poll(async () => Math.round((await box(page, '#folders')).width)).toBe(200);
  await page.evaluate(() => localStorage.clear());
  await check();
});

test('split: keys, a reversed split bound to the page\'s state, a column split', async () => {
  const { page, check } = await open('split/');
  await page.locator('#model [role="separator"]').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => page.locator('#width').textContent()).toBe('380');
  expect(Math.round((await box(page, '#model aside')).width)).toBe(380);
  // the column split: the end pane is the sized one; dragging up grows it
  const s = await box(page, '#column [role="separator"]');
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2 - 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => page.locator('#column [role="separator"]').getAttribute('aria-valuenow')).toBe('160');
  await check();
});

test('split: a touch drag on the separator', async () => {
  const { page, check } = await open('split/', phone);
  const s = await box(page, '#own [role="separator"]');
  const x0 = s.x + s.width / 2, y = s.y + s.height / 2;
  await touchDrag(page, Array.from({ length: 6 }, (_, i) => ({ x: x0 + 40 * i / 5, y })));
  await expect.poll(() => page.locator('#own [role="separator"]').getAttribute('aria-valuenow')).toBe('240');
  await check();
});

test('split under style-src \'self\' alone: the first frame\'s size attribute is blocked, the page module applies it', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const violations: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Content[- ]Security[- ]Policy/.test(m.text())) violations.push(m.text()); });
  await page.goto(base + 'split/?strict');
  await page.waitForLoadState('networkidle');
  await expect.poll(async () => Math.round((await page.locator('#folders').boundingBox())!.width)).toBe(200);
  await page.locator('#own [role="separator"]').focus();
  await page.keyboard.press('End');
  await expect.poll(async () => Math.round((await page.locator('#folders').boundingBox())!.width)).toBe(360);
  expect(violations).toEqual([]);
  await page.evaluate(() => localStorage.clear());
  await ctx.close();
});

// ── drop ──

/** the centre of an element, in page coordinates */
async function centre(page: Page, sel: string) {
  const b = (await page.locator(sel).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test('drop: a mouse drag onto a target moves the item, the row\'s click does not fire; marked items go together', async () => {
  const { page, check } = await open('drop/');
  const log = page.locator('#log');
  const m1 = await centre(page, '[data-al-drag="m1"]'), inbox = await centre(page, '[data-al-drop="inbox"]');
  await page.mouse.move(m1.x, m1.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(m1.x + (inbox.x - m1.x) * i / 6, m1.y + (inbox.y - m1.y) * i / 6);
  await expect.poll(() => page.locator('[data-al-drop="inbox"]').getAttribute('data-tm-drop')).toBe('inside');
  expect(await page.locator('[data-al-drag="m1"]').getAttribute('data-tm-lifted')).toBe('');
  expect(await page.locator('.al-ghost').count()).toBe(0); // one item: no label
  await page.mouse.up();
  await expect.poll(() => log.textContent()).toBe('m1→inbox');
  await page.waitForTimeout(100);
  expect(await log.textContent()).toBe('m1→inbox'); // not 'open m1'
  expect(await page.locator('[data-tm-lifted], [data-tm-drop]').count()).toBe(0);
  // a marked row takes the marked ones along, with a label
  const m2 = await centre(page, '[data-al-drag="m2"]'), trash = await centre(page, '[data-al-drop="trash"]');
  await page.mouse.move(m2.x, m2.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(m2.x + (trash.x - m2.x) * i / 6, m2.y + (trash.y - m2.y) * i / 6);
  await expect.poll(() => page.locator('.al-ghost').textContent()).toBe('2 messages');
  await page.mouse.up();
  await expect.poll(() => log.textContent()).toBe('m2,m3→trash');
  // a plain click still opens a row
  await page.locator('[data-al-drag="m3"]').click();
  await expect.poll(() => log.textContent()).toBe('open m3');
  await check();
});

test('drop: a refused target and Escape cancel', async () => {
  const { page, check } = await open('drop/');
  const log = page.locator('#log');
  const m1 = await centre(page, '[data-al-drag="m1"]'), archive = await centre(page, '[data-al-drop="archive"]');
  await page.mouse.move(m1.x, m1.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(m1.x + (archive.x - m1.x) * i / 6, m1.y + (archive.y - m1.y) * i / 6);
  await expect.poll(() => page.locator('[data-al-drop="archive"]').getAttribute('aria-disabled')).toBe('true');
  expect(await page.locator('[data-al-drop="archive"]').getAttribute('data-tm-drop')).toBeNull();
  await page.mouse.up();
  await expect.poll(() => log.textContent()).toBe('cancel m1');
  const inbox = await centre(page, '[data-al-drop="inbox"]');
  await page.mouse.move(m1.x, m1.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(m1.x + (inbox.x - m1.x) * i / 6, m1.y + (inbox.y - m1.y) * i / 6);
  await page.keyboard.press('Escape');
  await expect.poll(() => log.textContent()).toBe('cancel m1');
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await log.textContent()).toBe('cancel m1');
  await check();
});

test('drop: a touch drags after a held press; a quick swipe does not', async () => {
  const { page, check } = await open('drop/', { hasTouch: true });
  const log = page.locator('#log');
  const m1 = await centre(page, '[data-al-drag="m1"]'), trash = await centre(page, '[data-al-drop="trash"]');
  // a swipe: no drag
  await touchDrag(page, [m1, { x: m1.x + 60, y: m1.y + 30 }, { x: trash.x, y: trash.y }]);
  await page.waitForTimeout(150);
  expect(await log.textContent()).not.toMatch(/→/);
  // held still, then moved
  if (engine === chromium) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [m1] });
    await page.waitForTimeout(500);
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: m1.x + (trash.x - m1.x) * i / 6, y: m1.y + (trash.y - m1.y) * i / 6 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.evaluate(async ({ from, to }) => {
      const target = document.elementFromPoint(from.x, from.y)!;
      const send = (type: string, p: { x: number; y: number }) => target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true,
        clientX: p.x, clientY: p.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1,
      }));
      send('pointerdown', from);
      await new Promise((r) => setTimeout(r, 500));
      for (let i = 1; i <= 6; i++) { await new Promise((r) => requestAnimationFrame(r)); send('pointermove', { x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6 }); }
      send('pointerup', to);
    }, { from: m1, to: trash });
  }
  await expect.poll(() => log.textContent()).toBe('m1→trash');
  await check();
});

// ── date, range and month pickers ──

/** How far the furthest of the buttons' text is from its button's centre, in px (temper's menu rows start-align). */
const offCentre = (pop: import('playwright').Locator, sel: string) => pop.evaluate((el, sel) => Math.max(0, ...[...el.querySelectorAll(sel)].map((b) => {
  const r = document.createRange(); r.selectNodeContents(b);
  const t = r.getBoundingClientRect(), bb = b.getBoundingClientRect();
  return Math.abs(t.left + t.width / 2 - (bb.left + bb.width / 2));
})), sel);

test('date: the value in the page\'s language, the calendar under the field, keys pick a day', async () => {
  const { page, check } = await open('dates/');
  const input = page.locator('#date input');
  expect(await input.inputValue()).toBe('Nov 10, 2026');
  const toggle = page.locator('#date button[aria-haspopup]');
  await toggle.click();
  const pop = page.locator('#date [popover]');
  await expect.poll(() => pop.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  // the button follows the component's `open`, written on the popover's toggle and rendered on the next task
  await expect.poll(() => toggle.getAttribute('aria-expanded')).toBe('true');
  // under the field, starting where it starts (not under the button at its end), once it has finished opening (temper
  // scales it in, which moves its box meanwhile; on a slow machine the transition may not have started yet)
  const f = (await page.locator('#date [data-tm-field]').boundingBox())!;
  await expect.poll(async () => Math.abs((await pop.boundingBox())!.x - f.x)).toBeLessThan(1);
  expect((await pop.boundingBox())!.y).toBeGreaterThanOrEqual(f.y + f.height - 1);
  // the value's day has the focus; a Sunday-first American week; marks and today
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-al-day'))).toBe('2026-11-10');
  expect(await page.locator('#date th').first().textContent()).toBe('Su');
  expect(await page.locator('#date [data-al-day="2026-11-12"]').evaluate((el) => el.classList.contains('marked'))).toBe(true);
  expect(await offCentre(pop, 'button[data-al-day]')).toBeLessThan(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.locator('#due').textContent()).toBe('2026-11-18');
  expect(await input.inputValue()).toBe('Nov 18, 2026');
  expect(await pop.evaluate((el) => el.matches(':popover-open'))).toBe(false);
  // PageDown: the next month
  await toggle.click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-al-day'))).toBe('2026-11-18');
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.locator('#date .al-title').textContent()).toBe('December 2026');
  await page.keyboard.press('Escape');
  // the focus goes back to the button that opened it
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-haspopup'))).toBe('dialog');
  // typed in the language's order; a text that is no date is marked and changes nothing
  await input.fill('12/24/2026');
  await input.press('Tab');
  await expect.poll(() => page.locator('#due').textContent()).toBe('2026-12-24');
  await input.fill('soon');
  await input.press('Tab');
  expect(await input.getAttribute('aria-invalid')).toBe('true');
  expect(await page.locator('#due').textContent()).toBe('2026-12-24');
  await check();
});

test('range: two picks write the URL\'s parameters; presets; Clear removes them', async () => {
  const { page, check } = await open('dates/');
  const toggle = page.locator('#url button[aria-haspopup]');
  expect(await toggle.textContent()).toBe('Any time');
  await toggle.click();
  const day = (iso: string) => page.locator(`#url [data-al-day="${iso}"]`);
  // the grid opens on today\'s month: go to November 2026 by typing nothing, clicking the month buttons
  const title = page.locator('#url .al-title');
  // months counted, not titles compared as text ('December 2026' sorts before 'November 2026')
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const months = (t: string) => { const [m, y] = t.split(' '); return Number(y) * 12 + MONTHS.indexOf(m!); };
  for (let i = 0; i < 36 && (await title.textContent()) !== 'November 2026'; i++) {
    await page.locator(`#url button.${months((await title.textContent())!) > months('November 2026') ? 'al-prev' : 'al-next'}`).click();
  }
  await day('2026-11-16').click();
  expect(await page.locator('#url .al-hint').textContent()).toBe('Now pick the last day');
  await day('2026-11-12').hover();
  expect(await day('2026-11-14').evaluate((el) => el.classList.contains('between'))).toBe(true);
  // the page has no link to itself, so navigate() loads it: on CI's WebKit that takes a second or more
  await day('2026-11-10').click();
  await page.waitForURL(/\?start=2026-11-10&end=2026-11-16$/);
  await expect.poll(() => page.locator('#url-range').textContent(), { timeout: 10_000 }).toBe('2026-11-10/2026-11-16');
  expect(await toggle.textContent()).toBe('Nov 10, 2026 – Nov 16, 2026');
  await toggle.click();
  await page.locator('#url [data-al-preset="clear"]').click();
  await page.waitForURL(/\/dates\/$/);
  await expect.poll(() => page.locator('#url-range').textContent(), { timeout: 10_000 }).toBe('/');
  // a range the page applies itself: a preset
  await page.locator('#state button[aria-haspopup]').click();
  await page.locator('#state [data-al-preset="last7"]').click();
  await expect.poll(() => page.locator('#period').textContent()).toMatch(/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/);
  await check();
});

test('range: from the page\'s own button (its state kept), one end shown as From', async () => {
  const { page, check } = await open('dates/');
  const own = page.locator('#icon button[slot="button"], #icon .al-trigger > button').first();
  expect(await own.getAttribute('aria-haspopup')).toBe('dialog');
  expect(await own.getAttribute('aria-expanded')).toBe('false');
  await own.click();
  const pop = page.locator('#icon .alloy-range').first().locator('[popover]');
  await expect.poll(() => pop.evaluate((el) => el.matches(':popover-open'))).toBe(true);
  await expect.poll(() => own.getAttribute('aria-expanded')).toBe('true');
  await pop.locator('[data-al-preset="last7"]').click();
  await expect.poll(() => page.locator('#period').textContent()).toMatch(/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/);
  await expect.poll(() => own.getAttribute('aria-pressed')).toBe('true');
  await expect.poll(() => own.getAttribute('aria-expanded')).toBe('false'); // after the popover's toggle
  // a range with a start only: "From …", a small button
  const since = page.locator('#icon .alloy-range').nth(1).locator('button[aria-haspopup]');
  expect(await since.textContent()).toBe('From Nov 10, 2026');
  expect(await since.getAttribute('data-tm-size')).toBe('sm');
  await check();
});

test('day: a week filled, coloured marks, the month shown, a pick', async () => {
  const { page, check } = await open('dates/');
  const own = page.locator('#day button[aria-haspopup]');
  expect(await own.textContent()).toBe('Week of 2026-11-09');
  await own.click();
  const day = (iso: string) => page.locator(`#day [data-al-day="${iso}"]`);
  await expect.poll(() => page.locator('#shown').textContent()).toBe('2026-11');
  // the page's weeks start on Monday (firstDay: 1), in an English page too
  expect(await page.locator('#day th').first().getAttribute('abbr')).toBe('Monday');
  expect(await day('2026-11-11').evaluate((el) => el.classList.contains('between'))).toBe(true);
  expect(await day('2026-11-12').locator('.al-dot').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor)))
    .toEqual(['rgb(204, 51, 51)', 'rgb(51, 170, 51)']);
  await page.locator('#day .al-next').click();
  await expect.poll(() => page.locator('#shown').textContent()).toBe('2026-12');
  await day('2026-12-02').click();
  await expect.poll(() => page.locator('#week').textContent()).toBe('2026-12-02');
  await expect.poll(() => page.locator('#day [popover]').evaluate((el) => el.matches(':popover-open'))).toBe(false);
  await check();
});

test('month: a year of months, keys move and pick', async () => {
  const { page, check } = await open('dates/');
  const toggle = page.locator('#month button[aria-haspopup]');
  expect(await toggle.textContent()).toBe('November 2026');
  await toggle.click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-al-month'))).toBe('2026-11');
  expect(await offCentre(page.locator('#month [popover]'), '.al-months > button')).toBeLessThan(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.locator('#month .al-title').textContent()).toBe('2027');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.locator('#month-out').textContent()).toBe('2027-01');
  expect(await toggle.textContent()).toBe('January 2027');
  await check();
});

// ── command palette ──

test('palette: Ctrl+K opens it with the page\'s own commands; typing ranks; Enter follows a link', async () => {
  const { page, check } = await open('palette/');
  await page.keyboard.press('Control+k');
  const dialog = page.locator('.alloy-palette dialog');
  await expect.poll(() => dialog.evaluate((d) => (d as HTMLDialogElement).open)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('combobox');
  const labels = () => page.$$eval('.alloy-palette [role="option"] [data-tm-truncate]', (els) => els.map((e) => e.textContent));
  await expect.poll(labels).toEqual(['Switch theme', 'Overview', 'Board', 'Split panes', 'Refresh mail']);
  await page.keyboard.type('boa');
  await expect.poll(labels).toEqual(['Board']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/board\/$/);
  await check();
});

test('palette: a page button runs, a page command emits pick, the server\'s answers join, recent first', async () => {
  const { page, check } = await open('palette/');
  const dialog = page.locator('.alloy-palette dialog');
  const labels = () => page.$$eval('.alloy-palette [role="option"] [data-tm-truncate]', (els) => els.map((e) => e.textContent));
  // the button: its shortcut shown, clicked when picked; the focus goes back
  await page.locator('.alloy-palette > button').click();
  await page.keyboard.type('refresh');
  await expect.poll(labels).toEqual(['Refresh mail']);
  expect(await page.locator('.alloy-palette [role="option"] kbd').textContent()).toBe('R');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.locator('#refreshed').textContent()).toBe('1');
  expect(await dialog.evaluate((d) => (d as HTMLDialogElement).open)).toBe(false);
  // the server: after a pause, its answers ranked with the rest
  await page.keyboard.press('Control+k');
  await page.keyboard.type('team');
  await expect.poll(labels).toEqual(['Team sync']);
  expect(await page.locator('.alloy-palette [role="option"] .al-group').textContent()).toBe('Events');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.locator('#picked').textContent()).toBe('team');
  // recent: the last two picks first
  await page.keyboard.press('Control+k');
  await expect.poll(async () => (await labels()).slice(0, 2)).toEqual(['Team sync', 'Refresh mail']);
  expect(await page.locator('.alloy-palette [role="option"] .al-group').first().textContent()).toBe('Recent');
  // nothing found: said once typing pauses and the resource has answered
  await page.keyboard.type('zzz');
  expect(await page.locator('.alloy-palette dialog p').count()).toBe(0);
  await expect.poll(() => page.locator('.alloy-palette dialog p').textContent()).toBe('Nothing found');
  await page.keyboard.press('Escape');
  await expect.poll(() => dialog.evaluate((d) => (d as HTMLDialogElement).open)).toBe(false);
  await page.evaluate(() => localStorage.clear());
  await check();
});

test('palette: closed and opened again before the browser says it closed', async () => {
  const { page, check } = await open('palette/');
  await page.keyboard.press('Control+k');
  const field = page.locator('.alloy-palette input');
  await expect.poll(() => field.evaluate((el) => el === document.activeElement)).toBe(true);
  // in one task: `close` comes a frame later, when the palette is open again and has text typed in it
  await page.evaluate(() => {
    const key = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }));
    key();
    key();
    const el = document.querySelector<HTMLInputElement>('.alloy-palette input')!;
    el.value = 'zzz';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => page.locator('.alloy-palette dialog p').count()).toBe(1);
  expect(await page.locator('.alloy-palette dialog p').textContent()).toBe('Nothing found');
  expect(await field.inputValue()).toBe('zzz');
  expect(asked.at(-1)).toBe('zzz');
  await check();
});

// ── long list ──

test('virtual: only the rows in view render; scrolling loads the next pages and keeps the scrollbar right', async () => {
  const { page, check } = await open('virtual/');
  const list = page.locator('.alloy-virtual');
  await expect.poll(() => page.locator('#loaded').textContent()).toBe('100');
  const rendered = () => page.locator('.alloy-virtual [role="listitem"]').count();
  expect(await rendered()).toBeLessThan(30);
  const first = page.locator('.alloy-virtual [role="listitem"]').first();
  expect([await first.getAttribute('aria-posinset'), await first.getAttribute('aria-setsize')]).toEqual(['1', '2000']);
  // the scroll height stands for all 100 loaded rows, not the ones rendered
  expect(await list.evaluate((el) => el.scrollHeight)).toBeGreaterThan(100 * 35);
  // to the end of what is loaded: the next page comes (once), the window follows
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect.poll(() => page.locator('#loaded').textContent()).toBe('200');
  await expect.poll(async () => Number(await page.locator('.alloy-virtual [role="listitem"]').last().getAttribute('aria-posinset'))).toBeGreaterThan(90);
  expect(await rendered()).toBeLessThan(30);
  // scrolling a long way in steps renders the rows there, and asks for more as it goes
  for (let n = 300; n <= 500; n += 100) {
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect.poll(() => page.locator('#loaded').textContent()).toBe(String(n));
  }
  // back to the top: the first row again
  await list.evaluate((el) => (el.scrollTop = 0));
  await expect.poll(() => page.locator('.alloy-virtual [role="listitem"]').first().getAttribute('aria-posinset')).toBe('1');
  await check();
});

test('virtual: scrolling a little renders nothing; a row that grows keeps the view where it was', async () => {
  const { page, check } = await open('virtual/');
  const list = page.locator('.alloy-virtual');
  await expect.poll(() => page.locator('#loaded').textContent()).toBe('100');
  await list.evaluate((el) => (el.scrollTop = 40 * 30));
  await expect.poll(() => page.locator('.alloy-virtual [role="listitem"]').first().getAttribute('aria-posinset')).not.toBe('1');
  await page.waitForTimeout(100);
  // a couple of rows either way stay within the rows rendered: no change to the page at all (no render per frame)
  const changes = await list.evaluate(async (el) => {
    let n = 0;
    const mo = new MutationObserver((l) => (n += l.length));
    mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const dy of [20, 20, -40, 30, -30]) {
      el.scrollTop += dy;
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    }
    mo.disconnect();
    return n;
  });
  expect(changes).toBe(0);
  // a row above the view grows: the rows in view stay where they were on screen
  const shown = page.locator('.alloy-virtual [role="listitem"]').nth(8);
  const before = await shown.evaluate((el) => [el.getAttribute('aria-posinset'), el.getBoundingClientRect().top] as const);
  await page.locator('.alloy-virtual [role="listitem"]').first().evaluate((el) => ((el as HTMLElement).style.paddingBlock = '30px'));
  await page.waitForTimeout(150);
  const row = page.locator(`.alloy-virtual [role="listitem"][aria-posinset="${before[0]}"]`);
  expect(Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - before[1])).toBeLessThan(1);
  await check();
});

test('virtual: stylesheets that come after the script: neither all rows rendered nor a second page asked for', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let styled!: () => void;
  const gate = new Promise<void>((r) => (styled = r));
  await page.route('**/*.css', async (r) => { await gate; await r.continue(); });
  await page.goto(base + 'virtual/', { waitUntil: 'commit' });
  const list = page.locator('.alloy-virtual');
  await page.waitForTimeout(800); // the script has connected and measured the box without its styles, where the engine runs it
  styled();
  await page.waitForLoadState('load');
  await expect.poll(() => list.evaluate((el) => el.clientHeight)).toBeLessThan(400);
  await page.waitForSelector('.alloy-virtual [role="listitem"]');
  await page.waitForTimeout(300);
  expect(await page.locator('#loaded').textContent()).toBe('100');
  expect(await page.locator('.alloy-virtual [role="listitem"]').count()).toBeLessThan(40);
  // and it still loads the next page when scrolled to the end
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect.poll(() => page.locator('#loaded').textContent()).toBe('200');
  await ctx.close();
});

const offered = (page: Page, box: string) => page.locator(`${box} [role=option]:visible`).allTextContents();

test('combobox: the server asked once typing pauses, a marked option picked with Enter; Escape and ArrowDown', async () => {
  const { page, check } = await open('combobox/');
  const field = page.locator('#short input');
  await page.click('#short span'); // its <label>
  await page.keyboard.type('an');
  await expect.poll(() => offered(page, '#short')).toEqual(['Ann', 'Anna']);
  expect(asked).toEqual(['an']);
  expect(await field.getAttribute('role')).toBe('combobox');
  expect(await field.getAttribute('aria-expanded')).toBe('true');
  expect(await page.locator(`#${await field.getAttribute('aria-controls')}`).getAttribute('role')).toBe('listbox');
  expect(await page.locator('#short [role=status]').textContent()).toBe('2 suggestions');
  await page.keyboard.press('Escape');
  await expect.poll(() => offered(page, '#short')).toEqual([]);
  expect(await field.getAttribute('aria-expanded')).toBe('false');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => offered(page, '#short')).toEqual(['Ann', 'Anna']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => field.inputValue()).toBe('Anna');
  await expect.poll(() => page.locator('#person').textContent()).toBe('Anna');
  await expect.poll(() => offered(page, '#short')).toEqual([]);
  // leaving the field closes the list
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => offered(page, '#short')).toEqual(['Anna']);
  await page.click('#to');
  await expect.poll(() => offered(page, '#short')).toEqual([]);
  await check();
});

test('combobox: a late answer is dropped, a failed one offers nothing, Tab before the answer keeps the text', async () => {
  const { page, check } = await open('combobox/');
  slow = (q) => (q === 'a' ? 500 : q === 'annab' ? 400 : 0);
  const field = page.locator('#short input');
  await field.focus();
  await page.keyboard.type('a');
  await expect.poll(() => asked.length).toBe(1);
  await page.keyboard.type('nna');
  await expect.poll(() => offered(page, '#short')).toEqual(['Anna']);
  await page.waitForTimeout(600);
  expect(await offered(page, '#short')).toEqual(['Anna']);
  await page.keyboard.type('b');
  await page.keyboard.press('Tab');
  expect(await field.inputValue()).toBe('annab');
  expect(await page.evaluate(() => document.activeElement!.id)).toBe('to');
  await field.fill('boom');
  await expect.poll(() => asked.at(-1)).toBe('boom');
  await expect.poll(() => offered(page, '#short')).toEqual([]);
  // the list closed (the page's query is empty again), the last search's names are not offered to the next one
  await field.fill('an');
  await expect.poll(() => offered(page, '#short')).toEqual(['Ann', 'Anna']);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  slow = () => 300;
  await field.fill('b');
  await page.waitForTimeout(50);
  expect(await offered(page, '#short')).toEqual([]);
  await expect.poll(() => offered(page, '#short')).toEqual(['Ben']);
  await check();
});

test('combobox: the last of several addresses, contacts before the server\'s, each once', async () => {
  const { page, check } = await open('combobox/');
  await page.click('label[for=to]');
  await page.keyboard.type('z@z.z, a');
  await page.waitForTimeout(250);
  expect(asked).toEqual([]); // the page looks up the entry, once it has two characters
  await page.keyboard.type('l');
  await expect.poll(() => offered(page, '#to-box')).toEqual(['Alice Ames <alice@x.org>', 'Bob Alder <bob@x.org>', 'alfred@y.org']);
  // the list's own edge keeps it open
  const list = (await page.locator('#to-box [role=listbox]').boundingBox())!;
  await page.mouse.click(list.x + 2, list.y + list.height / 2);
  expect(await offered(page, '#to-box')).toHaveLength(3);
  const edited = Number(await page.locator('#edited').textContent());
  await page.locator('#to-box [role=option]').first().click();
  await expect.poll(() => page.locator('#to-out').textContent()).toBe('z@z.z, Alice Ames <alice@x.org>, ');
  expect(Number(await page.locator('#edited').textContent())).toBe(edited + 1); // the page hears the pick as typing
  expect(await page.evaluate(() => document.activeElement!.id)).toBe('to');
  await check();
});

test('combobox: a pick the page applies itself; fields in a loop with rows of its own', async () => {
  const { page, check } = await open('combobox/');
  await page.click('#sum');
  await page.keyboard.type('mon lunch');
  await page.keyboard.press('Enter'); // nothing marked: only the browser's own `search` event of a search field
  await expect.poll(() => offered(page, 'main')).toEqual(['Monday']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.locator('#day').textContent()).toBe('mon|lunch');
  expect(await page.locator('#sum').inputValue()).toBe('lunch');
  await page.click('#more');
  await page.locator('.cn').nth(1).click();
  await page.keyboard.type('bob');
  await expect.poll(() => page.locator('.att').nth(1).locator('b:visible').allTextContents()).toEqual(['Bob Alder']);
  expect(await page.locator('.att').nth(0).locator('[role=option]').count()).toBe(0);
  await page.keyboard.press('Tab'); // the only option
  await expect.poll(() => page.locator('#atts').textContent()).toBe('[{"cn":"","email":""},{"cn":"Bob Alder","email":"bob@x.org"}]');
  await check();
});

test('combobox: text being composed is looked up when it is done; an open list that nothing changes stays still', async () => {
  const { page, check } = await open('combobox/');
  await page.locator('.cn').evaluate((el: HTMLInputElement) => {
    el.focus();
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    el.value = 'ali';
    el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  });
  await page.waitForTimeout(100);
  expect(await offered(page, '.att')).toEqual([]);
  await page.locator('.cn').evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await expect.poll(() => offered(page, '.att')).toEqual(['Alice Ames']);
  // `items` is a new list at every render: showing it must not render for ever
  const changes = await page.locator('.att').evaluate(async (el) => {
    let n = 0;
    const mo = new MutationObserver((l) => (n += l.length));
    mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    await new Promise((r) => setTimeout(r, 300));
    return n;
  });
  expect(changes).toBe(0);
  await check();
});

const chips = (page: Page, box: string) => page.locator(`${box} [data-al-chip]`).allTextContents().then((l) => l.map((t) => t.trim()));
const text = (page: Page, sel: string) => expect.poll(() => page.locator(sel).textContent());

test('multiselect: chips named from the resource; typed, picked with Enter, taken back with Backspace; no form is sent', async () => {
  const { page, check } = await open('multiselect/');
  await expect.poll(() => chips(page, '#people')).toEqual(['Bob Alder']);
  await page.click('#people > span'); // its <label>: the field, not the first chip's button
  const field = page.locator('#people input');
  expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
  await text(page, '#picked').toBe('2');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter'); // closed: the form's
  await text(page, '#sent').toBe('1');
  await page.keyboard.type('ames al');
  await expect.poll(() => offered(page, '#people')).toHaveLength(1);
  expect(await field.getAttribute('aria-expanded')).toBe('true');
  expect(await page.locator(`#${await field.getAttribute('aria-controls')}`).getAttribute('role')).toBe('listbox');
  await text(page, '#people [role=status]').toBe('1 option');
  await page.keyboard.press('Enter');
  await text(page, '#picked').toBe('2,1');
  await expect.poll(() => chips(page, '#people')).toEqual(['Bob Alder', 'Alice Ames']);
  // still open for the next, every option again, the picked ones checked
  expect(await field.inputValue()).toBe('');
  await expect.poll(() => page.locator('#people [role=option]').evaluateAll((l) => l.map((o) => o.getAttribute('aria-checked')))).toEqual(['true', 'true']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter'); // the marked one, picked: taken out
  await text(page, '#picked').toBe('2');
  await page.keyboard.press('Backspace');
  await text(page, '#picked').toBe('');
  expect(await field.getAttribute('placeholder')).toBe('Add people');
  await page.keyboard.type('zzz');
  await expect.poll(() => page.locator('#people').getByText('Nothing found').isVisible()).toBe(true);
  await page.keyboard.press('Enter');
  await text(page, '#sent').toBe('1');
  await page.keyboard.press('Tab');
  await expect.poll(() => page.locator('#people').getByText('Nothing found').count()).toBe(0);
  expect(await field.inputValue()).toBe('');
  await check();
});

test('multiselect: picked with the mouse, the focus stays; its handler hears picks only; Tab picks nothing; disabled', async () => {
  const { page, check } = await open('multiselect/');
  const box = page.locator('#days');
  await box.locator('.al-field').click();
  await expect.poll(() => offered(page, '#days')).toHaveLength(3);
  await box.locator('[role=option]').nth(1).click();
  await text(page, '#days-out').toBe('1:Tuesday');
  await expect.poll(() => box.locator('[role=option] b').allTextContents()).toEqual(['Monday', 'Tuesday (picked)', 'Übermorgen']);
  expect(await box.locator('input').evaluate((el) => el === document.activeElement)).toBe(true);
  await page.keyboard.type('uber');
  await expect.poll(() => box.locator('[role=option] b').allTextContents()).toEqual(['Übermorgen']);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => document.activeElement!.id)).toBe('after');
  await expect.poll(() => offered(page, '#days')).toEqual([]);
  await text(page, '#days-out').toBe('1:Tuesday');
  await box.getByRole('button', { name: 'Remove Tuesday' }).click();
  await text(page, '#days-out').toBe('2:');
  await page.locator('#off .al-field').click({ force: true });
  expect(await offered(page, '#off')).toEqual([]);
  expect(await page.locator('#off .al-remove').isDisabled()).toBe(true);
  await check();
});

const selected = (page: Page, box: string) => page.locator(`${box} > [role=tablist] > [aria-selected=true]`).textContent();
const panel = (page: Page, box: string) => page.locator(`${box} > [role=tabpanel]:visible`);

test('tabs: the selected one in the URL, the keys, a panel keeps what was typed in it', async () => {
  const { page, check } = await open('tabs/');
  expect(await selected(page, '#settings')).toBe('General');
  await page.locator('.name').fill('Ada');
  await page.locator('#settings [role=tab]').first().click(); // the field's own `change` is not the tabs'
  expect(new URL(page.url()).search).toBe('');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => new URL(page.url()).search).toBe('?tab=keys');
  await expect.poll(() => selected(page, '#settings')).toBe('Keys');
  expect(await panel(page, '#settings').locator('p').textContent()).toBe('Keys panel');
  const tab = page.locator('#settings > [role=tablist] > [aria-selected=true]');
  expect(await tab.evaluate((el) => el === document.activeElement)).toBe(true);
  expect(await tab.getAttribute('aria-controls')).toBe(await panel(page, '#settings').getAttribute('id'));
  expect(await panel(page, '#settings').getAttribute('aria-labelledby')).toBe(await tab.getAttribute('id'));
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement!.getAttribute('role'))).toBe('tabpanel');
  await page.goBack();
  await expect.poll(() => selected(page, '#settings')).toBe('General');
  expect(await page.locator('.name').inputValue()).toBe('Ada');
  await tab.focus();
  await page.keyboard.press('ArrowLeft'); // round to the last
  await expect.poll(() => selected(page, '#settings')).toBe('About');
  await page.goto(`${base}tabs/?tab=keys`);
  await expect.poll(() => selected(page, '#settings')).toBe('Keys');
  const inner = page.locator('#settings > [role=tabpanel]:not([hidden]) .inner [role=tab]');
  await inner.nth(1).click();
  await expect.poll(() => inner.nth(1).getAttribute('aria-selected')).toBe('true');
  expect(new URL(page.url()).search).toBe('?tab=keys');
  await page.goto(`${base}tabs/?tab=none`);
  await expect.poll(() => selected(page, '#settings')).toBe('General');
  await check();
});

test('tabs: bound to state, a face of the page\'s own; tabs inside a panel keep to themselves', async () => {
  const { page, check } = await open('tabs/');
  expect(await selected(page, '#days')).toBe('Tue!');
  await expect.poll(() => page.locator('#days i').allTextContents()).toEqual(['only while selected: Tue']);
  const inner = '#days > [role=tabpanel]:not([hidden]) .parts';
  expect(await panel(page, inner).textContent()).toBe('Morning');
  await page.locator(`${inner} [role=tab]`).first().focus();
  await page.keyboard.press('End');
  await expect.poll(() => panel(page, inner).textContent()).toBe('Evening');
  expect(await page.locator('#day').textContent()).toBe('Tue');
  await page.locator('#days > [role=tablist] > [role=tab]').first().click();
  await text(page, '#day').toBe('Mon');
  await expect.poll(() => page.locator('#days i').allTextContents()).toEqual(['only while selected: Mon']);
  expect(await panel(page, inner).textContent()).toBe('Morning');
  await check();
});

const file = (name: string, size = 10, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.alloc(size, 'x') });
const states = (page: Page) => page.locator('[data-al-file]').evaluateAll((l) => l.map((r) => `${r.querySelector('[data-tm-truncate]')!.textContent} ${r.getAttribute('data-al-file')}`));

test('upload: files sent one after another by the page\'s action; a failed one sent again; refused ones named', async () => {
  const { page, check } = await open('upload/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles([file('a.txt'), file('big.txt', 1001), file('b.txt'), file('c.pdf', 10, 'application/pdf'), file('d.png', 10, 'image/png')]);
  await expect.poll(() => states(page)).toEqual(['a.txt sending', 'b.txt waiting', 'd.png waiting']);
  expect(await page.locator('[role=alert] p').allTextContents()).toEqual(['big.txt is larger than 1,000 byte', 'c.pdf is not a kind of file accepted here']);
  await expect.poll(() => files).toEqual(['a.txt 7']); // the others wait for its answer
  const bar = page.locator('progress');
  expect(await bar.getAttribute('value')).toBeNull();
  await page.click('#half');
  await expect.poll(() => bar.getAttribute('value')).toBe('0.5');
  answers[0]!(200);
  await expect.poll(() => states(page)).toEqual(['a.txt done', 'b.txt sending', 'd.png waiting']);
  await text(page, '.alloy-upload [role=status]').toBe('1 of 3 uploaded');
  await expect.poll(() => files.length).toBe(2);
  answers[1]!(500);
  await expect.poll(() => states(page)).toEqual(['a.txt done', 'b.txt failed', 'd.png sending']);
  expect(await page.locator('[data-al-file=failed]').textContent()).toContain('Disk full');
  await page.getByRole('button', { name: 'Send b.txt again' }).click();
  await expect.poll(() => states(page)).toEqual(['a.txt done', 'd.png sending', 'b.txt waiting']);
  await expect.poll(() => files.length).toBe(3);
  answers[2]!(200);
  await expect.poll(() => files).toEqual(['a.txt 7', 'b.txt 7', 'd.png 7', 'b.txt 7']);
  answers[3]!(200);
  await text(page, '.alloy-upload [role=status]').toBe('3 of 3 uploaded');
  await page.getByRole('button', { name: 'Remove a.txt' }).click();
  await expect.poll(() => states(page)).toEqual(['d.png done', 'b.txt done']);
  // the form around it still sends JSON, without the files
  await page.fill('[name=title]', 'Trip');
  await page.click('#save');
  await expect.poll(() => writes).toEqual([['POST', '/api/notes', { title: 'Trip' }]]);
  await check();
});

test('upload: files dropped, the zone marked under them; the same rules', async () => {
  const { page, check } = await open('upload/');
  const drag = (type: string, names: string[]) => page.locator('.al-zone').evaluate((el, { type, names }) => {
    const data = new DataTransfer();
    for (const n of names) data.items.add(new File(['x'], n, { type: n.endsWith('.txt') ? 'text/plain' : 'application/zip' }));
    return !el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, { type, names });
  const mark = () => page.locator('.al-zone').getAttribute('data-tm-drop');
  expect(await drag('dragover', ['a.txt'])).toBe(true);
  await expect.poll(mark).toBe('inside');
  await drag('dragleave', ['a.txt']);
  await expect.poll(mark).toBeNull();
  await drag('dragover', ['a.txt']);
  expect(await drag('drop', ['a.txt', 'b.zip'])).toBe(true);
  await expect.poll(mark).toBeNull();
  await expect.poll(() => states(page)).toEqual(['a.txt sending']);
  expect(await page.locator('[role=alert] p').allTextContents()).toEqual(['b.zip is not a kind of file accepted here']);
  await expect.poll(() => files).toEqual(['a.txt 7']);
  answers[0]!(200);
  await expect.poll(() => states(page)).toEqual(['a.txt done']);
  await check();
});
