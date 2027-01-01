/* Continuous reading. Only the stretches near the window exist in the document; the rest are empty boxes of the right
 * height. The heights are first guessed and then measured out of sight, a little at a time, so that the scroll bar tells
 * the truth and nothing jumps. */
import { Surface, el, trickle, quiet } from './surface.js';
import { charRect, firstBlock, firstChar } from './locate.js';
import { rangeHtml } from './blocks.js';
import { dress } from './look.js';

const NEAR = 1.4, FAR = 3.2;

export class Flow extends Surface {
  kind = 'scroll';
  constructor(host, book, hooks) {
    super(host, book, hooks);
    this.box = el('div', 'flow', host); this.box.tabIndex = -1; this.sheet = el('div', 'page flowing', this.box); this.column = el('div', 'column', this.sheet);
    this.chunks = book.chunks.map(c => ({ ...c, h: 0, known: false, on: false, el: el('section', 'chunk', this.column) }));
    this.frame = el('div', 'frame', host); this.tail = el('div', 'tail', this.column); this.probe = el('div', 'probe', this.column); this.probe.setAttribute('aria-hidden', 'true');
    this.waiting = new Map(); this.busyUntil = 0; this.pin = null;
    this.box.addEventListener('scroll', () => this.#scrolled(), { passive: true });
    this.box.addEventListener('click', e => { if (!this.press(e)) this.#tap(e); }); this.box.addEventListener('keydown', e => this.key(e));
    for (const t of ['wheel', 'touchmove', 'pointerdown']) this.box.addEventListener(t, () => { this.pin = null; this.glide = 0; }, { passive: true });
    this.sizes = new ResizeObserver(() => { if (this.look && !this.dead) this.#resized(); }); this.sizes.observe(host);
    this.grown = new ResizeObserver(l => this.#grew(l)); this.fontsDone = () => { if (!this.look) return; const keep = this.#held() || (performance.now() > this.busyUntil && this.seen); this.#remeasure(); if (keep) this.#restore(keep); }; document.fonts.addEventListener('loadingdone', this.fontsDone);
  }
  roots() { return [this.column]; }

  /* ---------- appearance ---------- */
  /** Applies a look. The line being read stays where it is on the screen. */
  layout(look) {
    const { w, h } = this.size(), keep = this.look ? this.#held() || (this.pin = (w === this.w && this.#anchor()) || this.seen || null) : null; this.look = look; this.w = w; this.h = h;
    this.m = this.wear(this.sheet, { width: this.box.clientWidth || w, height: h }); dress(this.frame, look.page); this.frame.dataset.frame = look.page.frame; this.box.style.setProperty('--ink', look.page.ink); this.box.style.setProperty('--paper', look.page.paper); const s = this.sheet.style; s.setProperty('--tall', Math.round(h * 0.82) + 'px'); s.setProperty('--my', look.layout.my + 'px'); s.setProperty('--vh', h + 'px');
    this.inset = Math.min(look.layout.my, 22) + (this.hooks.inset ? this.hooks.inset() : 0);
    this.#remeasure(); if (keep) this.#restore(keep); else this.#window();
  }
  #resized() { const { w, h } = this.size(); if (!w || !h || (w === this.w && h === this.h)) return; if (w === this.w) { this.h = h; this.sheet.style.setProperty('--tall', Math.round(h * 0.82) + 'px'); this.#window(); return; } this.layout(this.look); }
  #remeasure() {
    clearTimeout(this.soon); if (this.stop) this.stop(); this.waiting.clear();
    const per = Math.max(12, this.m.chars), line = this.m.line; let sure = 0, guess = 0;
    for (const c of this.chunks) { let n = 0; for (let b = c.b0; b < c.b1; b++) { const k = this.book.blocks[b]; n += k.k === 'fig' ? 10 : k.k === 'verse' ? this.book.text(b).split('\n').length + 1 : k.k === 'h' ? 3.2 : Math.ceil(this.book.len(b) / per) + this.look.type.ps; } c.guess = n * line; if (c.on) { c.h = c.el.offsetHeight; c.known = true; sure += c.h; guess += c.guess; } else c.known = false; }
    const k = guess ? Math.max(.6, Math.min(1.7, sure / guess)) : 1; this.#hold(() => { for (const c of this.chunks) if (!c.on) { c.h = Math.round(c.guess * k); c.el.style.height = c.h + 'px'; } });
    this.soon = setTimeout(() => { this.stop = trickle(() => this.#measure(), { when: () => performance.now() > this.busyUntil && !document.hidden }); }, 500);
  }
  /** Measures the nearest stretch that is still a guess. */
  #measure() {
    if (this.dead) return false; const here = this.#current(); let best = null; for (const c of this.chunks) if (!c.known && !c.on && !this.waiting.has(c)) { const d = Math.abs(c.i - here) + (c.i < here ? 0 : .5); if (!best || d < best.d) best = { c, d }; }
    if (best) { const box = el('section', 'chunk', this.probe); box.innerHTML = rangeHtml(this.book, best.c.b0, best.c.b1); this.waiting.set(best.c, box.offsetHeight); this.probe.textContent = ''; }
    if (this.waiting.size && (!best || this.waiting.size > 5)) this.#settle();
    return !!best;
  }
  #settle() { const l = [...this.waiting]; this.waiting.clear(); this.#hold(() => { for (const [c, h] of l) if (!c.on) { c.h = h; c.known = true; c.el.style.height = h + 'px'; } }); }
  #grew(list) { let d = false; for (const e of list) { const c = this.chunks[+e.target.dataset.c]; if (c && c.on) { const h = c.el.offsetHeight; if (Math.abs(h - c.h) > .5) { d = true; c.grew = h; } } } if (d) this.#hold(() => { for (const c of this.chunks) if (c.grew !== undefined) { c.h = c.grew; delete c.grew; } }, true); }

  /* ---------- which stretches exist ---------- */
  #tops() { let y = this.column.offsetTop; for (const c of this.chunks) { c.y = y; y += c.on ? c.el.offsetHeight : c.h; } return y; }
  #current() { const y = this.box.scrollTop + this.h * .3; let k = 0; for (const c of this.chunks) if ((c.y ?? 0) <= y) k = c.i; return k; }
  #window() {
    if (this.dead || !this.look) return; for (let turn = 0; turn < 3; turn++) {
      this.#tops(); const y = this.box.scrollTop, a = y - this.h * NEAR, z = y + this.h * (1 + NEAR), a2 = y - this.h * FAR, z2 = y + this.h * (1 + FAR), sel = this.#selected(), add = [], drop = [];
      for (const c of this.chunks) { const top = c.y, end = c.y + (c.on ? c.el.offsetHeight : c.h); if (!c.on && end > a && top < z) add.push(c); else if (c.on && (end < a2 || top > z2) && !sel.has(c.i)) drop.push(c); }
      if (!add.length && !drop.length) return;
      this.#hold(() => { for (const c of drop) this.#off(c); for (const c of add) this.#on(c); }); if (!add.length) return;
    }
  }
  #on(c) { this.fill(c.el, c.b0, c.b1); c.el.style.height = ''; c.on = true; c.el.dataset.c = c.i; c.h = c.el.offsetHeight; c.known = true; this.grown.observe(c.el); }
  #off(c) { c.h = c.el.offsetHeight; this.grown.unobserve(c.el); for (const i of c.el.querySelectorAll('img')) this.eyes.unobserve(i); c.el.textContent = ''; c.el.style.height = c.h + 'px'; c.on = false; }
  #selected() { const s = getSelection(), out = new Set(); if (s && s.rangeCount && !s.isCollapsed) for (const c of this.chunks) if (c.on && s.getRangeAt(0).intersectsNode(c.el)) out.add(c.i); return out; }

  /* ---------- keeping still ---------- */
  /** The place that was asked for, as long as nothing has moved the page away from it: a finger, a wheel, the browser's own search. */
  #held() { return this.pin && (Math.abs(this.box.scrollTop - this.own) < 2 || performance.now() < (this.glide || 0)) ? this.pin : null; }
  #edge() { return this.box.getBoundingClientRect().top; }
  /** Something on the screen that must not move: the first block that reaches into the window. */
  #anchor() {
    const top = this.#edge() + this.inset; for (const c of this.chunks) if (c.on) { const r = c.el.getBoundingClientRect(); if (r.bottom <= top) continue; if (r.top > top + this.h) return null; const b = firstBlock(c.el.children, e => e.bottom <= top + 1); if (!b) return null; const o = firstChar(b, q => q.top < top - 2), q = charRect(b, o); return { b: +b.dataset.i, o, y: q.top - this.#edge() }; } return null;
  }
  #restore(a) { const c = this.chunks[this.book.chunkOf(a.b)]; if (!c.on) { this.#tops(); this.box.scrollTop = c.y; this.#on(c); } const go = () => { const e = this.blockEl(a.b); if (e) { const d = charRect(e, a.o).top - this.#edge() - a.y; if (Math.abs(d) >= .5) this.box.scrollTop += d; } }; go(); this.#window(); go(); this.own = this.box.scrollTop; }
  #hold(fn) {
    if (this.holding) { fn(); return; } this.holding = true; const held = this.#held(); let mark = null, y0 = 0;
    for (const c of this.chunks) if (c.on) { const r = c.el.getBoundingClientRect(); if (r.bottom > this.#edge() && r.top < this.#edge() + this.h) { const b = [...c.el.children].find(e => e.getBoundingClientRect().bottom > this.#edge()); if (b) { mark = +b.dataset.i; y0 = b.getBoundingClientRect().top; break; } } }
    fn(); if (mark !== null) { const e = this.blockEl(mark); if (e) { const d = e.getBoundingClientRect().top - y0; if (Math.abs(d) >= .5) { this.box.scrollTop += d; if (held) this.own = this.box.scrollTop; } } } this.holding = false;
  }

  /* ---------- moving ---------- */
  #scrolled() {
    this.busyUntil = performance.now() + 220; if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.dead) return; this.#window(); const now = performance.now(); if (now - (this.told || 0) > 110) { this.told = now; this.hooks.moved(this.place()); } });
    clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.dead) return; if (this.waiting.size) this.#settle(); this.#window(); const p = this.place(); this.hooks.moved(p); this.hooks.settled(p); }, 200);
  }
  /** The first character of the first whole line in view. Once the window has become wider or narrower the lines have already broken
   * anew, and what was seen before counts until the page has been laid out again. */
  place() {
    if (this.last && this.look && this.size().w !== this.w) return this.last;
    const end = this.box.scrollTop + this.h >= this.box.scrollHeight - 4 - (this.tail.offsetHeight || 0) * .6, a = this.pin && Math.abs(this.box.scrollTop - this.own) < 2 ? this.pin : this.#anchor(); if (!a) return this.last || { b: 0, o: 0, at: 0, frac: 0 };
    this.seen = a; const at = this.book.abs(a); return this.last = { b: a.b, o: a.o, at, frac: end ? 1 : this.book.frac(at), done: end };
  }
  /** Characters currently on the screen, for counting the words read. */
  span() { const top = this.#edge(), low = top + this.h, l = [...this.column.querySelectorAll('.chunk > .b')], a = firstBlock(l, r => r.bottom <= top + 2), z = firstBlock(l, r => r.bottom <= low - 2); if (!a || !z) return null; const oa = firstChar(a, q => q.bottom <= top + 2), oz = z.getBoundingClientRect().bottom <= low ? z.textContent.length : firstChar(z, q => q.bottom <= low); return [this.book.abs({ b: +a.dataset.i, o: oa }), this.book.abs({ b: +z.dataset.i, o: oz })]; }
  /** Brings a place into view, clear of whatever lies over the top of the page. It stays the place until one moves on. */
  goTo(p, { where = 'top', flash = false, soft = false } = {}) {
    if (!this.look) return; const b = Math.max(0, Math.min(this.book.blocks.length - 1, p.b)), c = this.chunks[this.book.chunkOf(b)], roof = Math.max(this.inset, this.hooks.roof ? this.hooks.roof() : 0), want = where === 'top' ? roof : where === 'middle' ? this.h * .3 : Math.max(roof, this.book.blocks[b].k === 'h' ? Math.min(150, this.h * .2) : this.h * .06), y0 = this.box.scrollTop, start = !b && !p.o; this.pin = null;
    if (!c.on) { this.#tops(); this.box.scrollTop = c.y; this.#hold(() => this.#on(c)); this.#tops(); this.box.scrollTop = c.y; }
    const aim = () => { const e = this.blockEl(b); if (!e) return 0; const r = p.o ? charRect(e, p.o) : e.textContent ? charRect(e, 0) : e.getBoundingClientRect(); return r.top - this.#edge() - want; };
    for (let i = 0; i < 4; i++) { const d = start ? -this.box.scrollTop : aim(); if (Math.abs(d) < 1 && i) break; this.box.scrollTop += d; this.#window(); }
    const y1 = this.box.scrollTop, y = want + aim(); if (soft && !quiet() && Math.abs(y1 - y0) < this.h * 1.6) { this.box.scrollTop = y0; this.glide = performance.now() + 650; this.box.scrollTo({ top: y1, behavior: 'smooth' }); } else if (Math.abs(y1 - y0) > 4 && !quiet()) this.column.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    if (flash) this.flash(b); this.last = null; this.pin = { b, o: p.o || 0, y }; this.own = y1; this.hooks.moved(this.place());
  }
  step(dir) { this.pin = null; const d = Math.max(this.h * .5, this.h - this.m.line * 2 - this.inset); this.box.scrollBy({ top: dir * d, behavior: quiet() ? 'auto' : 'smooth' }); if (dir > 0 && this.box.scrollTop + this.h >= this.box.scrollHeight - 4) this.hooks.edge(1); if (dir < 0 && this.box.scrollTop <= 1) this.hooks.edge(-1); }
  next() { this.step(1); }
  prev() { this.step(-1); }
  visible(p) { const e = this.blockEl(p.b); if (!e) return false; const r = charRect(e, p.o || 0), t = this.#edge(); return r.top >= t + 4 && r.bottom <= t + this.h - 40; }
  #tap(e) { const s = getSelection(); if (s && !s.isCollapsed) return; const r = this.box.getBoundingClientRect(); this.hooks.tap({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, event: e }); }
  focus() { this.box.focus({ preventScroll: true }); }
  destroy() { super.destroy(); if (this.stop) this.stop(); clearTimeout(this.soon); clearTimeout(this.rest); cancelAnimationFrame(this.raf); this.sizes.disconnect(); this.grown.disconnect(); document.fonts.removeEventListener('loadingdone', this.fontsDone); this.box.remove(); this.frame.remove(); }
}
