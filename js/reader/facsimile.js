/* What the two kinds of original have in common: moving, enlarging with fingers, wheel and keys, marks shown on the page,
 * selecting words. A facsimile answers the same calls as the reading surface, so that contents, search, bookmarks and the
 * place in the book work in it as they do anywhere else. */
import { signal } from '../../vendor/signals.js';
import { el, quiet } from './surface.js';

const TONES = ['saffron', 'verdigris', 'madder', 'lapis', 'heather', 'find', 'now', 'here'], can = typeof Highlight !== 'undefined' && !!CSS.highlights;
export class Facsimile {
  hooks = { moved() {}, settled() {}, tap() {}, act() {} }; fit = signal('width'); zoom = signal(1); room = signal(null); lit = new Map(); dead = false; lead = false;
  constructor(host, s) {
    this.host = host; this.s = s; this.book = s.book; const box = this.box = el('div', 'org-scroll', host); box.tabIndex = -1; this.bed = el('div', 'org-bed', box);
    box.addEventListener('scroll', () => this.#scrolled(), { passive: true });
    box.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.scale(this.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .009), this.#at(e)); }, { passive: false });
    this.#fingers(); this.#taps(); this.sizes = new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h || this.dead || !this.ready || (w === this.w && h === this.h)) return; const wide = w !== this.w, keep = (wide && this.seen) || this.place(); this.w = w; this.h = h; if (wide) this.refit(); this.goTo(keep, { quietly: true }); }); this.sizes.observe(box);
  }
  get z() { return this.zoom.peek(); }
  #at(e) { const r = this.box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  /* ---------- enlarging ---------- */
  #fingers() {
    let g = null; const box = this.box, two = e => { const [a, b] = e.touches, r = box.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
    box.addEventListener('touchstart', e => { if (e.touches.length !== 2) return; e.preventDefault(); g = { ...two(e), z: this.z, k: 1 }; g.to = g; this.pinched = performance.now(); this.bed.style.transformOrigin = `${box.scrollLeft + g.x}px ${box.scrollTop + g.y}px`; }, { passive: false });
    box.addEventListener('touchmove', e => { if (!g || e.touches.length !== 2) return; e.preventDefault(); g.to = two(e); g.k = Math.max(this.least / g.z, Math.min(this.most / g.z, g.to.d / g.d)); this.bed.style.transform = `translate(${g.to.x - g.x}px, ${g.to.y - g.y}px) scale(${g.k})`; }, { passive: false });
    const done = e => { if (!g || e.touches.length > 1) return; const f = g; g = null; this.pinched = performance.now(); this.bed.style.transform = ''; this.scale(f.z * f.k, f, f.to); }; box.addEventListener('touchend', done); box.addEventListener('touchcancel', done); for (const t of ['gesturestart', 'gesturechange']) box.addEventListener(t, e => e.preventDefault());
  }
  least = .2; most = 6;
  larger(d) { const steps = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6], z = this.z, n = d > 0 ? steps.find(s => s > z * 1.02) : steps.findLast(s => s < z * .98); if (n) this.scale(n); }

  /* ---------- touching ---------- */
  #taps() {
    let t = 0, first = null; const box = this.box;
    box.addEventListener('click', e => {
      if (performance.now() - (this.pinched || 0) < 400) return; const touch = e.pointerType ? e.pointerType !== 'mouse' : !matchMedia('(pointer: fine)').matches; if (this.picked() || this.press(e)) return;
      const at = { x: e.clientX, y: e.clientY, now: performance.now() }; if (touch && first && at.now - first.now < 330 && Math.hypot(at.x - first.x, at.y - first.y) < 36) { clearTimeout(t); first = null; this.closer(e, this.#at(e)); return; }
      first = at; clearTimeout(t); const p = this.at(e), r = box.getBoundingClientRect(); t = setTimeout(() => this.hooks.tap({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, event: e, place: p }), touch ? 280 : 250); if (e.detail > 1) clearTimeout(t);
    });
  }
  /** Marks under the finger answer as they do on the reading page. */
  press(e) { const t = (e.composedPath ? e.composedPath()[0] : e.target); const a = t.closest && t.closest('a[data-go], a[href]'); if (a) { if (a.dataset.go !== undefined) { e.preventDefault(); this.follow(a); } return true; } for (const m of this.lit.values()) for (const x of m) if (x.id) for (const r of x.range.getClientRects()) if (e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3) { this.hooks.act('mark', { id: x.id, el: { getBoundingClientRect: () => r } }, e); return true; } return false; }

  /* ---------- marks ---------- */
  /** Shows ranges of the document tree in colour. key: the page or section they belong to; list: [{ tone, range, id }]. */
  light(key, list) { if (list && list.length) this.lit.set(key, list); else if (!this.lit.delete(key)) return; this.glow(); }
  glow() { if (!can) return; for (const t of TONES) { const l = []; for (const m of this.lit.values()) for (const x of m) if (x.tone === t) l.push(x.range); if (l.length) CSS.highlights.set('org-' + t, new Highlight(...l)); else CSS.highlights.delete('org-' + t); } }
  /** The marks and search hits that fall between two characters of the book, cut to fit. */
  marksIn(at0, at1) {
    const B = this.book, out = [], cut = (a, z, x) => { const p = Math.max(a, at0), q = Math.min(z, at1); if (q > p) out.push({ a: B.posAt(p), z: B.posAt(q), ...x }); };
    for (const m of this.s.marks.peek()) if (m.kind === 'hl' && !m.adrift && m.z.b < B.blocks.length) cut(B.abs(m.a), B.abs(m.z), { tone: m.c || 'saffron', id: m.id }); const now = this.s.hit.peek(); for (const h of this.s.hits.peek()) cut(h.at, h.at + h.z - h.o, { tone: h.i === now ? 'now' : 'find' }); return out;
  }
  refresh() { this.paint(); }
  /** The stretch of the page that is selected, if any. */
  picked() { const s = getSelection(); return s && s.rangeCount && !s.isCollapsed && String(s).trim() ? s.getRangeAt(0) : null; }

  /* ---------- moving ---------- */
  /** The place now. It is kept for the moment when the window becomes wider or narrower: then lines break anew before anything can be measured. */
  #note() { if (this.box.clientWidth === this.w || !this.seen) this.seen = this.place(); return this.seen; }
  #scrolled() {
    if (!this.ready) return; this.window(); if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.dead || !this.ready) return; const now = performance.now(); if (now - (this.told || 0) > 110 && !this.still()) { this.told = now; this.hooks.moved(this.#note()); } });
    clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.dead || !this.ready) return; this.window(true); const p = this.#note(); if (this.still()) return; this.hooks.moved(p); this.hooks.settled(p); }, 180);
  }
  /** True while the view moves by itself, to follow the reading page. */
  still() { return performance.now() < (this.own || 0); }
  slide(left, top, soft) { const d = Math.abs(top - this.box.scrollTop); if (soft && !quiet() && d < this.box.clientHeight * 2.5) this.box.scrollTo({ left, top, behavior: 'smooth' }); else this.box.scrollTo({ left, top, behavior: 'instant' }); }
  next() { this.box.scrollBy({ top: this.box.clientHeight * .88, behavior: quiet() ? 'auto' : 'smooth' }); }
  prev() { this.box.scrollBy({ top: -this.box.clientHeight * .88, behavior: quiet() ? 'auto' : 'smooth' }); }
  report(p) { const at = this.book.abs(p), end = this.box.scrollTop + this.box.clientHeight >= this.box.scrollHeight - 6 && this.last(); return { b: p.b, o: p.o, at, frac: end ? 1 : this.book.frac(at), done: end }; }
  focus() { this.box.focus({ preventScroll: true }); }
  destroy() { this.dead = true; this.lit.clear(); this.glow(); this.sizes.disconnect(); clearTimeout(this.rest); cancelAnimationFrame(this.raf); this.box.remove(); }
}
