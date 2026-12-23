// The script of <alloy-upload>: files from the dialog or a drop, checked and told to the page one by one (`add`).
// The page's action sends them; the rows are markup over `items`.
import { bytes } from '@tiaforge-ui/sinter';
import { AlloyUploadComponent } from './alloy-upload.html';
import { show } from '../progress.js';
import { accepts } from '../upload.js';

let ids = 0;

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

export class AlloyUpload extends AlloyUploadComponent {
  #stop = new AbortController();
  #hide = () => {};

  connected() {
    // how much of a file is sent, where the app's config has `uploadProgress()`
    this.#hide = show({
      waiting: () => this.props.items.filter((u) => !u.done && !u.error),
      sent: (key, part) => { this.state.going = { key, part }; },
    });
    const signal = this.#stop.signal, { input, choose, zone } = this.refs;
    choose.addEventListener('click', () => input.click(), { signal });
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      input.value = ''; // the same file can be chosen again
      this.#take(files);
    }, { signal });
    zone.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      // also while disabled: a file let go here must not open in place of the page
      e.preventDefault();
      if (this.props.disabled) e.dataTransfer!.dropEffect = 'none';
      else this.state.over = true;
    }, { signal });
    zone.addEventListener('dragleave', (e) => {
      if (!zone.contains(e.relatedTarget as Node | null)) this.state.over = false;
    }, { signal });
    zone.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.state.over = false;
      if (!this.props.disabled) this.#take([...e.dataTransfer!.files]);
    }, { signal });
  }

  disconnected() {
    this.#hide();
    this.#stop.abort();
  }

  #take(files: File[]) {
    const { accept, maxSize, multiple, text } = this.props, refused: string[] = [];
    for (const file of multiple ? files : files.slice(0, 1)) {
      const { name, size } = file;
      if (!accepts(accept, file)) refused.push(text?.wrongType?.(name) ?? `${name} is not a kind of file accepted here`);
      else if (maxSize != null && size > maxSize) refused.push(text?.tooLarge?.(name, bytes(maxSize)) ?? `${name} is larger than ${bytes(maxSize)}`);
      else this.emit('add', { key: `al-file-${++ids}`, name, size, file });
    }
    this.state.refused = refused;
  }
}
