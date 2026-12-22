// <alloy-multiselect>'s options for a text, pure.
import { fold } from './palette.js';

/** The items whose name holds every word of `query` (case and accents ignored), in their order. */
export function matching(items: readonly any[], nameOf: (item: any) => string, query: string): any[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return items.filter((it) => { const name = fold(nameOf(it)); return words.every((w) => name.includes(w)); });
}
