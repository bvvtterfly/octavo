/* A loaded book: its text, positions, chapters, printed pages and search.
 *
 * A position is { b, o }: block index and character offset in the block's text. `at` is the same place as one number,
 * counted in characters from the beginning, which is what progress and sorting use. */
import { textOf, plain } from '../import/inline.js';
import { divisionOf } from '../import/divisions.js';
import { letters, Passage } from './letters.js';

const LONG = 90000, CHUNK = 12000;
const FOLD = { 'ſ': 's', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ı': 'i', '’': "'", '‘': "'", '“': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '‑': '-', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '\u200a': ' ', '\n': ' ', '\t': ' ', 'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ة': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ؤ': 'و', 'ئ': 'ی', '\u200c': '', '\u0640': '' };

export class Book {
  constructor(model, doc) {
    Object.assign(this, { model, doc, id: doc.id, blocks: model.blocks, notes: model.notes || {}, pages: model.pages || [], counted: false, rtl: !!(doc.rtlForce ?? model.rtl), lang: model.lang || doc.lang || '' });
    // a PDF without a number on any page is counted from its first one; a single page without a number, such as a title page, stays without
    if (doc.format === 'pdf' && this.pages.length && !this.pages.some(g => g.n)) { this.counted = true; this.pages = this.pages.map((g, i) => ({ ...g, n: String(i + 1) })); }
    const n = this.blocks.length; this.starts = new Float64Array(n + 1); this.texts = new Array(n);
    let at = 0; for (let i = 0; i < n; i++) { this.starts[i] = at; at += textOf(this.blocks[i].h || '').length + 1; } this.starts[n] = at; this.chars = Math.max(1, at); this.titled = this.blocks.findIndex(b => b.k === 'title');
    const sample = this.blocks.slice(0, 400).map((b, i) => this.text(i)).join(' ').slice(0, 30000), share = re => (sample.match(re) || []).length / Math.max(1, (sample.match(/\p{L}/gu) || []).length);
    this.script = share(/[\u0600-\u06ff\ufb50-\ufeff]/g) > 0.5 ? 'arab' : share(/[\u0590-\u05ff]/g) > 0.5 ? 'hebr' : 'latn'; this.sample = sample.slice(0, 1200);
    this.toc = (model.toc || []).filter(t => t.b !== undefined).map((t, i) => ({ ...t, i, at: this.starts[Math.min(n - 1, t.b)] + (t.o || 0) }));
    this.parts = this.#parts(); this.segments = this.#segments(); this.chunks = this.#chunks();
    this.words = doc.words || Math.round(this.chars / 6);
    this.prose = this.blocks.filter(b => b.k === 'verse').length < 0.5 * n;
  }

  text(b) { return this.texts[b] ??= textOf(this.blocks[b] ? this.blocks[b].h || '' : ''); }
  len(b) { return this.starts[b + 1] - this.starts[b] - 1; }
  abs(p) { const b = Math.max(0, Math.min(this.blocks.length - 1, p.b)); return this.starts[b] + Math.max(0, Math.min(this.len(b), p.o || 0)); }
  posAt(at) { const b = this.blockAt(at); return { b, o: Math.max(0, Math.min(this.len(b), Math.round(at - this.starts[b]))) }; }
  blockAt(at) { let lo = 0, hi = this.blocks.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.starts[m] <= at) lo = m; else hi = m - 1; } return lo; }
  frac(at) { return Math.max(0, Math.min(1, at / (this.chars - 1 || 1))); }
  /** The words between two positions, blocks separated by line breaks. */
  slice(a, z) { if (a.b === z.b) return this.text(a.b).slice(a.o, z.o); const out = [this.text(a.b).slice(a.o)]; for (let b = a.b + 1; b < z.b; b++) out.push(this.text(b)); out.push(this.text(z.b).slice(0, z.o)); return out.filter(s => s !== '').join('\n'); }

  /* ---------- divisions ---------- */
  /** Chapters: cut at the highest rank of heading that occurs at least twice. */
  #parts() {
    const heads = []; this.blocks.forEach((b, i) => { if (b.k === 'h' && !b.sub) heads.push({ i, l: b.l || 1 }); });
    let level = 0; for (let l = 1; l <= 6 && !level; l++) if (heads.filter(h => h.l <= l).length >= 2) level = l;
    // "Part One", "Book II" only gather the chapters; the chapters are what opens a page and what one reads to the end of
    const over = heads.filter(h => h.l <= level), low = heads.filter(h => h.l > level), next = Math.min(...low.map(h => h.l)), under = low.filter(h => h.l === next); this.shift = 0;
    const named = (l, d) => l.filter(h => divisionOf(this.text(h.i)) === d).length >= 0.5 * l.length;
    if (over.length && named(over, 1) && under.length >= 1.5 * over.length && this.chars / under.length > (named(under, 2) ? 500 : 1500)) { this.shift = next - 1; level = next; }
    const cuts = heads.filter(h => h.l <= level).map(h => h.i), out = [];
    if (!cuts.length || cuts[0] > 0) cuts.unshift(0);
    cuts.forEach((b0, k) => { const b1 = k + 1 < cuts.length ? cuts[k + 1] : this.blocks.length, h = this.blocks[b0]; out.push({ i: k, b0, b1, head: h && h.k === 'h' ? b0 : -1, l: h && h.k === 'h' ? h.l : 0, title: this.titleAt(b0) }); });
    // a heading of a higher rank directly above another ("Part One", then "Chapter 1") opens the same page
    for (let k = out.length - 2; k >= 0; k--) { const p = out[k], n = out[k + 1]; if (p.head >= 0 && n.head >= 0 && n.l > p.l && this.starts[p.b1] - this.starts[p.b0] < 260) { n.b0 = p.b0; n.above = p.title; n.l = p.l; out.splice(k, 1); } }
    out.forEach((p, k) => { p.i = k; p.at0 = this.starts[p.b0]; p.at1 = this.starts[p.b1]; }); return out;
  }
  titleAt(b) { const h = this.blocks[b]; if (!h || h.k !== 'h') return ''; const n = this.blocks[b + 1]; const t = plain(h.h); return n && n.k === 'h' && n.sub ? t.replace(/[.:]$/, '') + (h.num ? '. ' : ' · ') + plain(n.h) : t; }
  /** Stretches laid out together in page mode. Chapters start a page; very short ones run on; very long ones are divided. */
  #segments() {
    const out = [], size = p => p.at1 - p.at0, mean = this.chars / this.parts.length, runOn = this.parts.length > 8 && mean < 2500 && this.prose !== false && this.blocks.filter(b => b.k === 'verse').length < 0.4 * this.blocks.length;
    let cur = null; const push = (b0, b1) => out.push({ i: out.length, b0, b1, at0: this.starts[b0], at1: this.starts[b1] });
    for (const p of this.parts) {
      if (runOn && cur && this.starts[p.b1] - this.starts[cur.b0] < 9000 && p.l >= cur.l) { cur.b1 = p.b1; continue; }
      if (cur) push(cur.b0, cur.b1); cur = { b0: p.b0, b1: p.b1, l: p.l };
      if (size(p) > LONG) { cur = null; let a = p.b0; while (a < p.b1) { let z = a; const goal = this.starts[a] + LONG * 0.7; while (z < p.b1 && this.starts[z] < goal) z++; if (this.starts[p.b1] - this.starts[z] < LONG * 0.35) z = p.b1; else for (let k = z; k > a + 1 && this.starts[k] > goal - LONG * 0.3; k--) if (this.blocks[k].k === 'h' || this.blocks[k - 1].k === 'hr') { z = this.blocks[k].k === 'h' ? k : k; break; } push(a, z); a = z; } }
    }
    if (cur) push(cur.b0, cur.b1); return out;
  }
  /** Smaller stretches, the unit of drawing in scroll mode. */
  #chunks() {
    const out = [], starts = new Set(this.parts.map(p => p.b0)); let a = 0;
    for (let b = 1; b <= this.blocks.length; b++) if (b === this.blocks.length || this.starts[b] - this.starts[a] > CHUNK || (starts.has(b) && this.starts[b] - this.starts[a] > 3000)) { out.push({ i: out.length, b0: a, b1: b }); a = b; }
    return out;
  }
  partAt(at) { let k = 0; while (k + 1 < this.parts.length && this.parts[k + 1].at0 <= at) k++; return this.parts[k]; }
  segmentOf(b) { let lo = 0, hi = this.segments.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.segments[m].b0 <= b) lo = m; else hi = m - 1; } return lo; }
  chunkOf(b) { let lo = 0, hi = this.chunks.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.chunks[m].b0 <= b) lo = m; else hi = m - 1; } return lo; }
  /** The entry of the contents that a place belongs to. */
  tocAt(at) { let k = -1; for (let i = 0; i < this.toc.length; i++) if (this.toc[i].at <= at + 1 && (k < 0 || this.toc[i].at >= this.toc[k].at)) k = i; return k; }

  /* ---------- the printed page ---------- */
  pageAt(p) { if (!this.pages.length) return null; const at = this.abs(p); this.pageStarts ??= this.pages.map(g => g.b === null ? -1 : this.starts[g.b] + (g.o || 0)); let lo = 0, hi = this.pages.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.pageStarts[m] <= at) lo = m; else hi = m - 1; } return { i: lo, n: this.pages[lo].n }; }
  pagePos(i) { const g = this.pages[i]; return g ? { b: g.b || 0, o: g.o || 0 } : null; }
  /** What a page of the original is called: by its printed number, or else by its place in the file. */
  sheetName(i) { const g = this.pages[i]; return g && g.n ? String(g.n) : `sheet ${i + 1}`; }
  findPage(label) { const l = String(label).trim().toLowerCase(); let i = this.pages.findIndex(g => g.n && String(g.n).toLowerCase() === l); if (i < 0 && /^\d+$/.test(l) && this.doc.format === 'pdf' && +l >= 1 && +l <= this.pages.length) i = +l - 1; return i; }

  /* ---------- finding ---------- */
  static fold(s) {        // letters without accents and case, with a map back to the original offsets
    const out = [], map = []; let space = true;
    for (let i = 0; i < s.length; i++) {
      let c = s[i], f = FOLD[c]; if (f === undefined) { const u = c.charCodeAt(0); f = u < 128 ? c.toLowerCase() : (FOLD[c.toLowerCase()] ?? c.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655\u0670\u05b0-\u05c7]/g, '').toLowerCase()); if (f.length === 1 && FOLD[f] !== undefined) f = FOLD[f]; }
      for (const x of f) { if (x === ' ') { if (space) continue; space = true; } else space = false; out.push(x); map.push(i); }
    }
    map.push(s.length); return { s: out.join(''), map };
  }
  #folded = new Map();
  folded(b) { let f = this.#folded.get(b); if (!f) this.#folded.set(b, f = Book.fold(this.text(b))); return f; }
  /** Every occurrence, in order. opts: { words: whole words only, limit }. Yields to the interface while it works. */
  async search(query, { words = false, limit = 2000, signal } = {}) {
    const q = Book.fold(query).s.trim(), hits = []; if (!q) return hits; let t = performance.now();
    for (let b = 0; b < this.blocks.length && hits.length < limit; b++) {
      if (performance.now() - t > 20) { await new Promise(r => setTimeout(r)); if (signal && signal.aborted) return hits; t = performance.now(); }
      if (this.blocks[b].k === 'fig') continue; const f = this.folded(b); let i = f.s.indexOf(q);
      while (i >= 0 && hits.length < limit) {
        const j = i + q.length; if (!words || (!/[\p{L}\p{N}]/u.test(f.s[i - 1] || ' ') && !/[\p{L}\p{N}]/u.test(f.s[j] || ' '))) hits.push({ i: hits.length, b, o: f.map[i], z: j < f.map.length ? f.map[j - 1] + 1 : this.len(b), at: this.starts[b] + f.map[i] });
        i = f.s.indexOf(q, i + Math.max(1, q.length));
      }
    }
    return hits;
  }
  excerpt(hit, around = 60) { const t = this.text(hit.b); let a = Math.max(0, hit.o - around), z = Math.min(t.length, hit.z + around); while (a > 0 && /\S/.test(t[a - 1])) a--; while (z < t.length && /\S/.test(t[z])) z++; return { before: (a ? '… ' : '') + t.slice(a, hit.o).replace(/\s+/g, ' '), hit: t.slice(hit.o, hit.z), after: t.slice(hit.z, z).replace(/\s+/g, ' ') + (z < t.length ? ' …' : '') }; }

  /** Finds a quotation again after the text was extracted anew: the same words, nearest to where they used to be. */
  locate(quote, pre, post, near) {
    if (!this.whole) { const parts = [], map = []; let n = 0; for (let b = 0; b < this.blocks.length; b++) { const f = this.folded(b); parts.push(f.s + ' '); map.push(n); n += f.s.length + 1; } this.whole = { s: parts.join(''), map }; }
    const { s, map } = this.whole, clean = x => Book.fold(x).s.trim(), q = clean(quote), at = k => { let lo = 0, hi = map.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (map[m] <= k) lo = m; else hi = m - 1; } const f = this.folded(lo); return { b: lo, o: f.map[Math.min(f.map.length - 1, k - map[lo])] }; };
    if (!q) return null; const goal = near ? near / this.chars * s.length : 0, hits = []; for (let i = s.indexOf(q); i >= 0 && hits.length < 400; i = s.indexOf(q, i + 1)) hits.push(i);
    const p = clean(pre).slice(-24), n = clean(post).slice(0, 24), score = i => (p && s.slice(Math.max(0, i - p.length - 2), i).trim().endsWith(p) ? 2 : 0) + (n && s.slice(i + q.length, i + q.length + n.length + 2).trim().startsWith(n) ? 2 : 0) - Math.abs(i - goal) / s.length;
    let from, to; if (hits.length) { from = hits.sort((a, b) => score(b) - score(a))[0]; to = from + q.length; }
    else {
      const P = this.passage ||= new Passage(this, 0, this.blocks.length), l = letters(quote).s, r = l.length > 7 ? P.span(l, near ? near / this.chars * P.s.length : 0) : null; if (r) { const a = P.place(r[0]), z = P.place(r[1] - 1, true); this.#edges(quote, a, z); return { a, z, at: this.abs(a) }; }      // the same letters, spaced another way
      const w = q.split(' '); if (w.length < 6) return null; const h = w.slice(0, 5).join(' '), t = w.slice(-5).join(' '), i = s.indexOf(h); if (i < 0) return null; const j = s.indexOf(t, i); if (j < 0 || j - i > q.length * 1.5) return null; from = i; to = j + t.length; }
    const a = at(from), z = at(to - 1); z.o += 1; return { a, z, at: this.abs(a) };
  }
  /** What a new mark needs to know about its surroundings. */
  /** Takes the signs in again that stood before the first letter of a passage and behind its last. */
  #edges(q, a, z) {
    const count = s => s.replace(/\s/g, '').length, s = this.text(a.b), t = this.text(z.b), sign = c => c && !/\p{L}/u.test(c);
    for (let n = count(/^\P{L}*/u.exec(q)[0]); n > 0 && sign(s[a.o - 1]); a.o--) if (/\S/.test(s[a.o - 1])) n--; while (/\s/.test(s[a.o] || '')) a.o++;
    for (let n = count(/\P{L}*$/u.exec(q)[0]); n > 0 && sign(t[z.o]); z.o++) if (/\S/.test(t[z.o])) n--; while (z.o > 0 && /\s/.test(t[z.o - 1])) z.o--;
  }
  /** The words that follow a place, by which it can be known. */
  after(p, n = 140) { let q = this.text(p.b).slice(p.o); for (let b = p.b + 1; q.length < 90 && b < Math.min(this.blocks.length, p.b + 4); b++) q += ' ' + this.text(b); return q.replace(/\s+/g, ' ').trim().slice(0, n); }
  context(a, z) { const t0 = this.text(a.b), t1 = this.text(z.b); return { at: this.abs(a), q: this.slice(a, z), pre: t0.slice(Math.max(0, a.o - 32), a.o), post: t1.slice(z.o, z.o + 32), ...this.address(a) }; }
  /** Page and chapter of a place, as the notebook shows them without opening the book. */
  address(a) { const g = this.pageAt(a), p = this.partAt(this.abs(a) + 1); return { pg: g && g.n ? String(g.n) : undefined, ch: p && p.title && p.title !== this.doc.title ? p.title.slice(0, 90) : undefined }; }
}
