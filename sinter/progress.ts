// How much of a file is sent, for <alloy-upload>: a request middleware the app adds to its sinter config. The page's action
// still sends the file; for a request that carries the file an <alloy-upload> on the page is sending, this makes the
// last step with XMLHttpRequest, since `fetch` does not tell how far it is. Tokens, allowed origins and what a 401 does stay
// sinter's: they are around the middleware.
import type { Middleware } from '@tiaforge-ui/sinter';
import type { Upload } from './sinter.types.js';

/** an <alloy-upload> on the page: its files without a result, and what it does when a part (0 to 1) of one is sent */
interface Shown {
  waiting(): readonly Upload[];
  sent(key: string, part: number | null): void;
}
const shown = new Set<Shown>();
/** the keys of the files being sent */
const going = new Set<string>();

/** Adds an <alloy-upload>; returns what removes it. */
export function show(upload: Shown): () => void {
  shown.add(upload);
  return () => { shown.delete(upload); };
}

/** ms without any movement after which an upload fails; also how long the answer may take after the last part */
const STILL = 30_000;
/** a middleware sees only the encoded body: the file's name is looked for in this much of its start */
const HEAD = 65_536;

/** The file a multipart body carries, by its name in the body's start (as browsers write it there) and its size. */
export function carried<T extends { name: string; size: number }>(files: readonly T[], head: string, total: number): T | undefined {
  const named = (f: T) => head.includes(`; filename="${f.name.replace(/\n/g, '%0A').replace(/\r/g, '%0D').replace(/"/g, '%22')}"`);
  // of two with one name, the larger that fits: the rest of a body is small
  return files.filter((f) => f.size <= total && named(f)).sort((a, b) => b.size - a.size)[0];
}

/**
 * Request middleware that fills the bar of <alloy-upload>: `configure({ request: [..., uploadProgress()] })` in the app's
 * src/sinter.config.ts, as the last of the list. Such an upload also fails only once nothing has moved for 30 seconds.
 * Every other request goes on as it is.
 */
export function uploadProgress(): Middleware {
  return async (req, next) => {
    // first, in these words: sinter's build reads it, and keeps the requests it sends early (all GETs)
    if (req.method === 'GET') return next(req);
    // (XMLHttpRequest cannot leave the credentials out)
    if (!shown.size || req.credentials === 'omit' || !req.headers.get('Content-Type')?.startsWith('multipart/form-data')) return next(req);
    const body = await req.blob();
    const files = [...shown].flatMap((to) => to.waiting().filter((u) => !going.has(u.key)).map((u) => ({ to, key: u.key, name: u.name, size: u.size })));
    const file = carried(files, await body.slice(0, HEAD).text(), body.size);
    if (!file) return next(new Request(req, { body }));
    const { to, key } = file;
    going.add(key);
    to.sent(key, null);
    try {
      return await send(req, body, (part) => to.sent(key, part));
    } finally {
      going.delete(key);
    }
  };
}

/** Sends `req` with `body` and resolves with the response, as `fetch` does; `sent` hears each part that left. */
function send(req: Request, body: Blob, sent: (part: number) => void): Promise<Response> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(), stop = () => x.abort();
    let timer: ReturnType<typeof setTimeout> | undefined, late = false;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { late = true; stop(); }, STILL);
    };
    x.open(req.method, req.url);
    x.responseType = 'blob';
    x.withCredentials = req.credentials === 'include';
    // the body's Content-Type, with its boundary, is among them
    req.headers.forEach((v, k) => x.setRequestHeader(k, v));
    x.upload.onprogress = (e) => {
      wait();
      if (e.total) sent(e.loaded / e.total);
    };
    x.onload = () => {
      const headers = new Headers();
      for (const line of x.getAllResponseHeaders().trim().split(/[\r\n]+/)) {
        const i = line.indexOf(':');
        if (i > 0) headers.append(line.slice(0, i), line.slice(i + 1).trim());
      }
      // a response with one of these takes no body
      ok(new Response([204, 205, 304].includes(x.status) ? null : (x.response as Blob), { status: x.status, statusText: x.statusText, headers }));
    };
    x.onerror = () => no(new TypeError('Failed to fetch'));
    x.onabort = () => no(late ? new Error('request timed out') : (req.signal.reason ?? new DOMException('', 'AbortError')));
    x.onloadend = () => {
      clearTimeout(timer);
      req.signal.removeEventListener('abort', stop);
    };
    if (req.signal.aborted) return no(req.signal.reason);
    req.signal.addEventListener('abort', stop);
    wait();
    x.send(body);
  });
}
