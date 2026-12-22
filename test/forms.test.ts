// The form controls' decisions: pure.
import { expect, test } from 'vitest';
import { matching } from '../sinter/multiselect.js';
import { tabAt } from '../sinter/tabs.js';
import { accepts, current, formData, queued, sent } from '../sinter/upload.js';
import type { Upload } from '../sinter/sinter.types.js';

test('options: every word, anywhere in the name, accents and case ignored, in their order', () => {
  const all = ['Élise Martin', 'Martin Olsen', 'Elena'];
  expect(matching(all, String, '')).toEqual(all);
  expect(matching(all, String, 'el')).toEqual(['Élise Martin', 'Elena']);
  expect(matching(all, String, ' MART e ')).toEqual(['Élise Martin', 'Martin Olsen']);
  expect(matching(all, String, 'xyz')).toEqual([]);
});

test('tabs: the arrows go round and follow the reading direction; other keys are not theirs', () => {
  expect(tabAt('ArrowRight', 2, 3, false)).toBe(0);
  expect(tabAt('ArrowLeft', 0, 3, false)).toBe(2);
  expect(tabAt('ArrowLeft', 0, 3, true)).toBe(1);
  expect(tabAt('Home', 2, 3, false)).toBe(0);
  expect(tabAt('End', 0, 3, false)).toBe(2);
  expect(tabAt('ArrowDown', 0, 3, false)).toBeNull();
  expect(tabAt('Home', 0, 0, false)).toBeNull();
});

test('upload: a file joins at the end; the first without a result is the one settled; one sent again starts over', () => {
  const item = (key: string): Upload => ({ key, name: `${key}.txt`, size: 1, file: new File(['x'], `${key}.txt`) });
  const a = item('a'), b = item('b');
  let list = queued(queued([], a), b);
  expect(current(list)).toEqual(a);
  list = sent(list, 'no');
  expect(list).toEqual([{ ...a, error: 'no' }, b]);
  expect(current(list)).toEqual(b);
  list = queued(list, list[0]!);
  expect(list).toEqual([b, a]);
  list = sent(sent(list), '');
  expect(list).toEqual([{ ...b, done: true }, { ...a, error: 'Not sent' }]);
  expect(current(list)).toBeUndefined();
  expect(sent(list)).toEqual(list);
});

test('accept: extensions, types and wildcards; the body leaves out what is empty', () => {
  const png = { name: 'A.PNG', type: 'image/png' }, unknown = { name: 'notes.md', type: '' };
  expect(accepts(undefined, png)).toBe(true);
  expect(accepts('image/*', png)).toBe(true);
  expect(accepts('.jpg, .png', png)).toBe(true);
  expect(accepts('image/jpeg', png)).toBe(false);
  expect(accepts('.md', unknown)).toBe(true);
  expect(accepts('text/*', unknown)).toBe(false);
  expect([...formData({ n: 0, ok: false, none: null, gone: undefined })]).toEqual([['n', '0'], ['ok', 'false']]);
});
