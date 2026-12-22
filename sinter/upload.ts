// <alloy-upload>: the list of files a page keeps (`alloy.queued`, `alloy.sent`), the body that sends one (`alloy.formData`), and
// which files are taken.
import type { Upload } from './sinter.types.js';

/** The file being sent: requests go out one after another in the list's order, so it is the first without a result. */
export const current = (list: readonly Upload[]): Upload | undefined => list.find((u) => !u.done && !u.error);

/** The page's list with a file to be sent, at its end, where its request is in the action's queue. A failed file sent
 * again leaves its old place. */
export function queued(list: readonly Upload[], item: Upload): Upload[] {
  const { key, name, size, file } = item;
  return [...list.filter((u) => u.key !== key), { key, name, size, file }];
}

/** The page's list once the request of the file being sent is answered: sent, or failed with `error`, in words. */
export function sent(list: readonly Upload[], error?: string): Upload[] {
  const now = current(list);
  return list.map((u) => (u === now ? { ...u, ...(error == null ? { done: true } : { error: error || 'Not sent' }) } : u));
}

/** A `multipart/form-data` body of these fields: `alloy.formData({ file: $event.detail.file, album: album.id })`. */
export function formData(fields: Readonly<Record<string, string | number | boolean | Blob | null | undefined>>): FormData {
  const body = new FormData();
  for (const [name, v] of Object.entries(fields)) if (v != null) body.append(name, v instanceof Blob ? v : String(v));
  return body;
}

/** Whether an `accept` attribute (`image/*,.pdf`) takes a file. The file dialog filters by it, a drop does not. */
export function accepts(accept: string | undefined, file: { name: string; type: string }): boolean {
  const kinds = (accept ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const name = file.name.toLowerCase(), type = file.type.toLowerCase();
  return !kinds.length || kinds.some((k) => (k.startsWith('.') ? name.endsWith(k) : k.endsWith('/*') ? type.startsWith(k.slice(0, -1)) : type === k));
}
