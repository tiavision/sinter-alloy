// The round trip <alloy-sortable> makes itself (props `resource` and `save`), apart from the DOM so it is unit-tested:
// what the optimistic change writes and what the request sends, and what an answer gives back.
import { midway } from './order.js';
import type { Move } from './sinter.types.js';

/**
 * The new order of a list after `move`: every key in order (the request's `order`) and the moved item's new value of
 * the sort field (the optimistic change). Null when the list no longer has the item.
 *
 * The item is placed by its new neighbours' keys (`after`, else `before`), not by index: the rows shown may be a part
 * of the resource (one account's identities, a filtered list), and the rest keeps its place around them.
 */
export function saveOrder<T extends object>(list: readonly T[], move: Move, keyOf: (item: T) => string, field: string):
  { keys: string[]; value: number } | null {
  const item = list.find((x) => keyOf(x) === move.key);
  if (!item) return null;
  const out = list.filter((x) => x !== item);
  const after = move.after != null ? out.findIndex((x) => keyOf(x) === move.after) : -1;
  const before = move.before != null ? out.findIndex((x) => keyOf(x) === move.before) : -1;
  // neither neighbour in the list (a list of one, a neighbour gone meanwhile): the index the row was dropped at
  const i = after >= 0 ? after + 1 : before >= 0 ? before : Math.max(0, Math.min(move.to, out.length));
  const prev = out[i - 1] as Record<string, unknown> | undefined, next = out[i] as Record<string, unknown> | undefined;
  out.splice(i, 0, item);
  return { keys: out.map(keyOf), value: midway(prev?.[field], next?.[field]) };
}

/**
 * The sort values an answer gives, by key: the answer is the list (an array of items), or an object holding one
 * (`{ folders: [...] }`); items without the field are skipped. Anything else (no body, another shape) gives none.
 */
export function saved(answer: unknown, keyOf: (item: object) => string, field: string): Array<[string, number]> {
  const list = Array.isArray(answer) ? answer
    : answer && typeof answer === 'object' ? Object.values(answer).find(Array.isArray) : undefined;
  if (!list) return [];
  return list.flatMap((x): Array<[string, number]> => {
    if (!x || typeof x !== 'object') return [];
    const v = Number((x as Record<string, unknown>)[field]);
    try { return Number.isFinite(v) ? [[keyOf(x), v]] : []; } catch { return []; }
  });
}

/** The given fields of each item in an answer (the list, or an object holding it), by key: a board's group and rank. */
export function savedFields(answer: unknown, keyOf: (item: object) => string, fields: readonly string[]): Array<[string, Record<string, unknown>]> {
  const list = Array.isArray(answer) ? answer
    : answer && typeof answer === 'object' ? Object.values(answer).find(Array.isArray) : undefined;
  if (!list) return [];
  return list.flatMap((x): Array<[string, Record<string, unknown>]> => {
    if (!x || typeof x !== 'object') return [];
    const got = Object.fromEntries(fields.filter((f) => f in x).map((f) => [f, (x as Record<string, unknown>)[f]]));
    try { return Object.keys(got).length ? [[keyOf(x), got]] : []; } catch { return []; }
  });
}
