// The script of <alloy-combobox>: what is typed looked up (the page's options at once, the server's after a pause), the
// list opened and closed, a pick written into the field. The keys and the mark are sinter's data-sn-options.
import { instance, type App } from '@tiaforge-ui/sinter';
import { AlloyComboboxComponent } from './alloy-combobox.html';
import { optionsIn, suggestions } from '../combobox.js';

const WAIT = 150;
const count = (n: number) => (n === 1 ? '1 suggestion' : `${n} suggestions`);
let ids = 0;

type Field = HTMLInputElement | HTMLTextAreaElement;

export class AlloyCombobox extends AlloyComboboxComponent {
  #stop = new AbortController();
  #ask: AbortController | null = null;
  #timer = 0;
  #open = false;
  #picking = false;
  #remote: readonly any[] = [];

  connected() {
    const signal = this.#stop.signal, { list } = this.refs;
    if (!this.#field() && this.root.querySelector('input, textarea')) throw new Error('alloy-combobox: the input in the slot `field` needs data-sn-options');
    list.id = `al-combobox-${++ids}`;
    this.#expanded(false);
    // heard on the root, so a field the page swaps for another (a branch in the slot) works too
    const on = (type: string, run: (e: Event, field: Field) => void) =>
      this.root.addEventListener(type, (e) => { const f = this.#field(); if (f && e.target === f) run(e, f); }, { signal });
    on('input', (e, field) => {
      // only its own field's text: the page's field has the page's model
      if (field.hasAttribute('data-al-own')) this.emit('change', field.value);
      if (!this.#picking && !(e as InputEvent).isComposing) this.#search(field);
    });
    // an input method's text (Japanese, Chinese) is looked up once it is composed
    on('compositionend', (_, field) => this.#search(field));
    on('keydown', (e, field) => {
      const { key, altKey } = e as KeyboardEvent;
      if (key === 'ArrowDown' && !this.#open && !field.readOnly && (altKey || field.localName === 'input')) {
        e.preventDefault();
        this.#search(field);
      }
      // Tab in sinter's combobox picks the only option, marked or not. While the server's answer to this text is out,
      // that option is an older text's: Tab only leaves the field
      if (key === 'Tab' && this.state.loading && !field.hasAttribute('aria-activedescendant')) e.stopPropagation();
    });
    on('focusout', () => this.#close());
    on('sn-dismiss', () => this.#close());
    // a press on the list itself (its scrollbar, its edge) keeps the focus in the field, which would close it
    list.addEventListener('mousedown', (e) => e.preventDefault(), { signal });
    list.addEventListener('click', (e) => {
      const key = (e.target as Element).closest('[role="option"]')?.getAttribute('data-al-key');
      const hit = key == null ? undefined : this.state.list.find((o) => o.key === key);
      if (hit) this.#pick(hit.option);
    }, { signal });
  }

  // the page's options may have loaded since
  propsChanged() {
    if (this.#open) this.#show();
  }

  disconnected() {
    this.#stop.abort();
    this.#ask?.abort();
    clearTimeout(this.#timer);
  }

  #field = () => this.root.querySelector<Field>('input[data-sn-options], textarea[data-sn-options]');

  #expanded(open: boolean) {
    const field = this.#field();
    field?.setAttribute('aria-expanded', String(open));
    field?.setAttribute('aria-controls', this.refs.list.id);
  }

  #search(field: Field) {
    const { src, query, min } = this.props, q = (query ? query(field.value) : field.value).trim();
    clearTimeout(this.#timer);
    this.#ask?.abort();
    if (q.length < (min ?? 1)) return this.#close();
    this.#open = true;
    this.state.q = q;
    this.state.loading = !!src;
    this.#show();
    if (!src) return;
    const { signal } = (this.#ask = new AbortController());
    this.#timer = window.setTimeout(async () => {
      let got: readonly any[] = [];
      try {
        const answer = await mounted(this.root)?.request(`${src}${src.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}`, { signal });
        got = (this.props.read ?? optionsIn)(answer);
      } catch { /* suggestions are a help: a failed request offers none */ }
      if (signal.aborted) return; // typed on, picked or left since
      this.#remote = got;
      this.state.loading = false;
      this.#show();
    }, WAIT);
  }

  #show() {
    const { options, labelOf, keyOf, text } = this.props;
    const list = suggestions([...(options?.(this.state.q) ?? []), ...this.#remote], labelOf, keyOf);
    this.state.list = list;
    this.#expanded(list.length > 0);
    // a marked option that is gone takes the mark with it
    const marked = this.refs.list.querySelector('[data-sn-marked]')?.getAttribute('data-al-key');
    if (!list.some((o) => o.key === marked)) this.#field()?.removeAttribute('aria-activedescendant');
    if (!this.state.loading) this.state.said = (text?.count ?? count)(list.length);
  }

  #close() {
    clearTimeout(this.#timer);
    this.#ask?.abort();
    this.#open = false;
    this.#remote = [];
    this.state.list = [];
    this.state.loading = false;
    this.state.said = '';
    this.#expanded(false);
    this.#field()?.removeAttribute('aria-activedescendant');
  }

  #pick(option: any) {
    const field = this.#field();
    this.#close();
    if (!this.emit('pick', option) || !field) return; // prevented: the page changes the field itself
    const { insert, labelOf } = this.props;
    field.value = insert ? insert(field.value, option) : suggestions([option], labelOf)[0]!.label;
    // as if typed: the field's model and the handlers around it run
    this.#picking = true;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    this.#picking = false;
  }
}

/** The page's app around `el` (its mount root: the document, or a root given to sinter's mount). */
function mounted(el: Element): App | null {
  for (let n: Node | null = el; n; n = n.parentNode) {
    try { return instance(n as Element | Document); } catch { /* not a mount root */ }
  }
  return null;
}
