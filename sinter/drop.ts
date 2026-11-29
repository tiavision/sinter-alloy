// <alloy-drop>'s decisions, pure: when a press becomes a drag, which target a point is over, how fast to scroll.

/** a mouse drags after this many px; a touch or pen after a press held this long (ms) and moved at most `SLOP` px */
export const MOUSE_START = 5, HOLD = 400, SLOP = 8;
/** how close to a scrolling box's edge (px) the pointer scrolls it, and how fast at the edge (px per frame) */
export const EDGE = 40, SPEED = 14;

export type Press = { kind: 'mouse' | 'touch'; x0: number; y0: number; t0: number };

/**
 * What a pressed pointer that has moved to (x, y) at time t does: start a drag, wait, or give up (a touch that moved
 * before the hold is a scroll or a swipe, not a drag).
 */
export function pressAt(p: Press, x: number, y: number, t: number): 'drag' | 'wait' | 'scroll' {
  const d = Math.hypot(x - p.x0, y - p.y0);
  if (p.kind === 'mouse') return d >= MOUSE_START ? 'drag' : 'wait';
  if (d > SLOP) return 'scroll';
  return t - p.t0 >= HOLD ? 'drag' : 'wait';
}

/** The target key under a point: the nearest `[data-al-drop]` of the element there, inside `root`, unless refused. */
export function targetAt(el: Element | null, root: Element): { key: string; el: HTMLElement } | null {
  const t = el?.closest?.<HTMLElement>('[data-al-drop]');
  if (!t || !root.contains(t) || t.getAttribute('aria-disabled') === 'true') return null;
  return { key: t.getAttribute('data-al-drop') ?? '', el: t };
}

/** The scroll step for a pointer at `pos` in a box from `start` to `end` (px): toward the near edge, 0 away from both. */
export function edgeStep(pos: number, start: number, end: number): number {
  if (end - start < EDGE * 3) return 0;
  if (pos < start + EDGE) return -Math.ceil(SPEED * (1 - Math.max(0, pos - start) / EDGE));
  if (pos > end - EDGE) return Math.ceil(SPEED * (1 - Math.max(0, end - pos) / EDGE));
  return 0;
}
