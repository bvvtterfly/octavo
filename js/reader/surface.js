/* What scrolling and paged reading have in common: drawing blocks, painting marks, filling pictures, answering taps. */
import { rangeHtml, blockHtml, paint } from './blocks.js';
import { compose, dress } from './look.js';
import { selectedRange, blockOf } from './locate.js';

export const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const quiet = () => calm() || document.documentElement.dataset.motion === 'off';

/** hooks: { spans(b) -> [{a,z,cls,id}], picture(img) -> Promise, moved(place), settled(place), tap({x,y,zone,event}), act(kind, data, event), edge(dir), counted() } */
export class Surface {
  constructor(host, book, hooks) {
    this.host = host; this.book = book; this.hooks = hooks; this.look = null; this.dead = false;
    this.eyes = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { this.eyes.unobserve(e.target); this.#fill(e.target); } }, { root: host, rootMargin: '900px 900px' });
  }
  size() { return { w: this.host.clientWidth, h: this.host.clientHeight }; }
  wear(page, env) { dress(page, this.look.page); return compose(page, this.look, this.book, env); }

  /** Draws blocks a..z into an element. */
  fill(into, a, z) {
    into.innerHTML = rangeHtml(this.book, a, z);
    for (const c of into.children) { const s = this.hooks.spans(+c.dataset.i); if (s && s.length) paint(c, s); }
    this.#watch(into);
  }
  #watch(root) { for (const i of root.querySelectorAll('img[data-a], img[data-crop]')) this.eyes.observe(i); }
  async #fill(img) { try { await this.hooks.picture(img); if (img.isConnected) img.classList.add('in'); } catch (e) { console.warn('picture', e); const c = img.closest('.crop'); if (c) c.classList.add('lost'); else img.replaceWith(img.alt || ''); } }
  /** The elements that hold the text at the moment. */
  roots() { return []; }
  blockEl(b, root) { for (const r of root ? [root] : this.roots()) { const e = r.querySelector(`.b[data-i="${b}"]`); if (e) return e; } return null; }
  /** Draws single blocks again, after a mark or a search hit changed. */
  refresh(list) {
    for (const r of this.roots()) for (const b of list) {
      const old = r.querySelector(`.b[data-i="${b}"]`); if (!old) continue;
      const t = document.createElement('template'); t.innerHTML = blockHtml(this.book, b); const e = t.content.firstElementChild, s = this.hooks.spans(b); if (s && s.length) paint(e, s);
      for (const i of e.querySelectorAll('img[data-a], img[data-crop]')) { const was = [...old.querySelectorAll('img')].find(x => x.dataset.a === i.dataset.a && x.dataset.crop === i.dataset.crop && x.src); if (was) { i.src = was.src; i.classList.add('in'); } }
      old.replaceWith(e); this.#watch(e);
    }
  }
  flash(b) { const e = this.blockEl(b); if (!e) return; e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1700); }
  selection() { for (const r of this.roots()) { const s = selectedRange(r); if (s) return s; } return null; }

  /** Sorts out what was touched. Returns true if it meant something. */
  press(e) {
    const t = e.target; if (!t.closest) return false;
    // a finger is wider than the number of a note, and a highlight of two lines has a gap in it: look a little to the side as well
    const near = (sel, l) => { if (typeof e.clientX !== 'number' || !e.detail) return null; for (const [x, y] of l) { const q = document.elementFromPoint(e.clientX + x, e.clientY + y), m = q && q.closest(sel); if (m) return m; } return null; };
    const n = t.closest('a.nr') || (e.pointerType !== 'mouse' && near('a.nr', [[0, -9], [0, 9], [-10, 0], [10, 0], [-8, -9], [8, -9], [0, -15]])); if (n) { e.preventDefault(); this.hooks.act('note', { id: n.dataset.n, el: n }, e); return true; }
    const c = t.closest('a.cr'); if (c) { e.preventDefault(); this.hooks.act('jump', { b: +c.dataset.b, o: +c.dataset.o || 0 }, e); return true; }
    if (t.closest('a[href]')) return true;
    const m = t.closest('mark[data-id]') || near('mark[data-id]', [[0, -9], [0, 9]]); if (m) { this.hooks.act('mark', { id: m.dataset.id, el: m }, e); return true; }
    const g = t.closest('.crop'); if (g) { const b = blockOf(g); this.hooks.act('picture', { b: b ? +b.dataset.i : -1, img: g.querySelector('img') }, e); return true; }
    return false;
  }
  key(e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('a.nr, a.cr')) { e.preventDefault(); e.stopPropagation(); this.press(e); return true; } return false; }
  destroy() { this.dead = true; this.eyes.disconnect(); }
}

/** Runs small pieces of work when nothing else is going on. work() returns false when there is nothing left. */
export function trickle(work, { gap = 30, when = () => true } = {}) {
  let stopped = false, handle; const later = f => { handle = window.requestIdleCallback ? { r: requestIdleCallback(f, { timeout: 1500 }) } : { t: setTimeout(f, gap) }; };
  const step = () => { if (stopped) return; if (!when()) { handle = { t: setTimeout(step, 180) }; return; } if (work() !== false) later(step); }; later(step);
  return () => { stopped = true; if (handle) { if (handle.r && window.cancelIdleCallback) cancelIdleCallback(handle.r); clearTimeout(handle.t); } };
}
