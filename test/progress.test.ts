// How much of a file is sent (sinter/progress.ts): which request carries which file, an upload that stands still, and
// uploads from a built page whose config has `uploadProgress()`, to a server that reads slowly.
import { createServer, type IncomingMessage } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { afterEach, expect, test, vi } from 'vitest';
import { chromium, firefox, webkit } from 'playwright';
import sinter from '@tiaforge-ui/sinter/vite';
import { carried, show, uploadProgress } from '../sinter/progress.js';
import type { Upload } from '../sinter/sinter.types.js';
import { app } from './app.js';

const upload = (key: string, name: string, size: number): Upload => ({ key, name, size, file: new File(['x'.repeat(size)], name) });
const request = (file: File, init: RequestInit = {}) => {
  const body = new FormData();
  body.append('file', file);
  return new Request('http://localhost/api/files', { method: 'POST', body, ...init });
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

test('a body carries the file whose name is in its start and that fits it; of two, the larger', () => {
  const head = (name: string) => `--x\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\n\r\n`;
  const a = { name: 'a.txt', size: 10 }, a2 = { name: 'a.txt', size: 90 }, b = { name: 'b.txt', size: 10 }, odd = { name: 'say "hi"\n.txt', size: 1 };
  expect(carried([b, a], head('a.txt'), 100)).toBe(a);
  expect(carried([a, a2], head('a.txt'), 200)).toBe(a2);
  expect(carried([a, a2], head('a.txt'), 80)).toBe(a);
  expect(carried([a], head('aa.txt'), 100)).toBeUndefined();
  expect(carried([odd], head('say %22hi%22%0A.txt'), 100)).toBe(odd);
});

test('a request with no file of an <alloy-upload> goes on, whole', async () => {
  const seen: Array<[string, number]> = [];
  const next = async (r: Request) => {
    const form = r.method === 'GET' ? null : await r.formData();
    seen.push([r.url, form ? (form.get('file') as File).size : 0]);
    return new Response('next');
  };
  const mw = uploadProgress(), u = upload('k', 'a.txt', 5);
  await mw(request(u.file), next); // no component on the page
  const hide = show({ waiting: () => [u], sent: () => { throw new Error('not its file'); } });
  try {
    await mw(new Request('http://localhost/api/tasks'), next);
    await mw(request(new File(['xyz'], 'other.txt')), next);
    await mw(request(u.file, { credentials: 'omit' }), next);
  } finally { hide(); }
  expect(seen).toEqual([['http://localhost/api/files', 5], ['http://localhost/api/tasks', 0], ['http://localhost/api/files', 3], ['http://localhost/api/files', 5]]);
});

test('a GET goes on as it is, as the function\'s first step: what sinter\'s build looks for', () => {
  expect(uploadProgress.toString().replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ')).toMatch(/=> \{ if \(req\.method === ["']GET["']\) return next\(req\);/);
});

test('an upload fails once nothing has moved for 30 seconds, and not before', async () => {
  let x!: FakeXhr;
  class FakeXhr {
    upload: { onprogress?: (e: { loaded: number; total: number }) => void } = {};
    onabort = () => {};
    onloadend = () => {};
    sent = false;
    constructor() { x = this; }
    open() {}
    setRequestHeader() {}
    send() { this.sent = true; }
    abort() { this.onabort(); this.onloadend(); }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  const u = upload('k', 'a.txt', 5), parts: Array<number | null> = [];
  const hide = show({ waiting: () => [u], sent: (_, part) => parts.push(part) });
  try {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let error: unknown;
    const p = uploadProgress()(request(u.file), async () => { throw new Error('not by fetch'); }).catch((e: unknown) => { error = e; });
    while (!x?.sent) await new Promise((r) => setImmediate(r));
    vi.advanceTimersByTime(29_000);
    x.upload.onprogress!({ loaded: 1, total: 4 });
    vi.advanceTimersByTime(29_000);
    await new Promise((r) => setImmediate(r));
    expect(error).toBeUndefined();
    vi.advanceTimersByTime(1_000);
    await p;
    expect((error as Error).message).toBe('request timed out');
    expect(parts).toEqual([null, 0.25]);
  } finally { hide(); }
});

test('in a build: each bar fills with its own file, and the request is the one sinter would send', async () => {
  const engine = { chromium, firefox, webkit }[(process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit'];
  const a = app(), dist = join(a.root, 'dist');
  const SIZE = 24_000_000; // more than the socket buffers on both ends take at once
  const one = (list: string, label: string) => `<alloy-upload data-sn-with="{ items: ${list}, label: '${label}', multiple: true }"
      data-sn-on-add="${list} = alloy.queued(${list}, $event.detail)" data-sn-post="/api/{to}" data-sn-trigger="add"
      data-sn-body="alloy.formData({ note: 'Übung', file: $event.detail.file })" data-sn-then="${list} = alloy.sent(${list})"
      data-sn-catch="${list} = alloy.sent(${list}, $error.status + ' ' + $error.message)"></alloy-upload>`;
  writeFileSync(join(a.root, 'src/sinter.config.ts'), `import { configure, header } from '@tiaforge-ui/sinter';
import { uploadProgress } from '@tiavision/sinter-alloy';
configure({ request: [header('X-From', () => 'middleware'), uploadProgress()] });
`);
  writeFileSync(join(a.root, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Uploads</title><link rel="icon" href="data:,"></head>
<body><main data-sn-state="{ left: /** @type {Upload[]} */ ([]), right: /** @type {Upload[]} */ ([]), to: 'ok' }">
  ${one('left', 'Left')}${one('right', 'Right')}
  <input id="to" aria-label="To" data-sn-model="to"></main></body></html>
`);
  await build({
    root: a.root, logLevel: 'silent', plugins: [sinter({ libraries: ['@tiavision/sinter-alloy'], prefetch: false })],
    build: { outDir: dist, emptyOutDir: true, rollupOptions: { input: join(a.root, 'index.html') } },
  });
  const sent: Array<{ from: unknown; type: string; body: Buffer }> = [];
  const read = (req: IncomingMessage, done: (body: Buffer) => void) => {
    const parts: Buffer[] = [];
    // a pause after each part, so that the body takes long enough for the browser to tell about it on the way
    req.on('data', (d: Buffer) => { parts.push(d); req.pause(); setTimeout(() => req.resume(), 4); });
    req.on('end', () => done(Buffer.concat(parts)));
  };
  const server = createServer((req, res) => {
    const path = req.url!.split('?')[0]!;
    if (req.method !== 'POST') {
      try {
        const file = readFileSync(join(dist, path === '/' ? 'index.html' : path));
        res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html').end(file);
      } catch { res.writeHead(404).end(); }
      return;
    }
    if (path === '/api/cut') { req.once('data', () => req.socket.destroy()); return; }
    read(req, (body) => {
      sent.push({ from: req.headers['x-from'], type: req.headers['content-type']!, body });
      if (path === '/api/empty') res.writeHead(204).end();
      else if (path === '/api/bad') res.writeHead(422, { 'Content-Type': 'application/json' }).end('{"message":"Too big"}');
      else res.setHeader('Content-Type', 'application/json').end('{"id":7}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const browser = await engine.launch();
  try {
    const page = await browser.newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    // every value a bar takes, by its accessible name
    await page.evaluate(() => {
      const seen: Record<string, number[]> = (window as unknown as { seen: Record<string, number[]> }).seen = {};
      new MutationObserver(() => {
        for (const p of document.querySelectorAll('progress[value]')) {
          const l = (seen[p.getAttribute('aria-label')!] ??= []), v = Number(p.getAttribute('value'));
          if (l.at(-1) !== v) l.push(v);
        }
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    const files = (n: number) => page.locator('input[type=file]').nth(n);
    const rows = (n: number) => page.locator('.alloy-upload').nth(n).locator('[data-al-file]').evaluateAll((l) => l.map((r) => r.getAttribute('data-al-file')));
    const content = Buffer.alloc(SIZE, 'alloy');
    const file = (name: string, buffer = content) => ({ name, mimeType: 'application/octet-stream', buffer });
    await files(0).setInputFiles([file('a "1".bin')]);
    await files(1).setInputFiles([file('b.bin')]);
    await expect.poll(async () => [...await rows(0), ...await rows(1)], { timeout: 30_000 }).toEqual(['done', 'done']);
    const seen = await page.evaluate(() => (window as unknown as { seen: Record<string, number[]> }).seen);
    expect(Object.keys(seen).sort()).toEqual(['Uploading a "1".bin', 'Uploading b.bin']);
    for (const l of Object.values(seen)) {
      expect(l.length).toBeGreaterThan(1);
      expect(l.every((v, i) => v > (l[i - 1] ?? 0) && v <= 1)).toBe(true);
    }
    for (const got of sent) {
      expect(got.from).toBe('middleware');
      const form = await new Response(new Uint8Array(got.body), { headers: { 'Content-Type': got.type } }).formData();
      expect(form.get('note')).toBe('Übung');
      expect(Buffer.from(await (form.get('file') as File).arrayBuffer()).equals(content)).toBe(true);
    }
    // the answers and errors are those of any request
    const small = Buffer.alloc(200_000, 'x');
    for (const [to, text] of [['empty', 'Uploaded'], ['bad', '422 Too big'], ['cut', '0 ']] as const) {
      await page.fill('#to', to);
      await files(0).setInputFiles([file(`${to}.bin`, small)]);
      await expect.poll(() => page.locator('.alloy-upload').first().locator('[data-al-file]').last().locator('.al-state').textContent()).toContain(text);
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    if (!process.env.KEEP_APP) a.remove();
  }
}, 120_000);
