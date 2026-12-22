import type { Contact } from './sinter.types.js';

// The fixture pages' helpers module, as an app writes its own: the package, by its name, as the
// namespace `alloy` (the package imports itself through its `exports`).
export * as alloy from '@tiavision/sinter-alloy';

// fixtures/combobox.html: the lookups a page brings, as caley's mail and event forms have them
const has = (c: Contact, q: string) => `${c.name} ${c.email}`.toLowerCase().includes(q.toLowerCase());
const lastStart = (v: string) => v.lastIndexOf(',') + 1;
export const contactsLike = (list: readonly Contact[], q: string) => list.filter((c) => has(c, q)).slice(0, 8);
export const contactLabel = (c: Contact) => `${c.name} <${c.email}>`;
export const recipientsLike = (list: readonly Contact[], q: string) => contactsLike(list, q).map(contactLabel);
export const addressOf = (s: string) => (/<([^>]+)>$/.exec(s)?.[1] ?? s).toLowerCase();
export const lastAddress = (v: string) => v.slice(lastStart(v));
export const withAddress = (v: string, a: string) => `${lastStart(v) ? `${v.slice(0, lastStart(v))} ` : ''}${a}, `;
export const dayHints = (t: string) => (/^mon/i.test(t) ? [{ label: 'Monday', day: 'mon', cut: 4 }] : []);
