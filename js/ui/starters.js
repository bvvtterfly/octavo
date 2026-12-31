/* The lending shelf: a few pieces in the public domain, for the first evening. Nothing is added unless it is borrowed. */
import { html, cx, useState } from './h.js';
import { Btn, toast } from './parts.js';
import { Cover } from './covers.js';
import { openBook } from './state.js';
import { take } from './importer.js';
import { shelfDocs } from '../store/library.js';

export const PIECES = [
  { id: 'keats-odes', title: 'Odes and Other Poems', author: 'John Keats', year: '1819', mins: 10, note: 'Seven poems, the great odes among them.', cover: { kind: 'boards', set: 1, form: 0 } },
  { id: 'emerson-poet', title: 'The Poet', author: 'Ralph Waldo Emerson', year: '1844', mins: 39, note: 'What a poet is for.', cover: { kind: 'cloth', set: 0, form: 0 } },
  { id: 'nietzsche-prejudices', title: 'Prejudices of Philosophers', author: 'Friedrich Nietzsche', year: '1886', mins: 35, note: 'The opening of Beyond Good and Evil.', cover: { kind: 'monograph', set: 1, form: 0 } },
  { id: 'woolf-jacob', title: 'Jacob’s Room, the First Chapters', author: 'Virginia Woolf', year: '1922', mins: 58, note: 'A novel about someone who is hardly ever in the room.', cover: { kind: 'modern', set: 2, form: 1 } },
  { id: 'aurelius-meditations', title: 'Meditations, Books II and III', author: 'Marcus Aurelius', year: '', mins: 23, note: 'Notes to himself, with the translator’s notes.', cover: { kind: 'vellum', set: 0, form: 0 } },
  { id: 'emerson-circles', title: 'Circles', author: 'Ralph Waldo Emerson', year: '1841', mins: 21, note: 'Around every circle another can be drawn.', cover: { kind: 'marbled', set: 1, form: 0 } },
];
const fileOf = p => p.title + '.html';          // web pages, kept as .txt so that no server adds anything to them
/** The document a piece has become, if it was borrowed. */
export const lent = p => shelfDocs.value.find(d => d.name === fileOf(p));
export async function borrow(p, cols) {
  const r = await fetch(new URL(`../../library/${p.id}.txt`, import.meta.url)); if (!r.ok) throw new Error('This piece could not be fetched. Is there a connection?');
  const [id] = await take([{ name: fileOf(p), bytes: new Uint8Array(await r.arrayBuffer()) }], { cols }); return id;
}
/** compact: only what is not in the library yet. onOpen: stay with the list after borrowing, and say when a piece is opened. */
export function Starters({ compact, cols, onOpen }) {
  const [busy, setBusy] = useState(null), have = lent, list = compact ? PIECES.filter(p => !have(p)) : PIECES;
  const press = async p => { const d = have(p); if (d) { if (onOpen) onOpen(); openBook(d.id); return; } setBusy(p.id); try { const id = await borrow(p, cols); if (id && !compact && !onOpen) openBook(id); } catch (e) { toast(e.message, { kind: 'bad' }); } setBusy(null); };
  return html`<div class=${cx('starters', compact && 'compact')}>${list.map(p => html`<article class="starter" key=${p.id}><button type="button" class="starter-cover" onClick=${() => press(p)} aria-label=${`${have(p) ? 'Open' : 'Borrow'} ${p.title}`}><${Cover} d=${{ id: p.id, title: p.title, author: p.author, year: p.year, cover: p.cover }} /></button><div class="starter-text"><h3>${p.title}</h3><p>${p.author}</p><small>${p.note}${compact ? '' : ` About ${p.mins} minutes.`}</small><${Btn} busy=${busy === p.id} kind=${onOpen && have(p) ? 'primary' : undefined} onClick=${() => press(p)}>${have(p) ? 'Open' : 'Borrow'}<//></div></article>`)}</div>`;
}
