// The script of <alloy-combobox>: the list opened and closed, what is typed told to the page (`search`), a pick written
// into the field. The rows are markup over `items`; the keys and the mark are sinter's data-sn-options.
import { AlloyComboboxComponent } from './alloy-combobox.html';

const count = (n: number) => (n === 1 ? '1 suggestion' : `${n} suggestions`);
let ids = 0;

type Field = HTMLInputElement | HTMLTextAreaElement;

export class AlloyCombobox extends AlloyComboboxComponent {
  #stop = new AbortController();
  /** the text of the last `search` */
  #searched = '';
  /** the items shown, and whether they came after the last keystroke */
  #items: readonly any[] | null | undefined;
  #fresh = false;
  #picking = false;

  connected() {
    const signal = this.#stop.signal, { list } = this.refs;
    if (!this.#field() && this.root.querySelector('input, textarea')) throw new Error('alloy-combobox: the input in the slot `field` needs data-sn-options');
    list.id = `al-combobox-${++ids}`;
    this.#items = this.props.items;
    this.#expanded();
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
      if (key === 'ArrowDown' && !this.state.open && !field.readOnly && (altKey || field.localName === 'input')) {
        e.preventDefault();
        this.#search(field);
      }
      // Tab in sinter's combobox picks the only option, marked or not. Until the page has answered the last keystroke,
      // that option is an older text's: Tab only leaves the field
      if (key === 'Tab' && !this.#fresh && !field.hasAttribute('aria-activedescendant')) e.stopPropagation();
    });
    on('focusout', () => this.#close());
    on('sn-dismiss', () => this.#close());
    // a press on the list itself (its scrollbar, its edge) keeps the focus in the field: losing it would close the list
    list.addEventListener('mousedown', (e) => e.preventDefault(), { signal });
    // after the page's own handler, which may have prevented it
    this.root.addEventListener('pick', (e) => {
      if (e.target instanceof Node && list.contains(e.target)) this.#picked((e as CustomEvent).detail, e.defaultPrevented);
    }, { signal });
  }

  propsChanged() {
    if (this.props.items === this.#items) return;
    this.#items = this.props.items;
    this.#fresh = true;
    this.#shown();
  }

  disconnected() {
    this.#stop.abort();
  }

  #field = () => this.root.querySelector<Field>('input[data-sn-options], textarea[data-sn-options]');

  #expanded() {
    const field = this.#field();
    field?.setAttribute('aria-expanded', String(this.state.open && !!this.props.items?.length));
    field?.setAttribute('aria-controls', this.refs.list.id);
  }

  #shown() {
    this.#expanded();
    this.state.said = this.state.open && this.#items ? (this.props.text?.count ?? count)(this.#items.length) : '';
  }

  #tell(text: string) {
    if (text === this.#searched) return;
    this.#searched = text;
    this.emit('search', text);
  }

  #search(field: Field) {
    this.#fresh = false;
    this.state.open = true;
    this.#expanded();
    this.#tell(field.value);
  }

  #close() {
    this.state.open = false;
    this.#shown();
    this.#field()?.removeAttribute('aria-activedescendant');
    this.#tell('');
  }

  #picked(item: any, prevented: boolean) {
    const field = this.#field();
    this.#close();
    if (prevented || !field) return;
    field.value = this.props.nameOf ? this.props.nameOf(item) : String(item);
    // as if typed: the field's model and the handlers around it run
    this.#picking = true;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    this.#picking = false;
  }
}
