// @vitest-environment jsdom
// The drop's decisions: pure.
import { expect, test } from 'vitest';
import { edgeStep, pressAt, targetAt } from '../sinter/drop.js';

test('a press: a mouse drags after 5 px; a touch after a still hold, and moving before it is a scroll', () => {
  const mouse = { kind: 'mouse' as const, x0: 10, y0: 10, t0: 0 };
  expect(pressAt(mouse, 12, 12, 50)).toBe('wait');
  expect(pressAt(mouse, 10, 16, 50)).toBe('drag');
  const touch = { kind: 'touch' as const, x0: 10, y0: 10, t0: 0 };
  expect(pressAt(touch, 12, 13, 100)).toBe('wait');
  expect(pressAt(touch, 12, 13, 400)).toBe('drag');
  expect(pressAt(touch, 10, 30, 100)).toBe('scroll');
});

test('the target under a point: the nearest one inside the component, not a refused one', () => {
  document.body.innerHTML = `<div id="root"><button data-al-drop="a"><span id="in">A</span></button>
    <button data-al-drop="b" aria-disabled="true"><span id="off">B</span></button><p id="none">x</p></div>
    <button data-al-drop="c"><span id="out">C</span></button>`;
  const root = document.getElementById('root')!;
  expect(targetAt(document.getElementById('in'), root)?.key).toBe('a');
  expect(targetAt(document.getElementById('off'), root)).toBeNull();
  expect(targetAt(document.getElementById('none'), root)).toBeNull();
  expect(targetAt(document.getElementById('out'), root)).toBeNull();
  expect(targetAt(null, root)).toBeNull();
});

test('edge scrolling: toward the near edge, faster closer to it; none in the middle or in a small box', () => {
  expect(edgeStep(500, 0, 1000)).toBe(0);
  expect(edgeStep(0, 0, 1000)).toBe(-14);
  expect(edgeStep(30, 0, 1000)).toBeLessThan(0);
  expect(edgeStep(30, 0, 1000)).toBeGreaterThan(-14);
  expect(edgeStep(995, 0, 1000)).toBeGreaterThan(0);
  expect(edgeStep(5, 0, 100)).toBe(0);
});
