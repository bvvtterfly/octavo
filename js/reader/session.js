/* One book being read: the text, the surface that shows it, the marks on it, the place in it. The interface around the
 * page only reads the signals of this object and calls its methods. */
import { signal, computed, effect, untracked, batch } from '../../vendor/signals.js';
import { doc as docOf, model, patch, setPlace, journalPlace, docs, reread, outdated, fetchDocument } from '../store/library.js';
import { marks, marksOf, addMark, editMark, dropMark, undropMark, reanchor } from '../store/marks.js';
import { pace, wordsFor } from '../store/sessions.js';
import { stayAwake, mayStayAwake } from '../store/host.js';
import { Book } from './book.js';
import { prepare } from './blocks.js';
import { Flow } from './flow.js';
import { Pager } from './pager.js';
import { Pictures } from './pictures.js';
import { Tracker } from './track.js';
import { fontsReady } from './look.js';

/** A few lines from where the reading stopped, for the open book on the first page of the app. */
export function peekAt(book, p) {
  const out = []; let n = 0, first = null; for (let b = p.b; b < Math.min(book.blocks.length, p.b + 14) && n < 1100; b++) { const k = book.blocks[b].k; if (!['p', 'quote', 'verse', 'li', 'epi', 'h'].includes(k)) continue; let t = book.text(b); if (b === p.b && p.o) t = t.slice(p.o); t = t.slice(0, 1100 - n).trim(); if (t.length < 2) continue; if (!first) first = b === p.b && p.o > 0 ? 'mid' : 'start'; out.push([k, t]); n += t.length; }
  const part = book.partAt(book.abs(p) + 1), pg = book.pageAt(p); return { l: out, c: part && part.title || '', from: first || 'start', ...(pg && pg.n ? { pg: String(pg.n) } : {}) };
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

export class Session {
  constructor(id, { look, onEdge = () => {} }) {
    Object.assign(this, { id, look, onEdge }); this.state = signal('opening'); this.trouble = signal(null); this.stage = signal('');
    this.place = signal({ b: 0, o: 0, at: 0, frac: 0 }); this.mode = signal('read'); this.sel = signal(null); this.trail = signal([]);
    this.query = signal(''); this.hits = signal([]); this.hit = signal(-1); this.searching = signal(false); this.lost = signal(0); this.tapped = null; this.pages = signal(0);
    this.marks = computed(() => { void marks.value; return marksOf(id); }); this.doc = computed(() => docs.value.get(id));
    this.spans = new Map(); this.offs = [];
  }

  /* ---------- opening and closing ---------- */
  async open(at) {
    try {
      let d = docOf(this.id); if (!d || d.purged) throw Object.assign(new Error('This document is not in the library.'), { gone: true }); if (d.state === 'importing') { this.state.value = 'importing'; return; }
      if (d.state === 'failed') { this.trouble.value = { text: d.trouble, failed: true }; this.state.value = 'trouble'; return; }
      if (d.state === 'away') { this.stage.value = 'Looking for the file'; await fetchDocument(this.id, { progress: (p, stage) => { this.stage.value = stage === 'fetching' ? `Fetching the document, ${Math.round(p * 100)} %` : 'Preparing the text'; } }).catch(e => { throw Object.assign(new Error(e.message), { absent: e.code === 'absent' }); }); }
      else if (outdated(d) && !d.held) { this.stage.value = 'Reading this document again with an improved reader'; await reread(this.id).catch(e => console.warn('kept the old extraction', e)); }
      const m = await model(this.id, { progress: () => { this.stage.value = 'Preparing the text'; } }); if (this.closed) return; if (!m || !m.blocks.length) throw new Error(m ? 'No text was found in this document.' : 'The text of this document is not on this device.');
      d = docOf(this.id); const book = this.book = new Book(m, d); prepare(book); this.pics = new Pictures(book); this.model = m;
      if (d.madeOf !== m.made) { const lost = await reanchor(this.id, book); this.lost.value = lost; if (d.madeOf && d.pos) { const p = d.at && d.chars ? book.posAt(d.at / d.chars * book.chars) : d.pos; if (d.pos.b >= book.blocks.length) await patch(this.id, { pos: p }, { touch: false }); } await patch(this.id, { madeOf: m.made }, { touch: false }); }
      this.start = at || (d.pos && d.pos.b < book.blocks.length ? d.pos : { b: 0, o: 0 }); this.track = new Tracker(this.id, book.chars / Math.max(1, book.words));
      this.leave = () => this.#journal(); addEventListener('pagehide', this.leave); this.hide = () => { if (document.hidden) this.#journal(); }; document.addEventListener('visibilitychange', this.hide);
      patch(this.id, { openedAt: Date.now() }, { touch: false }).catch(() => {}); this.#paint(true); this.offs.push(effect(() => { void this.marks.value; void this.hits.value; void this.hit.value; untracked(() => this.#paint()); }));
      this.pick = () => { clearTimeout(this.picking); this.picking = setTimeout(() => { if (!this.surface || this.closed || this.holdSel) return; const s = this.selected(); if (!s && !this.sel.peek()) return; this.sel.value = s; }, 180); }; document.addEventListener('selectionchange', this.pick); this.state.value = 'ready';
    } catch (e) { console.error(e); this.trouble.value = { text: e.message, gone: e.gone, absent: e.absent }; this.state.value = 'trouble'; }
  }
  /** Shows the book in an element, and keeps it dressed as the settings say. */
  mount(stage) {
    if (this.surface && this.surface === this.view) this.#yield();                                        // the original had the lead until now
    this.host = stage; const off = effect(() => { const l = this.look.value; untracked(() => this.#dress(l)); });
    return () => { off(); if (this.surface && this.surface !== this.view) { this.surface.destroy(); this.surface = null; } this.host = null; };
  }
  /** The original takes the place of the page: contents, search, bookmarks and reading time go on as before. */
  adopt(view) {
    view.hooks = { ...view.hooks, moved: p => this.#moved(p), settled: p => this.#settled(p) }; this.view = this.surface = view; view.goTo(this.start); this.#moved(view.place()); view.focus();
    return () => { if (this.surface === view) this.#yield(); };
  }
  /** The original gives the lead back; the page goes on where it stood. */
  #yield() { if (!this.surface.dead) this.#moved(this.surface.place()); this.start = this.place.peek(); this.surface = null; }
  /** What is selected, on the page or in the original. */
  selected() { return (this.surface && this.surface.selection()) || (this.view && this.view !== this.surface && this.view.selection()) || null; }
  async #dress(l) {
    const t = l.type, faces = [t.face, t.heads, t.weight, t.arab].join(), turn = this.turning = (this.turning || 0) + 1; if (faces !== this.faces) { await fontsReady(t, this.book.sample, this.book, this.faces ? 1200 : 2500); if (turn !== this.turning || !this.host || this.closed) return; this.faces = faces; }
    if (this.surface && (this.surface.kind === 'pages') !== (l.layout.flow === 'pages')) { this.start = this.surface.place(); this.surface.destroy(); this.surface = null; }
    if (this.surface) { if (this.frame) return; this.frame = requestAnimationFrame(() => { this.frame = 0; if (this.surface && this.surface !== this.view && !this.closed) { this.surface.layout(this.look.peek()); this.#moved(this.surface.place()); } }); return; }
    const S = l.layout.flow === 'pages' ? Pager : Flow; this.surface = new S(this.host, this.book, {
      spans: b => this.spans.get(b), picture: i => this.pics.fill(i), moved: p => this.#moved(p), settled: p => this.#settled(p), tap: e => this.tapped && this.tapped(e), act: (k, d, e) => this.act && this.act(k, d, e), edge: d => this.onEdge(d), roof: () => this.roof ? this.roof() : 0, counted: n => { this.pages.value = n; },
    });
    this.surface.layout(l); this.surface.goTo(this.start); this.host.dataset.ready = '1'; if (this.onShown) this.onShown(this.surface);
  }
  async close() {
    if (this.closed) return; this.closed = true; const s = this.surface; if (this.book) { if (s) { this.place.value = s.place(); } this.#journal(); await this.#save(); await patch(this.id, { peek: peekAt(this.book, this.place.peek()) }, { touch: false }).catch(() => {}); } if (this.track) this.track.stop(true);
    for (const f of this.offs) f(); removeEventListener('pagehide', this.leave); clearTimeout(this.picking); document.removeEventListener('selectionchange', this.pick); document.removeEventListener('visibilitychange', this.hide); if (this.pics) this.pics.close(); this.letSleep();
  }

  /* ---------- the place ---------- */
  #moved(p) { if (!p) return; const was = this.place.peek(); if (was.at === p.at && was.frac === p.frac && was.page === p.page && was.total === p.total) return; this.place.value = p; }
  #settled(p) { this.#moved(p); const s = this.surface && this.surface.span(); if (this.track && s) this.track.rest(p.at, Math.max(0, s[1] - s[0])); clearTimeout(this.saving); this.saving = setTimeout(() => this.#save(), 500); this.stayAwake(); }
  /** Whether the end was reached by reading and not only by a jump: a good part of the words must have passed since the book was begun. */
  #read() { const d = docOf(this.id); return (wordsFor.peek().get(this.id) || 0) - ((d && d.since) || 0) + (this.track ? this.track.unlogged : 0) >= this.book.words * .4; }
  #record() { const p = this.place.peek(); return { b: p.b, o: p.o, at: p.at, frac: p.frac, done: !!p.done && this.#read() }; }
  #journal() { if (this.book && this.surface) journalPlace(this.id, this.#record()); }
  async #save() { clearTimeout(this.saving); if (!this.book) return; const r = this.#record(), d = docOf(this.id); if (!d || d.purged || (d.pos && d.pos.b === r.b && d.pos.o === r.o && d.frac === r.frac && !(r.done && !d.finishedAt))) return; await setPlace(this.id, r).catch(e => console.warn('Place not saved', e)); }

  /** Goes somewhere and remembers where one came from. */
  jump(p, { flash = true, quietly = false, where = 'heading' } = {}) { if (!this.surface) { this.start = p; return; } const here = this.surface.place(); if (!this.surface.visible(p) && !quietly) this.trail.value = [...this.trail.peek().slice(-9), { b: here.b, o: here.o, at: here.at }]; this.surface.goTo(p, { flash, where, soft: true }); this.#settled(this.surface.place()); }
  leaveTrail() { const h = this.surface && this.surface.place(); if (h) this.trail.value = [...this.trail.peek().slice(-9), { b: h.b, o: h.o, at: h.at }]; }
  back() { const l = this.trail.peek(), p = l.at(-1); if (!p) return; this.trail.value = l.slice(0, -1); this.surface.goTo(p, {}); this.#settled(this.surface.place()); }
  toFrac(f) { const b = this.book, at = f >= 1 ? b.chars - 2 : f * (b.chars - 1), p = b.posAt(at); this.surface.goTo({ b: p.b, o: p.o }, { where: 'top' }); }
  part() { return this.book.partAt(this.place.value.at + 1); }
  toPart(d) { const p = this.book.partAt(this.place.peek().at + 1); const here = this.place.peek().at - p.at0; const t = this.book.parts[d < 0 && here > 200 ? p.i : Math.max(0, Math.min(this.book.parts.length - 1, p.i + d))]; if (t) this.jump({ b: t.b0, o: 0 }, { flash: false }); }
  /** Minutes until a character position, at the reader's own pace. */
  minutesTo(at) { const cpw = this.book.chars / Math.max(1, this.book.words); return Math.max(0, at - this.place.value.at) / cpw / pace.value; }

  /* ---------- marks ---------- */
  #paint(quietly) {
    const next = new Map(), add = (b, s) => { const l = next.get(b); if (l) l.push(s); else next.set(b, [s]); }, B = this.book, n = B.blocks.length;
    for (const m of this.marks.peek()) if (m.kind === 'hl' && !m.adrift && m.a.b < n) for (let b = m.a.b; b <= Math.min(m.z.b, n - 1); b++) add(b, { a: b === m.a.b ? m.a.o : 0, z: b === m.z.b ? m.z.o : B.len(b), cls: `${m.s === 'ul' ? 'ul' : 'hl'} ${m.c || 'saffron'}${m.n ? ' noted' : ''}`, id: m.id });
    const now = this.hit.peek(); for (const h of this.hits.peek()) add(h.b, { a: h.o, z: h.z, cls: h.i === now ? 'find now' : 'find' });
    const old = this.spans; this.spans = next; if (quietly || !this.surface) return; const changed = new Set(); for (const b of new Set([...old.keys(), ...next.keys()])) if (!same(old.get(b), next.get(b))) changed.add(b); if (changed.size) this.surface.refresh([...changed]);
  }
  async highlight(range, c, s) {
    const { a, z } = range, twin = this.marks.peek().find(m => m.kind === 'hl' && same(m.a, a) && same(m.z, z)); if (twin) return editMark(twin.id, { c: c || twin.c, s: s === undefined ? twin.s : s });
    return addMark({ doc: this.id, kind: 'hl', a, z, ...this.book.context(a, z), c: c || 'saffron', ...(s ? { s } : {}) });
  }
  /** The bookmark on the visible page, if there is one. */
  bookmark = computed(() => { void this.place.value; const l = this.marks.value.filter(m => m.kind === 'bm'); if (!l.length || !this.surface) return null; const s = this.surface.span(); return s ? l.find(m => m.at >= s[0] - 1 && m.at < s[1]) || null : null; });
  async toggleBookmark() { const m = this.bookmark.peek(); if (m) { await dropMark(m.id); return { removed: m, undo: () => undropMark(m.id) }; } const p = this.surface.place(), B = this.book, t = B.text(p.b).slice(p.o); let q = t; for (let b = p.b + 1; q.length < 90 && b < Math.min(B.blocks.length, p.b + 4); b++) q += ' ' + B.text(b); return { added: await addMark({ doc: this.id, kind: 'bm', a: { b: p.b, o: p.o }, at: p.at, q: q.replace(/\s+/g, ' ').trim().slice(0, 140), pre: '', post: '', ...B.address(p) }) }; }

  /* ---------- finding ---------- */
  async find(q, opts = {}) {
    this.query.value = q; if (this.looking) this.looking.abort(); const c = this.looking = new AbortController(); if (q.trim().length < 2) { batch(() => { this.hits.value = []; this.hit.value = -1; this.searching.value = false; }); return; }
    this.searching.value = true; const l = await this.book.search(q, { ...opts, signal: c.signal }); if (c.signal.aborted) return; batch(() => { this.hit.value = -1; this.hits.value = l; this.searching.value = false; });
  }
  showHit(i, quietly) { const l = this.hits.peek(); if (!l.length) return; const k = (i + l.length) % l.length, h = l[k]; this.hit.value = k; this.jump({ b: h.b, o: h.o }, { flash: false, quietly, where: 'middle' }); }
  /** The next hit from here, in either direction. */
  step(d) { const l = this.hits.peek(); if (!l.length) return; if (this.hit.peek() >= 0) { this.showHit(this.hit.peek() + d, true); return; } const at = this.place.peek().at; let k = l.findIndex(h => h.at >= at); if (k < 0) k = 0; this.showHit(d > 0 ? k : k - 1); }
  clearFind() { batch(() => { this.query.value = ''; this.hits.value = []; this.hit.value = -1; }); }

  /* ---------- keeping the screen on ---------- */
  keepAwake = false;
  async stayAwake() { if (!this.keepAwake || document.hidden || mayStayAwake.peek() === false) return; clearTimeout(this.sleepy); this.sleepy = setTimeout(() => this.letSleep(), 8 * 60e3); if (this.lockHeld) return; this.lockHeld = true; const l = await stayAwake(); if (!l) { this.lockHeld = false; return; } this.lock = l; l.addEventListener('release', () => { this.lockHeld = false; }); if (this.closed) this.letSleep(); }
  letSleep() { clearTimeout(this.sleepy); if (this.lock) { this.lock.release().catch(() => {}); this.lock = null; } }
}
