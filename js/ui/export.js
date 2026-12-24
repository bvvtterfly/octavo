/* Highlights and notes as Markdown, for keeping or for use elsewhere. */
import { marksOf, COLOUR_NAMES } from '../store/marks.js';
import { doc, model } from '../store/library.js';
import { Book } from '../reader/book.js';
import { prepare } from '../reader/blocks.js';
import { saveFile, safeName } from '../store/host.js';

const quote = s => s.split('\n').map(l => '> ' + l).join('\n>\n');
export function citation(d, page) { return [d.author, d.title && `*${d.title}*`, d.year].filter(Boolean).join(', ') + (page ? `, p. ${page}` : ''); }
/** keep: only the marks for which it says yes. */
export async function markdownFor(ids, keep = () => true) {
  const out = []; for (const id of ids) {
    const d = doc(id), l = marksOf(id).filter(keep); if (!d || !l.length) continue; const m = await model(id).catch(() => null), book = m && new Book(m, d); if (book) prepare(book);
    out.push(`# ${d.title}`, [d.author, d.year].filter(Boolean).join(', ') || null, ''); let part = null;
    for (const k of l) { const p = book && !k.adrift && book.partAt(k.at + 1); if (p && p.title && p.title !== part) { part = p.title; out.push(`## ${part}`, ''); } const pg = book && !k.adrift && book.pageAt(k.a); const tail = [pg && pg.n ? `p. ${pg.n}` : null, k.kind === 'bm' ? 'bookmark' : COLOUR_NAMES[k.c], (k.tags || []).map(t => '#' + t.replace(/\s+/g, '-')).join(' ') || null, new Date(k.ct).toISOString().slice(0, 10)].filter(Boolean).join(' · '); out.push(quote(k.q || ''), ''); if (k.n) out.push(k.n, ''); out.push(`<small>${tail}</small>`, ''); }
  }
  return out.filter(x => x !== null).join('\n');
}
export async function exportNotes(ids, name, keep) { const t = await markdownFor(ids, keep); if (!t.trim()) throw new Error('There are no notes to save yet.'); return saveFile(safeName(name, 'md'), t); }
