// The script of <alloy-tabs>: the keys on the tabs, the tab picked (kept here until the page gives a value), and the ids
// that tie each tab to its panel.
import { AlloyTabsComponent } from './alloy-tabs.html';
import { tabAt } from '../tabs.js';

let ids = 0;

export class AlloyTabs extends AlloyTabsComponent {
  #stop = new AbortController();
  #items: readonly any[] | null | undefined;

  connected() {
    const signal = this.#stop.signal;
    this.#tie();
    // on the tab list: not the picks of tabs inside a panel
    this.refs.tabs.addEventListener('pick', (e) => {
      const key = (e as CustomEvent<string>).detail;
      this.state.picked = key;
      this.emit('change', key);
    }, { signal });
    this.refs.tabs.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const tabs = this.#own('tab'), at = tabs.indexOf((e.target as Element).closest<HTMLElement>('[role=tab]')!);
      const to = at < 0 ? null : tabAt(e.key, at, tabs.length, getComputedStyle(this.root).direction === 'rtl');
      if (to == null) return;
      e.preventDefault();
      tabs[to]!.focus();
      tabs[to]!.click();
    }, { signal });
  }

  propsChanged() {
    // the page keeps it: when its value goes away (Back to a URL without one), the first tab, not the last pick
    if (this.props.value != null) this.state.picked = '';
    if (this.props.items !== this.#items) this.#tie();
  }

  disconnected() {
    this.#stop.abort();
  }

  /** this component's tabs or panels, not those of tabs inside a panel */
  #own = (what: 'tab' | 'panel') =>
    [...(what === 'tab' ? this.refs.tabs : this.root).children].filter((el): el is HTMLElement => el.hasAttribute(`data-al-${what}`));

  #tie() {
    this.#items = this.props.items;
    const tabs = this.#own('tab');
    this.#own('panel').forEach((panel, i) => {
      const tab = tabs[i];
      if (!tab) return;
      tab.id ||= `al-tab-${++ids}`;
      panel.id ||= `al-panel-${++ids}`;
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('aria-labelledby', tab.id);
    });
  }
}
