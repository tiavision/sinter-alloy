// Popovers the pickers open from their button, without ids (an id bound from data could clobber globals, SN503): the
// button toggles it and is its source, which anchors it there (temper's data-tm-menu opens under its anchor) and gives
// the focus back to the button when it closes.

/** Opens `popover` from `source`, where the browser takes a source (Chromium 133+), else plainly. */
export function show(popover: HTMLElement, source: HTMLElement) {
  try { (popover.showPopover as (o?: { source?: HTMLElement }) => void)({ source }); } catch { popover.showPopover(); }
}

/** The button in a picker's trigger box: its own, or the page's in the slot `button`. */
export function trigger(box: HTMLElement): HTMLElement {
  const el = box.querySelector<HTMLElement>('button, [role="button"]');
  if (!el) throw new Error('alloy: a picker needs a button (its own, or one in the slot `button`)');
  return el;
}

/** `source` toggles `popover`, which opens under `anchor` (the source itself unless given: the date field anchors it
 * to the whole field, so it starts under the text, not under the button at its end); `opened` hears every open and
 * close (for aria-expanded). */
export function openFrom(source: HTMLElement, popover: HTMLElement, signal: AbortSignal, opened: (open: boolean) => void, anchor = source) {
  source.addEventListener('click', () => (popover.matches(':popover-open') ? popover.hidePopover() : show(popover, anchor)), { signal });
  // the source's state for assistive technology, written here: a page's own button (a slot) has no binding for it
  source.setAttribute('aria-haspopup', 'dialog');
  source.setAttribute('aria-expanded', 'false');
  popover.addEventListener('toggle', (e) => {
    const open = (e as ToggleEvent).newState === 'open';
    source.setAttribute('aria-expanded', String(open));
    opened(open);
  }, { signal });
}
