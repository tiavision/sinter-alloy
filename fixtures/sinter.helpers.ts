import type { Contact } from './sinter.types.js';

// The fixture pages' helpers module, as an app writes its own: the package, by its name, as the
// namespace `alloy` (the package imports itself through its `exports`).
export * as alloy from '@tiavision/sinter-alloy';

// fixtures/combobox.html: the lookups a page brings, as caley's mail and event forms have them
const lastStart = (v: string) => v.lastIndexOf(',') + 1;
export const contactsLike = (list: readonly Contact[], q: string) =>
  (q ? list.filter((c) => `${c.name} ${c.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : []);
export const contactLabel = (c: Contact) => `${c.name} <${c.email}>`;
/** contacts first, then the addresses the server has seen that no contact has */
export const recipientsLike = (list: readonly Contact[], seen: readonly string[], q: string) => {
  const found = contactsLike(list, q);
  return q ? [...found.map(contactLabel), ...seen.filter((a) => !found.some((c) => c.email === a))] : [];
};
/** the last entry of an address list, once it has two characters */
export const lastAddress = (v: string) => (/^\s*(\S.+)$/.exec(v.slice(lastStart(v)))?.[1] ?? '').trim();
export const withAddress = (v: string, a: string) => `${lastStart(v) ? `${v.slice(0, lastStart(v))} ` : ''}${a}, `;
export const dayHints = (t: string) => (/^mon/i.test(t) ? [{ label: 'Monday', day: 'mon', cut: 4 }] : []);
