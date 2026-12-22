// The script of <alloy-multiselect>: the list opened, closed and narrowed by the text, Backspace, the focus kept in the
// field. A pick is markup (the option's own click); the keys and the mark are sinter's data-sn-options.
import { AlloyMultiselectComponent } from './alloy-multiselect.html';
import { matching } from '../multiselect.js';

const count = (n: number) => (n === 1 ? '1 option' : `${n} options`);
let ids = 0;

export class AlloyMultiselect extends AlloyMultiselectComponent {
  #stop = new AbortController();
  #items: readonly any[] | null | undefined;

  connected() {
    const signal = this.#stop.signal, { input, field, list } = this.refs;
    list.id = `al-multiselect-${++ids}`;
    input.setAttribute('aria-controls', list.id);
    this.#items = this.props.items;
    input.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) this.#show(); }, { signal });
    input.addEventListener('compositionend', () => this.#show(), { signal });
    // the field's own `change` (its text, when it is left) is not the component's: stopped on the window, capturing, before
    // sinter hears it on the document and runs the tag's handler
    window.addEventListener('change', (e) => { if (e.target === input) e.stopPropagation(); }, { signal, capture: true });
    input.addEventListener('focusout', () => this.#close(), { signal });
    // a press anywhere in the box types in it; the focus stays there while chips and options are pressed
    field.addEventListener('mousedown', (e) => {
      if (e.target === input || this.props.disabled) return;
      e.preventDefault();
      input.focus();
    }, { signal });
    field.addEventListener('click', (e) => {
      if (!this.props.disabled && !(e.target as Element).closest('button')) this.#show();
    }, { signal });
    list.addEventListener('mousedown', (e) => e.preventDefault(), { signal });
    this.root.addEventListener('keydown', (e) => this.#key(e), { signal });
    this.root.addEventListener('sn-dismiss', () => this.#close(), { signal });
    // a pick with a text typed: the text was for that option
    this.root.addEventListener('change', () => {
      if (input.value) { input.value = ''; if (this.state.open) this.#show(); }
    }, { signal });
  }

  propsChanged() {
    if (this.props.items === this.#items) return;
    this.#items = this.props.items;
    if (this.state.open) this.#show();
  }

  disconnected() {
    this.#stop.abort();
  }

  #show() {
    const { text, items, nameOf } = this.props, typed = this.refs.input.value;
    this.state.hits = matching(items ?? [], nameOf ?? String, typed);
    this.state.open = true;
    this.state.said = items ? (text?.count ?? count)(this.state.hits.length) : '';
  }

  #close() {
    this.state.open = false;
    this.state.said = '';
    this.refs.input.value = '';
    this.refs.input.removeAttribute('aria-activedescendant');
  }

  #key(e: KeyboardEvent) {
    const { input, list } = this.refs, { value } = this.props;
    if (e.target !== input || e.isComposing) return;
    // Tab leaves the field: sinter's would pick the marked or the only option, and so could drop one that is picked
    if (e.key === 'Tab') return e.stopPropagation();
    if (e.key === 'ArrowDown' && !this.state.open) {
      e.preventDefault();
      this.#show();
    } else if (e.key === 'Backspace' && !input.value && value.length) {
      this.emit('change', value.slice(0, -1));
    } else if (e.key === 'Enter' && this.state.open) {
      // never sends a form around it while the list is open; the marked option is sinter's to pick
      e.preventDefault();
      if (input.value && !input.hasAttribute('aria-activedescendant')) list.querySelector<HTMLElement>('[role=option]')?.click();
    }
  }
}
