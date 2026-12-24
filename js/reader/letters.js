/* Finds the same words in two versions of a text: on the original page and in what was read from it. Only letters count,
 * because spaces, hyphens at line ends, punctuation and the figures of notes differ between the two. */
import { Book } from './book.js';

const known = new Map();
const isLetter = c => { const u = c.charCodeAt(0); if (u < 128) return u > 96 && u < 123; let k = known.get(c); if (k === undefined) known.set(c, k = /\p{L}/u.test(c)); return k; };
/** { s: the letters, at: where each stands in the given string } */
export function letters(t) { const f = Book.fold(t), s = [], at = []; for (let i = 0; i < f.s.length; i++) if (isLetter(f.s[i])) { s.push(f.s[i]); at.push(f.map[i]); } return { s: s.join(''), at: Uint32Array.from(at) }; }
const last = (l, x) => { let lo = 0, hi = l.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l[m] <= x) lo = m; else hi = m - 1; } return lo; };

/** A long string of letters put together from pieces, each of which knows where its letters came from. */
class Run {
  s = ''; pieces = []; starts = [];
  join(list) { let n = 0; const s = []; for (const p of list) { if (!p.s) continue; this.pieces.push(p); this.starts.push(n); s.push(p.s); n += p.s.length; } this.s = s.join(''); return this; }
  /** The nearest occurrence of q, or -1. */
  find(q, near = 0) { let best = -1, n = 0; for (let i = this.s.indexOf(q); i >= 0 && n < 500; i = this.s.indexOf(q, i + 1), n++) { if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i; else if (i > near) break; } return best; }
  /** Where a longer passage begins and ends; its middle may differ. */
  span(q, near = 0) { if (!q) return null; const i = this.find(q, near); if (i >= 0) return [i, i + q.length]; if (q.length < 30) return null; const n = Math.min(24, q.length >> 1), a = this.find(q.slice(0, n), near); if (a < 0) return null; const z = this.s.indexOf(q.slice(-n), a + n); return z > 0 && z - a < q.length * 1.6 + 80 ? [a, z + n] : null; }
  piece(i) { const k = last(this.starts, i); return { p: this.pieces[k], i: i - this.starts[k] }; }
}

/** The words of a piece of the page. */
export class Words extends Run {
  static of(root) { const w = new Words(), l = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/\S/.test(n.data)) l.push({ node: n, ...letters(n.data) }); w.join(l); w.byNode = new Map(w.pieces.map((p, k) => [p.node, k])); return w; }
  range(i, j) { const a = this.piece(i), z = this.piece(Math.max(i, j - 1)), r = document.createRange(); r.setStart(a.p.node, a.p.at[a.i]); r.setEnd(z.p.node, Math.min(z.p.node.length, z.p.at[z.i] + 1)); return r; }
  rect(i) { const r = this.range(i, i + 1).getBoundingClientRect(); return r; }
  /** The first letter at or after a point in the document tree. */
  index(node, o) { const k = this.byNode.get(node); if (k !== undefined) { const p = this.pieces[k]; let i = 0; while (i < p.at.length && p.at[i] < o) i++; return this.starts[k] + i; } const here = document.createRange(); try { here.setStart(node, o); } catch { return -1; } let lo = 0, hi = this.pieces.length; while (lo < hi) { const m = (lo + hi) >> 1; if (here.comparePoint(this.pieces[m].node, 0) < 0) lo = m + 1; else hi = m; } return lo < this.pieces.length ? this.starts[lo] : this.s.length; }
  /** The first letter that stands at or below a height, given that the text runs downwards. */
  below(y) { let lo = 0, hi = Math.max(0, this.s.length - 1); while (lo < hi) { const m = (lo + hi) >> 1; if (this.rect(m).bottom <= y) lo = m + 1; else hi = m; } return lo; }
}

/** The words of blocks b0 to b1 of a book. */
export class Passage extends Run {
  constructor(book, b0, b1) { super(); this.book = book; const l = []; for (let b = b0; b < b1; b++) if (book.blocks[b].k !== 'fig') l.push({ b, ...letters(book.text(b)) }); this.join(l); }
  /** The place of letter i; `after` gives the place just behind it. */
  place(i, after) { if (!this.s) return null; const { p, i: k } = this.piece(Math.max(0, Math.min(this.s.length - 1, i))); return { b: p.b, o: p.at[k] + (after ? 1 : 0) }; }
  /** The first letter at or after a place. */
  index(p) { let k = 0; while (k < this.pieces.length && this.pieces[k].b < p.b) k++; const q = this.pieces[k]; if (!q) return this.s.length; if (q.b > p.b) return this.starts[k]; let i = 0; while (i < q.at.length && q.at[i] < (p.o || 0)) i++; return this.starts[k] + i; }
}

/** Letter i of one run in another: tries what follows it, then what stands a little further on or back. */
export function twin(from, i, to, near) {
  for (const [d, n] of [[0, 40], [0, 20], [24, 30], [70, 30], [-40, 36], [160, 30], [0, 10], [400, 30]]) { const a = i + d; if (a < 0) continue; const q = from.s.slice(a, a + n); if (q.length < Math.min(n, 9)) continue; const k = to.find(q, near); if (k >= 0) return Math.max(0, k - d); } return -1;
}
