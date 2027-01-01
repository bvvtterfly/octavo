/* Highlights, notes and bookmarks. A mark remembers its place and also the words themselves, with a little of what
 * stands around them, so it can be found again if the text is ever extracted anew. */
import { signal, computed } from '../../vendor/signals.js';
import { db, uid } from './db.js';
import { tell, listen } from './bus.js';
import { letters } from '../reader/letters.js';

export const marks = signal(new Map());
export const live = computed(() => [...marks.value.values()].filter(m => !m.x));
const show = (...l) => { const m = new Map(marks.peek()); for (const x of l) m.set(x.id, x); marks.value = m; };

export const COLOURS = ['saffron', 'verdigris', 'madder', 'lapis', 'heather'];
export const COLOUR_NAMES = { saffron: 'Saffron', verdigris: 'Verdigris', madder: 'Rose madder', lapis: 'Lapis', heather: 'Heather' };

export async function loadMarks() { const l = await db.all('marks'); marks.value = new Map(l.map(m => [m.id, m])); await catchUp(); }

/* What is being written in a note is kept at once, outside the database: a page that is suddenly closed or reloaded can no longer finish a write there. */
const PEN = 'octavo.note', pen = () => { try { return JSON.parse(localStorage.getItem(PEN)); } catch { return null; } };
export function penNote(id, n, tags) { try { localStorage.setItem(PEN, JSON.stringify({ id, n, tags, t: Date.now() })); } catch { /* blocked: the note is saved half a second later anyway */ } }
const words = (n, tags) => ({ n: n.trim() ? n : undefined, tags: tags.split(',').map(x => x.trim().replace(/^#/, '')).filter(Boolean) });
export async function writeNote(id, n, tags) { const m = await editMark(id, words(n, tags)), p = pen(); if (m && p && p.id === id && p.n === n && p.tags === tags) try { localStorage.removeItem(PEN); } catch { /* blocked */ } return m; }
async function catchUp() { const p = pen(), m = p && marks.peek().get(p.id); if (!p) return; if (m && !m.x && p.t > (m.t || 0)) await writeNote(p.id, p.n || '', p.tags || ''); try { localStorage.removeItem(PEN); } catch { /* blocked */ } }
listen(async ({ store, key }, other) => { if (other && store === 'marks') { const m = await db.get('marks', key); if (m) show(m); } });

const inOrder = (a, b) => (a.at || 0) - (b.at || 0) || a.ct - b.ct;
export const marksOf = doc => live.value.filter(m => m.doc === doc).sort(inOrder);
export const highlightsOf = doc => marksOf(doc).filter(m => m.kind === 'hl');
export const bookmarksOf = doc => marksOf(doc).filter(m => m.kind === 'bm');

/** kind 'hl': { a, z, at, q, pre, post, c, s, n, tags }; kind 'bm': { a, at, q, n }. */
export async function addMark(m) { const now = Date.now(), rec = { id: uid(), ct: now, ...m, t: now }; await db.put('marks', rec); show(rec); tell('marks', rec.id); return rec; }
export async function editMark(id, change) { const m = await db.change('marks', id, o => o ? { ...o, ...change, t: Date.now() } : null); if (m) { show(m); tell('marks', id); } return m; }
/** Marks that arrive from the account or another device: the newer version of each stays. */
export async function takeMarks(list) { const by = new Map(list.map(m => [m.id, m])), l = await db.changeAll('marks', [...by.keys()], (mine, id) => { const m = by.get(id); return !mine || (m.t || 0) > (mine.t || 0) ? m : null; }); if (l.length) { show(...l); for (const m of l) tell('marks', m.id); } return l; }
/** Notes follow a document whose record was joined with another. */
export const moveMarks = async (from, to) => { const t = Date.now(); return takeMarks((await db.of('marks', from)).map(m => ({ ...m, doc: to, t }))); };
/** Deleting keeps a marker, so the deletion reaches other devices and can be undone at once. */
export const dropMark = id => editMark(id, { x: Date.now() });
export const undropMark = id => editMark(id, { x: undefined });

/** Finds marks again in a freshly extracted text, and takes over how their words are written there. */
export async function reanchor(doc, book) {
  let lost = 0; for (const m of [...marks.peek().values()]) {
    if (m.doc !== doc || m.x) continue;
    const now = m.kind === 'hl' && m.a.b < book.blocks.length ? book.slice(m.a, m.z) : null, here = m.kind !== 'hl' ? true : now !== null && (now === m.q || (m.cut && now.startsWith(m.q))); if (here && m.kind === 'hl') continue;
    const words = m.kind === 'hl' ? m.q : m.q || ''; if (!words) continue;
    const hit = book.locate(words, m.pre || '', m.post || '', m.at || 0);
    if (hit) {
      const hl = m.kind === 'hl', now = hl ? book.context(hit.a, hit.z) : { q: book.after(hit.a) }, [x, y] = [words, now.q].map(t => letters(t).s), n = m.cut || !hl ? Math.min(x.length, y.length) : Infinity, same = x.length > 0 && x.slice(0, n) === y.slice(0, n);
      await editMark(m.id, { a: hit.a, z: hl ? hit.z : undefined, at: hit.at, adrift: undefined, ...book.address(hit.a), ...(same ? { q: m.cut ? now.q.slice(0, m.q.length) : now.q, ...(hl ? { pre: now.pre, post: now.post } : {}) } : {}) });
    } else { lost++; await editMark(m.id, { adrift: true }); }
  }
  return lost;
}
