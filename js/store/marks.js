/* Highlights, notes and bookmarks. A mark remembers its place and also the words themselves, with a little of what
 * stands around them, so it can be found again if the text is ever extracted anew. */
import { signal, computed } from '../../vendor/signals.js';
import { db, uid } from './db.js';
import { tell, listen } from './bus.js';

export const marks = signal(new Map());
export const live = computed(() => [...marks.value.values()].filter(m => !m.x));
const show = (...l) => { const m = new Map(marks.peek()); for (const x of l) m.set(x.id, x); marks.value = m; };

export const COLOURS = ['saffron', 'verdigris', 'madder', 'lapis', 'heather'];
export const COLOUR_NAMES = { saffron: 'Saffron', verdigris: 'Verdigris', madder: 'Rose madder', lapis: 'Lapis', heather: 'Heather' };

export async function loadMarks() { const l = await db.all('marks'); marks.value = new Map(l.map(m => [m.id, m])); }
listen(async ({ store, key }, other) => { if (other && store === 'marks') { const m = await db.get('marks', key); if (m) show(m); } });

const inOrder = (a, b) => (a.at || 0) - (b.at || 0) || a.ct - b.ct;
export const marksOf = doc => live.value.filter(m => m.doc === doc).sort(inOrder);
export const highlightsOf = doc => marksOf(doc).filter(m => m.kind === 'hl');
export const bookmarksOf = doc => marksOf(doc).filter(m => m.kind === 'bm');

/** kind 'hl': { a, z, at, q, pre, post, c, s, n, tags }; kind 'bm': { a, at, q, n }. */
export async function addMark(m) { const now = Date.now(), rec = { id: uid(), ct: now, ...m, t: now }; await db.put('marks', rec); show(rec); tell('marks', rec.id); return rec; }
export async function editMark(id, change) { const m = await db.change('marks', id, o => o ? { ...o, ...change, t: Date.now() } : null); if (m) { show(m); tell('marks', id); } return m; }
/** Deleting keeps a marker, so the deletion reaches other devices and can be undone at once. */
export const dropMark = id => editMark(id, { x: Date.now() });
export const undropMark = id => editMark(id, { x: undefined });

/** Finds marks again in a freshly extracted text. book: { text(b), blocks, abs(pos), posAt(at), find(string, from) }. */
export async function reanchor(doc, book) {
  let lost = 0; for (const m of [...marks.peek().values()]) {
    if (m.doc !== doc || m.x) continue;
    const here = m.a.b < book.blocks.length && m.kind === 'hl' ? book.slice(m.a, m.z) === m.q : true; if (here && m.kind === 'hl') continue;
    const words = m.kind === 'hl' ? m.q : m.q || ''; if (!words) continue;
    const hit = book.locate(words, m.pre || '', m.post || '', m.at || 0);
    if (hit) await editMark(m.id, { a: hit.a, z: m.kind === 'hl' ? hit.z : undefined, at: hit.at, adrift: undefined, ...(book.address ? book.address(hit.a) : {}) }); else { lost++; await editMark(m.id, { adrift: true }); }
  }
  return lost;
}
