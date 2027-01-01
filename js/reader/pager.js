/* Reading by pages. A stretch of the book is set in columns as wide as the page; turning moves to the next column. Two
 * leaves exist at any time: the one being read and, lying under it as in a book, the one about to be. The lower leaf is
 * never hidden, only covered: Chrome forgets to draw note numbers on a leaf that was invisible when it was filled. */
import { Surface, el, trickle, quiet } from './surface.js';
import { charRect, firstChar } from './locate.js';
import { rangeHtml } from './blocks.js';
import { db } from '../store/db.js';

const EASE = 'cubic-bezier(.22,.7,.2,1)';

export class Pager extends Surface {
  kind = 'pages';
  constructor(host, book, hooks) {
    super(host, book, hooks);
    this.box = el('div', 'pager', host); this.box.tabIndex = -1; this.leaves = [this.#leaf(), this.#leaf()]; this.on = this.leaves[0]; this.off = this.leaves[1]; this.on.el.classList.add('here'); this.off.el.inert = true; this.probe = this.#leaf(); this.probe.el.classList.add('probe'); this.probe.el.setAttribute('aria-hidden', 'true');
    this.counts = []; this.pos = { b: 0, o: 0 }; this.wheel = 0;
    this.sizes = new ResizeObserver(() => { const { w, h } = this.size(); if (this.look && !this.dead && w && h && (w !== this.w || h !== this.h)) this.layout(this.look); }); this.sizes.observe(host);
    this.box.addEventListener('click', e => { if (this.dragged) { this.dragged = false; return; } if (!this.press(e)) this.#tap(e); }); this.box.addEventListener('keydown', e => this.key(e));
    this.box.addEventListener('pointerdown', e => this.#down(e)); this.box.addEventListener('pointermove', e => this.#move(e)); for (const t of ['pointerup', 'pointercancel']) this.box.addEventListener(t, e => this.#up(e));
    this.box.addEventListener('wheel', e => this.#wheel(e), { passive: true });
    this.fontsDone = () => { if (this.look) { clearTimeout(this.again); this.again = setTimeout(() => !this.dead && this.layout(this.look), 120); } }; document.fonts.addEventListener('loadingdone', this.fontsDone);
  }
  #leaf() {
    const e = el('div', 'page leaf', this.box), head = el('div', 'run-head', e), win = el('div', 'window', e), cols = el('div', 'cols', win), foot = el('div', 'folio', e), shade = el('div', 'shade', e), frame = el('div', 'frame', e);
    for (const x of [win, e]) x.addEventListener('scroll', () => { x.scrollLeft = 0; x.scrollTop = 0; });          // dragging a selection to the edge must not shift the columns
    return { el: e, head, win, cols, foot, shade, frame, seg: -1, page: 0, pages: 1 };
  }
  roots() { return [this.on.cols, this.off.cols]; }

  /* ---------- appearance ---------- */
  layout(look) {
    this.#finish(); this.look = look; const { w: W, h: H } = this.size(); if (!W || !H) return; this.w = W; this.h = H; const L = look.layout, small = W < 560;
    this.per = L.spread === 'two' || (L.spread === 'auto' && W >= 900 && W > H * 1.12 && H > 420) ? (W >= 620 ? 2 : 1) : 1;
    const gutter = this.per === 2 ? Math.max(48, Math.min(L.mx * 2 + 16, W * .09)) : 0, share = this.per === 2 ? (W - gutter) / 2 + L.mx * .5 : W;
    const m = this.wear(this.on.el, { width: share }); this.m = m; this.box.style.setProperty('--paper-deep', this.on.el.style.getPropertyValue('--paper-deep')); let w = Math.floor(m.measure); if (this.per === 2) w = Math.min(w, Math.floor((W - gutter - 2 * m.mx) / 2));
    const head = L.head ? Math.max(20, Math.min(34, m.fs * 1.5)) : 0, my = Math.max(small ? 14 : 18, Math.min(L.my, H * .14)), room = H - 2 * my - head - 18, lines = Math.max(4, Math.floor(room / m.line)), h = lines * m.line, top = Math.round(my + head + (room - h) * .45);
    this.g = { w, h, gap: this.per === 2 ? gutter : 2 * m.mx, top, step: 0 }; this.g.step = this.per * (w + this.g.gap); const bleed = Math.round(m.line * .4), wide = this.per * w + (this.per - 1) * this.g.gap;
    for (const l of [...this.leaves, this.probe]) {
      if (l !== this.on) this.wear(l.el, { width: share }); const s = l.el.style, set = (k, v) => s.setProperty(k, v); l.el.dataset.per = this.per; l.frame.dataset.frame = look.page.frame; set('--measure', w + 'px'); set('--tall', Math.floor(h * .86) + 'px');
      Object.assign(l.win.style, { width: wide + this.g.gap + 'px', height: h + 2 * bleed + 'px', top: top - bleed + 'px', left: Math.round((W - wide - this.g.gap) / 2) + 'px', padding: `${bleed}px ${this.g.gap / 2}px` });
      Object.assign(l.cols.style, { columnWidth: w + 'px', columnGap: this.g.gap + 'px', width: wide + 'px', height: h + 'px' });
      Object.assign(l.head.style, { left: Math.round((W - wide) / 2) + 'px', width: wide + 'px', top: Math.round(top - head) + 'px' }); Object.assign(l.foot.style, { left: Math.round((W - wide) / 2) + 'px', width: wide + 'px', top: Math.round(top + h + Math.max(4, (H - top - h - 16) * .42)) + 'px' }); set('--gutter', this.g.gap + 'px'); l.seg = -1;
    }
    this.sig = [w, h, this.per, ...['--ff', '--fh', '--fs', '--line', '--fw', '--ls', '--ps', '--ind', '--hs', '--step', '--drop-lines'].map(k => this.on.el.style.getPropertyValue(k)), ...['align', 'hyph', 'figs', 'liga', 'hstyle', 'quote', 'pageno', 'opening', 'drop', 'divider', 'density', 'lead'].map(k => this.on.el.dataset[k]), this.book.model.made, 'set 2'].join('|');          // the last word changes whenever css/page.css sets something at another height
    this.counts = []; this.total = 0; this.#show(this.on, this.pos); const d = this.drag; if (d) { d.goal = this.#beside(d.dir); if (d.goal) this.#place(this.off, d.goal); }          // a font may arrive while a page is being pulled
    this.#recall(); this.#later(); this.#tell(true);
  }

  /* ---------- setting pages ---------- */
  /** Puts a stretch of the book on a leaf. */
  #set(l, seg) {
    if (l.seg === seg) return; const s = this.book.segments[seg]; l.seg = seg; l.cols.style.left = '0'; l.page = 0; if (l === this.probe) l.cols.innerHTML = rangeHtml(this.book, s.b0, s.b1); else this.fill(l.cols, s.b0, s.b1); l.pages = this.#extent(l); this.counts[seg] = l.pages; this.#sum();
  }
  #extent(l) { const e = l.cols.lastElementChild; if (!e) return 1; let r; if (e.textContent) r = charRect(e, Math.max(0, e.textContent.length - 1)); else { const q = e.getClientRects(); r = q[q.length - 1] || e.getBoundingClientRect(); } return Math.max(1, this.#pageOf(l, r) + 1); }
  /** Which page of the leaf a rectangle is on. Positions are taken relative to the columns, which are shifted to show a page. */
  #pageOf(l, r) { const c = l.cols.getBoundingClientRect(), k = c.width ? c.width / (this.per * this.g.w + (this.per - 1) * this.g.gap) : 1, x = this.book.rtl ? c.right - r.right : r.left - c.left; return Math.max(0, Math.floor((x / k + this.g.gap / 2) / this.g.step)); }
  #pageFor(l, p) { const e = this.blockEl(p.b, l.cols); if (!e) return 0; const t = e.textContent; if (t) return this.#pageOf(l, charRect(e, Math.min(p.o || 0, t.length - 1))); const q = e.getClientRects(); return this.#pageOf(l, q[0] || e.getBoundingClientRect()); }
  #turnTo(l, page) { l.page = page; const x = page * this.g.step * (this.book.rtl ? 1 : -1); l.cols.style.left = x + 'px'; l.start = null; this.#dressEdges(l); }
  #show(l, p) { const seg = this.book.segmentOf(p.b); this.#set(l, seg); this.#turnTo(l, Math.min(l.pages - 1, this.#pageFor(l, p))); }
  /** The first character on the page of a leaf. */
  #start(l) {
    if (l.start) return l.start; const kids = l.cols.children, before = r => this.#pageOf(l, r) < l.page; let lo = 0, hi = kids.length;
    while (lo < hi) { const m = (lo + hi) >> 1, e = kids[m], n = e.textContent.length, q = n ? null : e.getClientRects(), r = n ? charRect(e, n - 1) : q[q.length - 1] || e.getBoundingClientRect(); if (before(r)) lo = m + 1; else hi = m; }
    const e = kids[Math.min(lo, kids.length - 1)]; return l.start = { b: +e.dataset.i, o: firstChar(e, before) };
  }
  #end(l) { if (l.page + 1 < l.pages) { const page = l.page, s = l.start; l.page++; l.start = null; const e = this.#start(l); l.page = page; l.start = s; return this.book.abs(e); } return this.book.segments[l.seg].at1; }

  /* ---------- counting ---------- */
  #sum() { let n = 0, all = true; for (let i = 0; i < this.book.segments.length; i++) { if (!this.counts[i]) { all = false; break; } n += this.counts[i]; } const was = this.total; this.total = all ? n : 0; if (all && !was) { this.#tell(); this.hooks.counted && this.hooks.counted(this.total); if (this.counted !== this.sig) { this.counted = this.sig; db.put('kv', { k: 'pages:' + this.book.id, v: { sig: this.sig, counts: [...this.counts] }, t: Date.now(), local: true }).catch(() => {}); } } }
  async #recall() { const sig = this.sig, r = await db.get('kv', 'pages:' + this.book.id).catch(() => null); if (r && r.v.sig === sig && this.sig === sig && !this.dead && r.v.counts.length === this.book.segments.length) { this.counted = sig; r.v.counts.forEach((n, i) => { this.counts[i] ||= n; }); this.#sum(); } }
  #later() {
    clearTimeout(this.soon); if (this.stop) this.stop(); this.soon = setTimeout(() => { if (this.dead) return; this.#ready(); this.stop = trickle(() => { if (this.dead) return false; const i = this.book.segments.findIndex((s, i) => !this.counts[i]); if (i < 0) { this.probe.cols.textContent = ''; this.probe.seg = -1; return false; } this.#set(this.probe, i); }, { when: () => !this.moving && !this.drag && !document.hidden && performance.now() - (this.lastTurn || 0) > 700 }); }, 320);
  }
  /** Prepares the leaf that will most likely come next. */
  #ready() { if (this.moving || this.drag || this.dead) return; const t = this.#beside(1); if (t) this.#place(this.off, t); }
  #beside(dir) { const { seg, page, pages } = this.on; if (dir > 0) return page + 1 < pages ? { seg, page: page + 1 } : seg + 1 < this.book.segments.length ? { seg: seg + 1, page: 0 } : null; return page > 0 ? { seg, page: page - 1 } : seg > 0 ? { seg: seg - 1, page: Infinity } : null; }
  #place(l, t) { this.#set(l, t.seg); this.#turnTo(l, Math.min(l.pages - 1, t.page)); }
  before(seg) { let n = 0; for (let i = 0; i < seg; i++) n += this.counts[i] || 0; return n; }

  /* ---------- running heads and folios ---------- */
  #dressEdges(l) {
    const S = this.#start(l), at = this.book.abs(S), part = this.book.partAt(at + 1), opens = (this.book.opens.has(S.b) && !S.o) || this.#titled(l, S), d = this.book.doc, L = this.look.layout, twice = this.per === 2, n = this.total ? (this.before(l.seg) + l.page) * this.per + 1 : 0;
    const title = d.title || '', chapter = part && part.title || title; l.head.style.display = L.head ? '' : 'none'; l.head.dataset.open = opens && !twice ? '1' : '0'; l.head.replaceChildren(); const put = (p, t, c) => { const s = el('span', c, p); s.textContent = t; };
    if (twice) { put(l.head, title); put(l.head, opens ? '' : chapter); } else put(l.head, chapter === title || l.page % 2 ? title : chapter);
    l.foot.replaceChildren(); l.foot.dataset.style = L.progress; const pg = this.book.pageAt(S), left = this.counts[l.seg] ? (this.counts[l.seg] - l.page - 1) : null;
    if (L.progress === 'folio') { if (twice) { put(l.foot, n ? String(n) : ''); put(l.foot, n ? String(n + 1) : ''); } else put(l.foot, n ? String(n) : l.pages > 1 ? left ? `${left} ${left === 1 ? 'page' : 'pages'} left` : 'last page' : ''); }
    l.info = { page: n, total: this.total * this.per, left, printed: pg };
  }
  /** The cover and the page with the title carry no line above them. */
  #titled(l, S) { const B = this.book, t = B.titled, f = B.blocks[S.b]; if (!S.b && !S.o && f.k === 'fig' && f.t === 'page') return true; return t >= S.b && t < B.segments[l.seg].b1 && (t > S.b || !S.o) && B.abs({ b: t, o: 0 }) < this.#end(l); }
  #tell(quietly) { for (const l of this.leaves) if (l.seg >= 0) this.#dressEdges(l); if (!quietly) this.hooks.moved(this.place()); }

  /* ---------- the place ---------- */
  place() {
    const l = this.on; if (l.seg < 0) return { b: 0, o: 0, at: 0, frac: 0 }; const S = this.#start(l), at = this.book.abs(S), done = l.seg === this.book.segments.length - 1 && l.page === l.pages - 1; return { b: S.b, o: S.o, at, frac: done ? 1 : this.book.frac(at), done, ...l.info };
  }
  span() { return this.on.seg < 0 ? null : [this.book.abs(this.#start(this.on)), this.#end(this.on)]; }
  visible(p) { const l = this.on, s = this.book.segmentOf(p.b); return s === l.seg && this.#pageFor(l, p) === l.page; }
  goTo(p, { flash = false, soft = false } = {}) {
    if (!this.look) { this.pos = { b: p.b, o: p.o || 0 }; return; } this.#finish(); const b = Math.max(0, Math.min(this.book.blocks.length - 1, p.b)), q = { b, o: p.o || 0 }; this.pos = q;
    if (this.on.seg >= 0 && this.visible(q)) { if (flash) this.flash(b); this.hooks.moved(this.place()); return; }
    const seg = this.book.segmentOf(b); this.#set(this.off, seg); this.#turnTo(this.off, Math.min(this.off.pages - 1, this.#pageFor(this.off, q))); const back = seg < this.on.seg || (seg === this.on.seg && this.off.page < this.on.page);
    this.#swap(back ? -1 : 1, soft && !quiet() ? 'fade' : this.first ? 'fade' : 'none'); this.first = true; if (flash) setTimeout(() => this.flash(b), 60);
  }
  next() { this.turn(1); }
  prev() { this.turn(-1); }
  turn(dir) { this.#finish(); const t = this.#beside(dir); if (!t) { this.hooks.edge(dir); return; } this.#place(this.off, t); this.#swap(dir, quiet() ? 'none' : this.look.layout.turn); }

  /* ---------- turning ---------- */
  /** The way a leaf looks after being turned by k (0 at rest, 1 gone). side: +1 leaves towards the start of the line. */
  #pose(l, kind, k, side, under) {
    const s = l.el.style; if (kind === 'slide') { s.transform = `translate3d(${-side * k * 100}%,0,0)`; return; }
    if (kind === 'leaf') { if (under) { l.shade.style.opacity = (1 - k) * .5; s.transform = ''; return; } s.transformOrigin = side > 0 ? '0 50%' : '100% 50%'; s.transform = `perspective(${this.w * 2.6}px) rotateY(${-side * k * 96}deg)`; l.shade.style.opacity = k * .55; return; }
    s.opacity = 1 - k;
  }
  #swap(dir, kind) {
    const a = this.on, z = this.off, side = dir * (this.book.rtl ? -1 : 1); this.on = z; this.off = a; this.lastTurn = performance.now(); this.pos = this.#start(z); const from = this.drag ? this.drag.k : 0; this.drag = null;
    a.el.classList.remove('here'); z.el.classList.add('here'); a.el.setAttribute('aria-hidden', 'true'); z.el.removeAttribute('aria-hidden'); a.el.inert = true; z.el.inert = false; getSelection().removeAllRanges();
    const done = () => { this.moving = null; for (const l of this.leaves) { l.el.style.transform = ''; l.el.style.opacity = ''; l.shade.style.opacity = ''; l.el.classList.remove('above', 'below'); } clearTimeout(this.prep); this.prep = setTimeout(() => this.#ready(), 60); this.hooks.settled(this.place()); };
    this.hooks.moved(this.place()); if (kind === 'none') { done(); return; }
    this.#stage(a, z, dir, kind); const ms = { slide: 300, leaf: 420, fade: 240 }[kind] * (1 - from * .6), frames = []; let t0 = 0, raf; const over = kind === 'leaf' && dir < 0 ? z : a;
    const draw = k => { if (kind === 'slide') { this.#pose(a, kind, k, side); z.el.style.transform = `translate3d(${side * (1 - k) * 100}%,0,0)`; } else if (kind === 'leaf') { if (dir > 0) { this.#pose(a, kind, k, side); this.#pose(z, kind, k, side, true); } else { this.#pose(z, kind, 1 - k, -side); this.#pose(a, kind, 1 - k, -side, true); } } else { a.el.style.opacity = 1; z.el.style.opacity = k; } };
    const ease = x => 1 - (1 - x) ** 3, tick = t => { t0 ||= t; const x = Math.min(1, (t - t0) / ms), k = from + (1 - from) * ease(x); draw(k); if (x < 1) raf = requestAnimationFrame(tick); else done(); };
    draw(from); raf = requestAnimationFrame(tick); this.moving = () => { cancelAnimationFrame(raf); done(); };
  }
  #stage(a, z, dir, kind) { const top = kind === 'leaf' ? (dir > 0 ? a : z) : kind === 'fade' ? z : null; for (const l of [a, z]) { l.el.classList.toggle('above', l === top); l.el.classList.toggle('below', !!top && l !== top); } }
  #finish() { if (this.moving) this.moving(); }

  /* ---------- fingers, mouse, wheel ---------- */
  #down(e) { if (e.pointerType === 'mouse' || !e.isPrimary) { this.touch = null; return; } this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, live: true }; this.dragged = false; }
  #move(e) {
    const t = this.touch; if (!t || !t.live || e.pointerId !== t.id) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; const s = getSelection();
    if (!this.drag) {
      if (s && !s.isCollapsed) { t.live = false; return; } if (Math.abs(dx) < 9) { if (Math.abs(dy) > 14) t.live = false; return; } if (Math.abs(dy) > Math.abs(dx) * 1.1 || (e.target.closest && e.target.closest('.sideways, .k-pre, .k-math') && this.#pans(e.target, dx))) { t.live = false; return; }
      this.#finish(); const dir = (dx < 0 ? 1 : -1) * (this.book.rtl ? -1 : 1), goal = this.#beside(dir), kind = quiet() ? 'none' : this.look.layout.turn; if (goal) this.#place(this.off, goal); this.drag = { dir, goal, kind: kind === 'none' || kind === 'fade' ? 'still' : kind, x: e.clientX, k: 0 }; this.dragged = true; try { this.box.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
      if (goal && this.drag.kind !== 'still') { this.#stage(this.on, this.off, dir, this.drag.kind); }
    }
    const d = this.drag, side = d.dir * (this.book.rtl ? -1 : 1), way = Math.max(0, -side * (e.clientX - d.x)), k = Math.min(1, way / this.w); d.k = d.goal ? k : 0; t.last = { x: e.clientX, t: e.timeStamp }; t.v = t.p ? (e.clientX - t.p.x) / Math.max(1, e.timeStamp - t.p.t) : 0; if (!t.p || e.timeStamp - t.p.t > 40) t.p = { x: e.clientX, t: e.timeStamp };
    if (!d.goal) { this.off.el.style.transform = 'translate3d(0,-200%,0)'; this.on.el.style.transform = `translate3d(${-side * Math.min(46, way * .22)}px,0,0)`; return; } if (d.kind === 'still') return;
    if (d.kind === 'slide') { this.on.el.style.transform = `translate3d(${-side * k * 100}%,0,0)`; this.off.el.style.transform = `translate3d(${side * (1 - k) * 100}%,0,0)`; } else if (d.dir > 0) { this.#pose(this.on, 'leaf', k, side); this.#pose(this.off, 'leaf', k, side, true); } else { this.#pose(this.off, 'leaf', 1 - k, -side); this.#pose(this.on, 'leaf', 1 - k, -side, true); }
  }
  #pans(node, dx) { const s = node.closest('.sideways, .k-pre, .k-math'), m = s.scrollWidth - s.clientWidth; return m > 4 && (dx < 0 ? s.scrollLeft < m - 2 : s.scrollLeft > 2); }
  #up(e) {
    const t = this.touch, d = this.drag; this.touch = null; if (!d) return; const side = d.dir * (this.book.rtl ? -1 : 1), v = -side * (t && t.v || 0), far = t && t.last ? -side * (t.last.x - d.x) : 0; setTimeout(() => { this.dragged = false; }, 30);
    if (!d.goal) { this.drag = null; const l = this.on.el; l.animate([{ transform: l.style.transform }, { transform: 'none' }], { duration: 260, easing: EASE }).finished.finally(() => { this.off.el.style.transform = ''; }); l.style.transform = ''; if (far > 60) this.hooks.edge(d.dir); return; }
    const go = e.type === 'pointerup' && v > -.15 && (far > this.w * .24 || v > .32 || (d.kind === 'still' && far > 36)); if (go) { this.#swap(d.dir, d.kind === 'still' ? (quiet() || this.look.layout.turn === 'none' ? 'none' : 'fade') : d.kind); return; }
    const a = this.on, z = this.off, k0 = d.k, kind = d.kind; this.drag = null; let t0 = 0, raf; const end = () => { this.moving = null; for (const l of this.leaves) { l.el.style.transform = ''; l.shade.style.opacity = ''; l.el.classList.remove('above', 'below'); } this.#ready(); }; if (kind === 'still') { end(); return; }
    const back = q => { t0 ||= q; const x = Math.min(1, (q - t0) / 220), k = k0 * (1 - x) ** 3; if (kind === 'slide') { a.el.style.transform = `translate3d(${-side * k * 100}%,0,0)`; z.el.style.transform = `translate3d(${side * (1 - k) * 100}%,0,0)`; } else if (d.dir > 0) { this.#pose(a, kind, k, side); this.#pose(z, kind, k, side, true); } else { this.#pose(z, kind, 1 - k, -side); this.#pose(a, kind, 1 - k, -side, true); } if (x < 1) raf = requestAnimationFrame(back); else end(); }; raf = requestAnimationFrame(back); this.moving = () => { cancelAnimationFrame(raf); end(); };
  }
  #wheel(e) { if (e.ctrlKey) return; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX * (this.book.rtl ? -1 : 1) : e.deltaY, now = performance.now(); if (now - (this.wheelAt || 0) > 220) this.wheel = 0; this.wheelAt = now; if (now < (this.wheelRest || 0)) return; this.wheel += d; if (Math.abs(this.wheel) > 40) { const dir = Math.sign(this.wheel); this.wheel = 0; this.wheelRest = now + 420; this.turn(dir); } }
  #tap(e) {
    const s = getSelection(); if (s && !s.isCollapsed) return; const r = this.box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, edge = this.w < 700 ? .27 : Math.max(.12, Math.min(.27, (this.w - this.per * this.g.w) / 2 / this.w)); const zone = x < edge ? -1 : x > 1 - edge ? 1 : 0;
    if (zone) this.turn(zone * (this.book.rtl ? -1 : 1)); else this.hooks.tap({ x, y, event: e });
  }
  focus() { this.box.focus({ preventScroll: true }); }
  destroy() { super.destroy(); this.#finish(); if (this.stop) this.stop(); for (const t of [this.soon, this.again, this.prep]) clearTimeout(t); this.sizes.disconnect(); document.fonts.removeEventListener('loadingdone', this.fontsDone); this.box.remove(); }
}
