/* The pages of a PDF as they were printed. Only the pages near the window are drawn; a layer of invisible words above each
 * of them can be selected, marked and searched. The places of paragraphs on the paper were kept when the text was read. */
import { effect } from '../../vendor/signals.js';
import { Facsimile } from './facsimile.js';
import { drawPage, pdfjs } from '../import/pdf/engine.js';
import { Words, Passage, letters } from './letters.js';
import { el } from './surface.js';

const GAP = 14, ROOM = 52e6, LINE = .24;        // points of the window: the line being read stands a quarter down
const median = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

export class Sheets extends Facsimile {
  kind = 'sheets';
  constructor(host, s) {
    super(host, s); this.bed.classList.add('sheets'); this.pages = this.book.pages.map((g, i) => ({ i, w: g.w || 595, h: g.h || 842, el: null })); this.wide = median(this.pages.map(p => p.w)); this.tall = median(this.pages.map(p => p.h));
    this.#index(); this.offs = [effect(() => { void s.marks.value; void s.hits.value; void s.hit.value; this.paint(); })];
  }
  async open(fit) { this.doc = await this.s.pics.pdf(); this.w = this.box.clientWidth; this.h = this.box.clientHeight; this.fit.value = fit || 'width'; this.ready = true; this.refit(); return this; }

  /* ---------- where the paragraphs stand ---------- */
  #index() {
    const on = this.on = this.pages.map(() => []), lefts = [], rights = [];
    this.book.blocks.forEach((b, i) => { const s = b.s || b.c; if (!s) return; let sum = 0; const l = []; for (let k = 0; k + 4 < s.length + 0; k += 5) { const [p, x0, y0, x1, y1] = s.slice(k, k + 5), area = Math.max(1, (x1 - x0) * (y1 - y0)); l.push({ b: i, p, x0, y0, x1, y1, a: sum, z: sum += area }); } for (const q of l) { q.a /= sum; q.z /= sum; if (on[q.p]) { on[q.p].push(q); if (b.k === 'p') { lefts.push(q.x0); rights.push(q.x1); } } } });
    lefts.sort((a, b) => a - b); rights.sort((a, b) => a - b); const n = lefts.length; this.type = n > 8 ? { x0: lefts[Math.floor(n * .06)], x1: rights[Math.floor(n * .94)] } : null;
    for (const [id, n2] of Object.entries(this.book.notes)) if (n2.s) for (let k = 0; k + 4 < n2.s.length; k += 5) { const [p, x0, y0, x1, y1] = n2.s.slice(k, k + 5); if (on[p]) (on[p].notes ||= []).push({ id, x0, y0, x1, y1 }); }
  }
  /** The piece of paper on which a place of the book is printed. */
  spot(p) {
    const b = Math.max(0, Math.min(this.book.blocks.length - 1, p.b)), k = this.book.blocks[b], s = k.s || k.c; if (!s) { const g = this.book.pageAt({ b, o: 0 }); for (let i = b + 1; i < Math.min(b + 4, this.book.blocks.length); i++) if (this.book.blocks[i].s) return this.spot({ b: i, o: 0 }); return { p: g ? g.i : 0, x0: 0, x1: this.pages[g ? g.i : 0].w, y0: 0, y1: 0, y: 0 }; }
    const f = Math.min(.9999, (p.o || 0) / Math.max(1, this.book.len(b))); let sum = 0; const l = []; for (let i = 0; i + 4 < s.length; i += 5) { const a = Math.max(1, (s[i + 3] - s[i + 1]) * (s[i + 4] - s[i + 2])); l.push(a); sum += a; }
    let a = 0; for (let i = 0; i < l.length; i++) { const z = a + l[i] / sum; if (f < z || i === l.length - 1) { const [pg, x0, y0, x1, y1] = s.slice(i * 5, i * 5 + 5); return { p: pg, x0, y0, x1, y1, y: y0 + (y1 - y0) * Math.max(0, (f - a) / (z - a)) }; } a = z; }
  }
  /** The place of the book at a point of a page: the paragraph there, or the next one below. */
  read(p, x, y) {
    const l = this.on[p] || []; let best = null; for (const q of l) { const dx = x < q.x0 ? q.x0 - x : x > q.x1 ? x - q.x1 : 0, dy = y < q.y0 ? (q.y0 - y) * .7 : y > q.y1 ? y - q.y1 : 0, d = Math.hypot(dx, dy); if (!best || d < best.d - .01) best = { q, d }; }
    if (!best) { const g = this.book.pagePos(p); return g ? { ...g, on: false } : { b: 0, o: 0, on: false }; } const { q, d } = best, f = q.a + (q.z - q.a) * Math.max(0, Math.min(.999, (y - q.y0) / Math.max(1, q.y1 - q.y0))); return { ...this.#snap(q.b, f), on: d < 5 };
  }
  #snap(b, f) { const n = this.book.len(b); let o = Math.floor(n * f); if (o > 0 && n) { const t = this.book.text(b), k = t.lastIndexOf(' ', o); o = k < 0 ? 0 : k + 1; } return { b, o }; }
  /** The first line in reading order that reaches below a height of the page. */
  #reading(p, y) { let first = null; for (const q of this.on[p]) if (q.y1 > y + 2 && (!first || q.b < first.b)) first = q; if (!first) { for (let i = p + 1; i < Math.min(this.pages.length, p + 3); i++) if (this.on[i].length) return { b: this.on[i][0].b, o: 0 }; const l = this.on[p].at(-1); return l ? { b: l.b, o: 0 } : this.book.pagePos(p) || { b: 0, o: 0 }; } return first.y0 >= y ? this.#snap(first.b, first.a) : this.#snap(first.b, first.a + (first.z - first.a) * (y - first.y0) / (first.y1 - first.y0)); }

  /* ---------- the bed of sheets ---------- */
  refit() {
    const w = this.box.clientWidth, h = this.box.clientHeight, f = this.fit.peek(), pad = w < 700 ? 6 : 26, t = this.type; let z = typeof f === 'number' ? f : f === 'page' ? Math.min((w - 2 * pad) / this.wide, (h - 2 * GAP) / this.tall) : f === 'text' && t ? (w - 20) / (t.x1 - t.x0) : Math.min((w - 2 * pad) / this.wide, w > 900 ? 1.75 : 9);
    this.#lay(Math.max(this.least, Math.min(this.most, z))); if (f === 'text' && t) this.box.scrollLeft = this.#left(this.pages[0]) + t.x0 * this.z - 10;
  }
  #lay(z) { this.zoom.value = z; let y = GAP; const w = this.box.clientWidth; let wide = 0; for (const p of this.pages) { p.y = y; y += Math.round(p.h * z) + GAP; wide = Math.max(wide, p.w * z); } this.across = Math.max(w, Math.ceil(wide) + (wide > w ? 0 : 12)); const s = this.bed.style; s.width = this.across + 'px'; s.height = y + 'px'; for (const p of this.pages) if (p.el) this.#set(p); this.window(true); }
  #left(p) { return Math.round((this.across - p.w * this.z) / 2); }
  #set(p) { const s = p.el.style; s.top = p.y + 'px'; s.left = this.#left(p) + 'px'; s.width = Math.round(p.w * this.z) + 'px'; s.height = Math.round(p.h * this.z) + 'px'; s.setProperty('--total-scale-factor', this.z); }
  #pageAt(y) { let lo = 0, hi = this.pages.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.pages[m].y <= y) lo = m; else hi = m - 1; } return this.pages[lo]; }
  /** Another size; the point of the paper at `from` comes to stand at `to`. */
  scale(z, from = { x: this.box.clientWidth / 2, y: this.box.clientHeight * .35 }, to = from) {
    z = Math.max(this.least, Math.min(this.most, z)); if (!this.ready) return; const Y = this.box.scrollTop + from.y, p = this.#pageAt(Y), fx = (this.box.scrollLeft + from.x - this.#left(p)) / this.z, fy = (Y - p.y) / this.z; this.fit.value = z; this.#lay(z); this.box.scrollTo({ left: this.#left(p) + fx * this.z - to.x, top: p.y + fy * this.z - to.y, behavior: 'instant' }); this.window(true);
  }
  fitTo(f) { const keep = this.place(); this.fit.value = f; this.refit(); this.goTo(keep, { quietly: true }); }
  /** Two taps: the column under the finger fills the window; two more, and the whole page is back. */
  closer(e, at) { const p = this.#pageAt(this.box.scrollTop + at.y), x = (this.box.scrollLeft + at.x - this.#left(p)) / this.z, y = (this.box.scrollTop + at.y - p.y) / this.z, q = this.on[p.i].find(k => x >= k.x0 - 6 && x <= k.x1 + 6 && y >= k.y0 - 6 && y <= k.y1 + 6), w = this.box.clientWidth, full = Math.min((w - 12) / this.wide, 1.75), z = q ? Math.min(3.4, (w - 24) / Math.max(90, q.x1 - q.x0)) : full * 2; if (this.z > full * 1.12 && !(z > this.z * 1.25)) { this.fitTo('width'); return; } this.scale(z, at); if (q) this.box.scrollLeft = this.#left(p) + q.x0 * this.z - 12; }

  /** Makes and drops sheets, and orders drawings. */
  window(rested) {
    if (this.dead || !this.ready) return; const y = this.box.scrollTop, h = this.box.clientHeight, near = p => p.y + p.h * this.z > y - h * 1.2 && p.y < y + h * 2.2, far = p => p.y + p.h * this.z < y - h * 4 || p.y > y + h * 5;
    for (let i = Math.max(0, this.#pageAt(y - h * 1.2).i - 1); i < this.pages.length && this.pages[i].y < y + h * 2.2; i++) { const p = this.pages[i]; if (!p.el && near(p)) { p.el = el('div', 'sheet', this.bed); p.el.dataset.p = i; const g = this.book.pages[i]; el('span', 'sheet-n', p.el).textContent = g.n || i + 1; this.#set(p); } }
    for (const p of this.pages) if (p.el && far(p) && !this.#held(p)) this.#drop(p); const m = this.#pageAt(y + h * .4).i; if (m !== this.now) { this.now = m; this.room.value = { i: m, n: this.pages.length }; }
    clearTimeout(this.order); this.order = setTimeout(() => this.#pump(), rested ? 0 : 90); if (this.job && !near(this.job.p)) this.job.stop.abort();
  }
  #held(p) { const s = getSelection(); return !!(s && s.rangeCount && !s.isCollapsed && p.words && s.getRangeAt(0).intersectsNode(p.el)); }
  #drop(p) { this.light(p.i, null); if (p.canvas) p.canvas.width = p.canvas.height = 0; p.el.remove(); Object.assign(p, { el: null, canvas: null, drawn: 0, words: null, busy: false, failed: false }); }
  #want(p) { return Math.min(this.z * Math.min(3, devicePixelRatio || 1), Math.sqrt(16e6 / (p.w * p.h))); }
  async #pump() {
    if (this.job || this.dead) return; const y = this.box.scrollTop, h = this.box.clientHeight, mid = y + h / 2, seen = p => p.y + p.h * this.z > y && p.y < y + h, l = this.pages.filter(p => p.el && !p.failed && Math.abs(p.drawn / this.#want(p) - 1 || 0) > .02 || (p.el && !p.drawn && !p.failed)).sort((a, b) => (seen(b) - seen(a)) || Math.abs(a.y + a.h * this.z / 2 - mid) - Math.abs(b.y + b.h * this.z / 2 - mid)), p = l[0];
    if (!p) { this.#words(); return; } const want = this.#want(p), stop = new AbortController(); this.job = { p, stop };
    try { const c = await drawPage(this.doc, p.i, { scale: want, signal: stop.signal }); if (p.el && !this.dead) { const old = p.canvas; c.setAttribute('aria-hidden', 'true'); if (old) { old.replaceWith(c); old.width = old.height = 0; } else p.el.prepend(c); p.canvas = c; p.drawn = want; p.el.classList.add('drawn'); this.#spare(); } }
    catch (e) { if (!stop.signal.aborted && !this.dead) { console.warn('page', p.i, e); p.failed = true; if (p.el) { p.el.classList.add('failed'); el('p', '', p.el).textContent = 'This page could not be drawn.'; } } }
    this.job = null; this.#pump();
  }
  /** Lets go of drawings that are furthest away when they take up too much memory. */
  #spare() { const l = this.pages.filter(p => p.canvas), mid = this.box.scrollTop + this.box.clientHeight / 2; let sum = l.reduce((n, p) => n + p.canvas.width * p.canvas.height, 0); for (const p of l.sort((a, b) => Math.abs(b.y - mid) - Math.abs(a.y - mid))) { if (sum < ROOM) break; if (p.y < mid + this.box.clientHeight && p.y + p.h * this.z > mid - this.box.clientHeight) continue; sum -= p.canvas.width * p.canvas.height; this.#drop(p); } }

  /* ---------- words above the paper ---------- */
  async #words() {
    if (this.reading || this.dead) return; const y = this.box.scrollTop, h = this.box.clientHeight, p = this.pages.find(q => q.el && q.drawn && !q.words && !q.busy && q.y + q.h * this.z > y - h * .5 && q.y < y + h * 1.5); if (!p) return; this.reading = true; p.busy = true;
    try {
      const P = await pdfjs(), page = await this.doc.getPage(p.i + 1), vp = page.getViewport({ scale: 1 }), layer = document.createElement('div'); layer.className = 'textLayer'; const t = new P.TextLayer({ textContentSource: await page.getTextContent(), container: layer, viewport: vp }); await t.render();
      if (p.el && !this.dead) { p.el.append(layer); for (const a of await page.getAnnotations().catch(() => [])) if (a.subtype === 'Link' && (a.url || a.dest) && p.el) { const [x0, y0] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x1, y1] = vp.convertToViewportPoint(a.rect[2], a.rect[3]), k = el('a', 'org-link', layer); k.style.cssText = `left:${Math.min(x0, x1) / vp.width * 100}%;top:${Math.min(y0, y1) / vp.height * 100}%;width:${Math.abs(x1 - x0) / vp.width * 100}%;height:${Math.abs(y1 - y0) / vp.height * 100}%`; if (a.url && /^(https?|mailto):/i.test(a.url)) { k.href = a.url; k.target = '_blank'; k.rel = 'noopener noreferrer'; k.title = a.url; } else if (a.dest) { k.dataset.go = ''; k.dest = a.dest; k.tabIndex = -1; } else k.remove(); } }
      if (p.el && !this.dead) { p.words = Words.of(layer); this.#paint(p); }
    } catch (e) { console.warn('words of page', p.i, e); } this.reading = false; if (!this.dead) this.#words();
  }
  async follow(a) { try { const d = typeof a.dest === 'string' ? await this.doc.getDestination(a.dest) : a.dest; if (!d) return; const i = typeof d[0] === 'number' ? d[0] : await this.doc.getPageIndex(d[0]), y = d[1] && d[1].name === 'XYZ' ? d[3] : d[1] && /FitB?H/.test(d[1].name) ? d[2] : null, p = this.pages[i]; if (!p) return; this.s.leaveTrail(); const top = y === null || y === undefined ? 0 : p.h - y; this.slide(this.box.scrollLeft, p.y + Math.max(0, top - 8) * this.z - 10, true); } catch (e) { console.warn('link', e); } }

  /* ---------- marks ---------- */
  #reach(i) { const g = this.book.pagePos(i), n = this.book.pagePos(i + 1); return [g ? this.book.abs(g) : 0, n ? this.book.abs(n) : this.book.chars]; }
  #passage(i) { const a = this.book.pagePos(i), z = this.book.pagePos(i + 1); return new Passage(this.book, a ? a.b : 0, Math.min(this.book.blocks.length, (z ? z.b : this.book.blocks.length - 1) + 1)); }
  #paint(p) { const [a, z] = this.#reach(p.i), out = []; for (const m of this.marksIn(a, z)) { const q = letters(this.book.slice(m.a, m.z)).s, near = (this.book.abs(m.a) - a) / Math.max(1, z - a) * p.words.s.length, r = p.words.span(q, near); if (r) out.push({ tone: m.tone, id: m.id, range: p.words.range(...r) }); } this.light(p.i, out); }
  paint() { if (this.dead || !this.pages) return; for (const p of this.pages) if (p.words) this.#paint(p); }
  /** What is selected on the paper, as a stretch of the book. */
  selection() {
    const s = getSelection(); if (!s || !s.rangeCount || s.isCollapsed) return null; const r = s.getRangeAt(0); if (!this.box.contains(r.commonAncestorContainer)) return null; const l = this.pages.filter(p => p.words && r.intersectsNode(p.el)); if (!l.length) return null;
    const a = l[0], z = l.at(-1), i = a.el.contains(r.startContainer) ? a.words.index(r.startContainer, r.startOffset) : 0, j = z.el.contains(r.endContainer) ? z.words.index(r.endContainer, r.endOffset) : z.words.s.length, head = a.words.s.slice(i, a === z ? j : undefined), tail = z.words.s.slice(a === z ? i : 0, j); if (head.length < 2 && tail.length < 2) return null;
    const A = this.#passage(a.i), Z = a === z ? A : this.#passage(z.i), n = i / Math.max(1, a.words.s.length) * A.s.length; if (a === z) { const f = A.span(head, n); return f ? { a: A.place(f[0]), z: A.place(f[1] - 1, true), rect: r.getBoundingClientRect() } : null; }
    const f = A.find(head.slice(0, 30), n), g = Z.find(tail.slice(-30), j / Math.max(1, z.words.s.length) * Z.s.length); return f < 0 || g < 0 ? null : { a: A.place(f), z: Z.place(g + Math.min(30, tail.length) - 1, true), rect: r.getBoundingClientRect() };
  }

  /* ---------- the place ---------- */
  at(e) { const r = this.box.getBoundingClientRect(), Y = this.box.scrollTop + e.clientY - r.top, p = this.#pageAt(Y); return this.read(p.i, (this.box.scrollLeft + e.clientX - r.left - this.#left(p)) / this.z, (Y - p.y) / this.z); }
  place() { if (!this.ready) return { b: 0, o: 0, at: 0, frac: 0 }; const y = this.box.scrollTop + (this.box.scrollTop < 4 ? GAP + 1 : this.box.clientHeight * LINE), p = this.#pageAt(y); return this.report(this.#reading(p.i, Math.max(0, (y - p.y) / this.z))); }
  last() { return this.pages.length > 0; }
  span() { const y = this.box.scrollTop, a = this.#pageAt(y + 8), z = this.#pageAt(y + this.box.clientHeight - 8), p = this.#reading(a.i, Math.max(0, (y - a.y) / this.z)), l = this.on[z.i].filter(q => q.y0 * this.z + z.y < y + this.box.clientHeight).at(-1), q = l ? { b: l.b, o: Math.round(this.book.len(l.b) * Math.min(1, l.a + (l.z - l.a) * Math.max(0, Math.min(1, ((y + this.box.clientHeight - z.y) / this.z - l.y0) / Math.max(1, l.y1 - l.y0))))) } : p; return [this.book.abs(p), Math.max(this.book.abs(p) + 1, this.book.abs(q))]; }
  goTo(p, { where = 'top', flash = false, soft = false, quietly = false } = {}) {
    if (!this.ready) return; const q = this.spot(p), g = this.pages[q.p], top = g.y + q.y * this.z - this.box.clientHeight * (where === 'middle' ? .36 : LINE) + 1; let left = this.box.scrollLeft; const x0 = this.#left(g) + q.x0 * this.z, x1 = this.#left(g) + q.x1 * this.z, w = this.box.clientWidth; if (this.across > w + 2 && (x0 < left || x1 > left + w)) left = x1 - x0 < w ? (x0 + x1 - w) / 2 : x0 - 10; else if (this.across <= w + 2) left = 0;
    this.slide(left, Math.max(0, p.b === 0 && !p.o ? 0 : top), soft); this.window(true); if (flash) this.show(p, true); if (!quietly && !soft) this.hooks.moved(this.place());
  }
  visible(p) { const q = this.spot(p), y = this.pages[q.p].y + q.y * this.z - this.box.scrollTop; return y > 8 && y < this.box.clientHeight - 60; }
  /** Rests a light rule beside the paragraph being read; with `flash`, draws the eye to it first. */
  show(p, flash) { const b = p.b; for (const e of this.here || []) e.remove(); this.here = []; const s = this.book.blocks[b] && (this.book.blocks[b].s || this.book.blocks[b].c); if (!s) return; for (let k = 0; k + 4 < s.length; k += 5) { const [i, x0, y0, x1, y1] = s.slice(k, k + 5), g = this.pages[i]; if (!g || !g.el) continue; const e = el('div', 'org-here' + (flash ? ' flash' : ''), g.el); e.style.cssText = `left:${(x0 - 5) / g.w * 100}%;top:${(y0 - 3) / g.h * 100}%;width:${(x1 - x0 + 10) / g.w * 100}%;height:${(y1 - y0 + 6) / g.h * 100}%`; this.here.push(e); } }
  /** Follows the reading page: moves only when the paragraph has left the comfortable part of the window. */
  accompany(p) { const q = this.spot(p), g = this.pages[q.p], y = g.y + q.y * this.z - this.box.scrollTop, h = this.box.clientHeight; if (y < h * .06 || y > h * .56) { this.own = performance.now() + 700; this.goTo(p, { soft: true, quietly: true }); } this.window(); this.show(p); }
  turn(d) { const p = this.#pageAt(this.box.scrollTop + this.box.clientHeight * .4), n = this.pages[Math.max(0, Math.min(this.pages.length - 1, p.i + d))]; this.slide(this.box.scrollLeft, n.y - GAP / 2, true); }
  toPage(i) { const n = this.pages[Math.max(0, Math.min(this.pages.length - 1, i))]; this.slide(this.box.scrollLeft, n.y - GAP / 2); this.window(true); this.hooks.moved(this.place()); }
  destroy() { for (const f of this.offs) f(); clearTimeout(this.order); if (this.job) this.job.stop.abort(); for (const p of this.pages) if (p.canvas) p.canvas.width = p.canvas.height = 0; super.destroy(); }
}
