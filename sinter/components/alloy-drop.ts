// The script of <alloy-drop>: presses on `[data-al-drag]` items become drags (mouse: a few px; touch and pen: a held
// press), the label follows the pointer, the target under it is marked, a drop emits `move`. It writes the component's
// state and temper's `data-tm-lifted` / `data-tm-drop` on the page's item and target; the decisions are ../drop.ts.
import { capture } from '../pointer.js';
import { AlloyDropComponent } from './alloy-drop.html';
import { HOLD, edgeStep, pressAt, targetAt, type Press } from '../drop.js';

interface Pending extends Press {
  id: number;
  key: string;
  item: HTMLElement;
  timer: number;
}

interface Dragging {
  id: number;
  key: string;
  item: HTMLElement;
  over: HTMLElement | null;
  x: number;
  y: number;
  frame: number;
}

export class AlloyDrop extends AlloyDropComponent {
  #stop = new AbortController();
  #pending: Pending | null = null;
  #drag: Dragging | null = null;
  /** the click that ends a mouse drag goes nowhere */
  #swallow = false;
  /** a drag cancelled while its button is still held (Escape): the click of that button's release goes nowhere too */
  #held: number | null = null;

  connected() {
    const signal = this.#stop.signal, root = this.root;
    root.addEventListener('pointerdown', (e) => this.#down(e), { signal });
    // pointer moves and ends anywhere in the page (a touch is not captured until it drags)
    document.addEventListener('pointermove', (e) => this.#move(e), { signal });
    document.addEventListener('pointerup', (e) => this.#up(e), { signal });
    document.addEventListener('pointercancel', (e) => {
      if (this.#held === e.pointerId) { this.#held = null; this.#swallow = false; }
      this.#end(e.pointerId, null);
    }, { signal });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.#drag) { e.preventDefault(); this.#held = this.#drag.id; this.#end(this.#drag.id, null); }
    }, { signal, capture: true });
    // on the window, capturing: before any listener of the page's (sinter's own run from the document)
    window.addEventListener('click', (e) => {
      if (!this.#swallow || !root.contains(e.target as Node | null)) return;
      this.#swallow = false;
      e.preventDefault();
      e.stopPropagation();
    }, { signal, capture: true });
    // a held touch: no context menu, and while a drag is on the page does not scroll
    root.addEventListener('contextmenu', (e) => { if (this.#pending || this.#drag) e.preventDefault(); }, { signal });
    document.addEventListener('touchmove', (e) => { if (this.#drag) e.preventDefault(); }, { signal, passive: false });
  }

  disconnected() {
    this.#stop.abort();
    this.#clear();
  }

  #down(e: PointerEvent) {
    if (this.props.disabled || this.#drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const item = (e.target as Element | null)?.closest?.<HTMLElement>('[data-al-drag]');
    if (!item || !this.root.contains(item)) return;
    const kind = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    const pending: Pending = { id: e.pointerId, key: item.getAttribute('data-al-drag') ?? '', item, kind, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, timer: 0 };
    // a touch that is held still lifts the item without moving
    if (kind === 'touch') pending.timer = window.setTimeout(() => this.#pending === pending && this.#lift(pending, pending.x0, pending.y0), HOLD);
    this.#pending = pending;
  }

  #move(e: PointerEvent) {
    const p = this.#pending;
    if (p && p.id === e.pointerId) {
      const next = pressAt(p, e.clientX, e.clientY, e.timeStamp);
      if (next === 'scroll') this.#forget();
      else if (next === 'drag') this.#lift(p, e.clientX, e.clientY);
      return;
    }
    const d = this.#drag;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    this.#at(e.clientX, e.clientY);
  }

  #up(e: PointerEvent) {
    if (this.#held === e.pointerId) {
      // the release of a drag Escape cancelled: its click (right after) is swallowed, then nothing more
      this.#held = null;
      setTimeout(() => (this.#swallow = false));
      return;
    }
    if (this.#pending?.id === e.pointerId) return this.#forget();
    const d = this.#drag;
    if (!d || d.id !== e.pointerId) return;
    this.#at(e.clientX, e.clientY);
    this.#end(d.id, d.over?.getAttribute('data-al-drop') ?? null);
  }

  #lift(p: Pending, x: number, y: number) {
    this.#forget();
    capture(p.item, p.id);
    p.item.setAttribute('data-tm-lifted', '');
    this.#drag = { id: p.id, key: p.key, item: p.item, over: null, x, y, frame: 0 };
    if (p.kind === 'mouse') this.#swallow = true;
    this.state.lifted = p.key;
    this.emit('lift', p.key);
    this.#at(x, y);
    this.#scroll();
  }

  /** the pointer is at (x, y): the label follows, the target under it is marked */
  #at(x: number, y: number) {
    const d = this.#drag;
    if (!d) return;
    d.x = x; d.y = y;
    this.state.x = x; this.state.y = y;
    const t = targetAt(document.elementFromPoint(x, y), this.root);
    if (t?.el !== d.over) {
      d.over?.removeAttribute('data-tm-drop');
      t?.el.setAttribute('data-tm-drop', 'inside');
      d.over = t?.el ?? null;
    }
  }

  /** each frame of a drag: a scrolling box under the pointer scrolls near its edges */
  #scroll = () => {
    const d = this.#drag;
    if (!d) return;
    const box = scroller(document.elementFromPoint(d.x, d.y));
    if (box) {
      const r = box.getBoundingClientRect(), dy = edgeStep(d.y, r.top, r.bottom);
      if (dy) { box.scrollTop += dy; this.#at(d.x, d.y); }
    }
    d.frame = requestAnimationFrame(this.#scroll);
  };

  /** the drag ends: on a target (`move`), or not (`cancel`) */
  #end(id: number, target: string | null) {
    if (this.#pending?.id === id) return this.#forget();
    const d = this.#drag;
    if (!d || d.id !== id) return;
    this.#clear();
    // a mouse drag's click comes right after pointerup, or not at all (released elsewhere): forget it after this task;
    // a drag Escape cancelled forgets it at its button's release (#up)
    if (this.#held !== id) setTimeout(() => (this.#swallow = false));
    if (target != null) this.emit('move', { key: d.key, target });
    else this.emit('cancel', d.key);
  }

  #forget() {
    if (this.#pending) clearTimeout(this.#pending.timer);
    this.#pending = null;
  }

  #clear() {
    this.#forget();
    const d = this.#drag;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    d.item.removeAttribute('data-tm-lifted');
    d.over?.removeAttribute('data-tm-drop');
    this.#drag = null;
    this.state.lifted = '';
  }
}

/** the nearest box that scrolls vertically, from `el` up */
function scroller(el: Element | null): HTMLElement | null {
  for (let n = el as HTMLElement | null; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}
