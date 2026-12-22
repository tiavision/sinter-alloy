// The combobox's suggestions, pure: what an answer holds, and the list shown of the page's and the server's options.

/** A suggestion as the list shows it. */
export interface Suggestion {
  key: string;
  label: string;
  option: any;
}

/** An option's text, unless the page gives `labelOf`: the string itself, or its `label`. */
export const labelIn = (option: any): string => (typeof option === 'string' ? option : String(option?.label ?? ''));

/** The options in an answer of the assumed shape: the list, or the first list an object holds; none in anything else. */
export function optionsIn(answer: unknown): readonly any[] {
  if (Array.isArray(answer)) return answer;
  return answer && typeof answer === 'object' ? (Object.values(answer).find(Array.isArray) ?? []) : [];
}

/** The list to show, in the order given: an option with no text is left out, and one whose key came before. */
export function suggestions(options: readonly any[], labelOf: (option: any) => string = labelIn, keyOf: (option: any) => string = labelOf): Suggestion[] {
  const seen = new Set<string>(), list: Suggestion[] = [];
  for (const option of options) {
    const label = labelOf(option), key = String(keyOf(option));
    if (!label || seen.has(key)) continue;
    seen.add(key);
    list.push({ key, label, option });
  }
  return list;
}
