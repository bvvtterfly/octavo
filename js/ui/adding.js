/* What "Add" offers: files, a text without a file, or a piece from the house's own shelf. */
import { html, signal } from './h.js';
import { Menu, Sheet } from './parts.js';
import { route } from './state.js';
import { pickFiles, PasteSheet } from './importer.js';
import { Starters, PIECES, lent } from './starters.js';

const open = signal(null);        // { at, cols } while the menu is up, then { sheet, cols }

/** To be called from a press. Whatever is added goes into the collection that is being looked at. */
export const add = e => { const r = route.peek(); open.value = { at: e.currentTarget.getBoundingClientRect(), cols: r.at === 'shelf' ? [r.id] : undefined }; };

export function Adding() {
  const o = open.value, shut = () => { open.value = null; }; if (!o) return null; const { cols } = o;
  if (o.sheet === 'text') return html`<${PasteSheet} cols=${cols} onClose=${shut} />`;
  if (o.sheet === 'lend') return html`<${Sheet} title="From the house shelf" onClose=${shut}><div class="sheet-pad"><${Starters} cols=${cols} onOpen=${shut} /></div><//>`;
  return html`<${Menu} at=${o.at} label="Add to the library" onClose=${shut} items=${[
    { icon: 'books', label: 'Files from this device', note: 'PDF, EPUB, Word, web pages, plain text', run: () => pickFiles({ cols }) },
    { icon: 'pencil', label: 'A text without a file', note: 'Paste an article, or write something', run: () => { open.value = { sheet: 'text', cols }; } },
    PIECES.some(p => !lent(p)) && { icon: 'lamp', label: 'A piece from the house', note: 'Keats, Emerson, Woolf and others', run: () => { open.value = { sheet: 'lend', cols }; } },
  ]} />`;
}
