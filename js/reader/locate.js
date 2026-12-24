/* Between characters and the screen: where a character stands, and which character stands somewhere. */

/** The text node and offset of character o inside a block element. */
export function nodeAt(el, o) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = 0, last = null;
  while (w.nextNode()) { const t = w.currentNode, l = t.data.length; if (o < n + l) return { node: t, offset: o - n }; n += l; last = t; }
  return last ? { node: last, offset: last.data.length } : { node: el, offset: 0 };
}
/** Character offset, inside its block element, of a point in the document. */
export function offsetIn(el, node, offset) { const r = document.createRange(); r.selectNodeContents(el); try { r.setEnd(node, offset); } catch { return 0; } return r.toString().length; }
export const blockOf = node => { const e = node && (node.nodeType === 1 ? node : node.parentElement); return e ? e.closest('.b[data-i]') : null; };

const range = () => document.createRange();
/** The box of character o (or of the first visible thing in a block without text). */
export function charRect(el, o) {
  const len = el.textContent.length; if (!len) return el.getBoundingClientRect();
  const { node, offset } = nodeAt(el, Math.min(o, len - 1)), r = range(); r.setStart(node, offset); r.setEnd(node, Math.min(node.data.length, offset + 1));
  const l = r.getClientRects(); if (l.length && (l[0].width || l[0].height)) return l[0];
  for (let k = o + 1; k < Math.min(len, o + 12); k++) { const p = nodeAt(el, k); r.setStart(p.node, p.offset); r.setEnd(p.node, Math.min(p.node.data.length, p.offset + 1)); const m = r.getClientRects(); if (m.length && m[0].height) return m[0]; }
  return el.getBoundingClientRect();
}

/** First character for which `before(rect)` is false; `before` must hold for every earlier character. */
export function firstChar(el, before) {
  const n = el.textContent.length; let lo = 0, hi = n; if (!n) return 0;
  while (lo < hi) { const m = (lo + hi) >> 1; if (before(charRect(el, m))) lo = m + 1; else hi = m; }
  return Math.min(lo, Math.max(0, n - 1));
}

/** The blocks of a stretch in order; the first whose end is not `before` the view is the one being read. */
export function firstBlock(blocks, before) {
  let lo = 0, hi = blocks.length; while (lo < hi) { const m = (lo + hi) >> 1, r = blocks[m].getClientRects(), e = r.length ? r[r.length - 1] : blocks[m].getBoundingClientRect(); if (before(e)) lo = m + 1; else hi = m; }
  return blocks[Math.min(lo, blocks.length - 1)] || null;
}

/** The selection as a pair of positions, or null. root: the element that holds the blocks. */
export function selectedRange(root) {
  const s = getSelection(); if (!s || !s.rangeCount || s.isCollapsed) return null; const r = s.getRangeAt(0); if (!root.contains(r.commonAncestorContainer) && !r.intersectsNode(root)) return null;
  let a = blockOf(r.startContainer), z = blockOf(r.endContainer); const all = [...root.querySelectorAll('.b[data-i]')].filter(b => r.intersectsNode(b)); if (!all.length) return null;
  const from = a && root.contains(a) ? { b: +a.dataset.i, o: offsetIn(a, r.startContainer, r.startOffset) } : { b: +all[0].dataset.i, o: 0 }, last = all.at(-1);
  let to = z && root.contains(z) ? { b: +z.dataset.i, o: offsetIn(z, r.endContainer, r.endOffset) } : { b: +last.dataset.i, o: last.textContent.length };
  if (to.o === 0 && to.b > from.b) { const p = root.querySelector(`.b[data-i="${to.b - 1}"]`); if (p) to = { b: to.b - 1, o: p.textContent.length }; }
  // no white space at the edges
  const ta = (root.querySelector(`.b[data-i="${from.b}"]`) || {}).textContent || '', tz = (root.querySelector(`.b[data-i="${to.b}"]`) || {}).textContent || '';
  while (from.o < ta.length && /\s/.test(ta[from.o]) && (from.b < to.b || from.o < to.o)) from.o++; while (to.o > 0 && /\s/.test(tz[to.o - 1]) && (from.b < to.b || to.o > from.o)) to.o--;
  if (from.b > to.b || (from.b === to.b && from.o >= to.o)) return null; return { a: from, z: to, rect: r.getBoundingClientRect(), rects: [...r.getClientRects()] };
}
