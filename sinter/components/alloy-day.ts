// The script of <alloy-day>: the calendar opened from the button (its own or the page's), a pick.
import { openFrom, trigger } from '../popover.js';
import { AlloyDayComponent } from './alloy-day.html';
import { todayIso } from '../calendar.js';

export class AlloyDay extends AlloyDayComponent {
  #stop = new AbortController();
  /** the button the calendar opens from: the component's, or the page's in the slot `button` */
  #toggle: HTMLElement | null = null;

  connected() {
    const signal = this.#stop.signal, { popover } = this.refs, toggle = trigger(this.refs.trigger);
    this.#toggle = toggle;
    this.state.today = todayIso();
    openFrom(toggle, popover, signal, (open) => {
      if (open) this.state.today = todayIso();
      this.state.open = open;
      if (open) requestAnimationFrame(() => popover.querySelector<HTMLElement>('[data-al-day][tabindex="0"]')?.focus());
    });
    popover.addEventListener('pick', (e) => {
      const iso = (e as CustomEvent<string>).detail;
      e.stopPropagation();
      popover.hidePopover();
      this.#toggle?.focus();
      this.emit('change', iso);
    }, { signal });
  }

  disconnected() {
    this.#stop.abort();
  }
}
