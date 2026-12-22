// The combobox's list: pure. Typing, the requests and the keys are the browser test's.
import { expect, test } from 'vitest';
import { optionsIn, suggestions } from '../sinter/combobox.js';

test('optionsIn: a list, or the list an object holds; nothing in anything else', () => {
  expect(optionsIn(['a'])).toEqual(['a']);
  expect(optionsIn({ total: 1, addrs: ['a'] })).toEqual(['a']);
  for (const v of [null, undefined, 'a', 3, {}]) expect(optionsIn(v)).toEqual([]);
});

test('suggestions: strings and labels, each once, in the order given', () => {
  const labels = (l: { label: string }[]) => l.map((o) => o.label);
  expect(labels(suggestions(['b', 'a', 'b', '']))).toEqual(['b', 'a']);
  expect(labels(suggestions([{ label: 'x' }, {}, null]))).toEqual(['x']);
});

test('suggestions: a key of the page\'s own tells options of one text apart, and joins those of one key', () => {
  const people = [{ id: 1, name: 'Ann' }, { id: 2, name: 'Ann' }, { id: 1, name: 'Ann B' }];
  expect(suggestions(people, (p) => p.name).map((o) => o.label)).toEqual(['Ann', 'Ann B']);
  expect(suggestions(people, (p) => p.name, (p) => p.id).map((o) => [o.key, o.option])).toEqual([['1', people[0]], ['2', people[1]]]);
});
