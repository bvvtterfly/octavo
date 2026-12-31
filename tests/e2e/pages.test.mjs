/* Turned pages. Every page is compared with a fresh drawing of itself (Chrome can forget parts of a leaf that was hidden
 * when it was filled), and all pages together must hold the whole book once, in order. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { app } from '../tools/app.mjs'; import { hand } from '../tools/hand.mjs';
const DOC = new URL('../docs/litcrit.pdf', import.meta.url).pathname;
const each = async (device, turn, room, body) => { const a = await app({ device }), h = await hand(a), P = a.page; try { await a.open(); await a.look({ ui: { hints: { reader: 1 } }, enter: room }); await a.look({ layout: { flow: 'pages', turn } }); await a.add([DOC]); await a.read('litcrit.pdf'); await h.wait(700); await h.bars(false); await body({ a, h, P }); assert.deepEqual(a.log.filter(l => !/404/.test(l)), []); } finally { await a.close(); } };
const next = h => h.use('ui/reader.js', m => m.reading.session.surface.next());
const anew = P => P.evaluate(() => { const s = document.querySelector('.stage'); s.style.display = 'none'; void s.offsetWidth; s.style.display = ''; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });

for (const [device, turn, room, n] of [['phone', 'slide', 'library', 9], ['tablet', 'leaf', 'renaissance', 7], ['desktop', 'fade', 'journal', 6]]) test(`complete after turning: ${device}, ${turn}`, () => each(device, turn, room, async ({ h, P }) => {
  const bad = []; for (let i = 0; i < n; i++) { await next(h); await h.wait(620); await P.evaluate(() => { document.activeElement && document.activeElement.blur(); }); const shot = await P.screenshot(); await anew(P); if (!shot.equals(await P.screenshot())) bad.push(i + 1); } assert.deepEqual(bad, []);
}));

for (const [device, room] of [['phone', 'midnight'], ['desktop', 'study'], ['sideways', 'modern']]) test(`the whole book once, in order: ${device}`, () => each(device, 'none', room, async ({ h }) => {
  const all = await h.use('ui/reader.js', async ({ reading: { session: s } }) => {
    const f = s.surface, B = s.book, wait = ms => new Promise(r => setTimeout(r, ms)), out = [], win = f.box.getBoundingClientRect(); f.goTo({ b: 0, o: 0 }); await wait(60);
    for (let i = 0; i < 400; i++) {
      // what can be seen of the page: every character of the leaf that is inside its window
      const l = f.on, w = l.win.getBoundingClientRect(), W = document.createTreeWalker(l.cols, NodeFilter.SHOW_TEXT), r = document.createRange(), seen = [], cut = []; let n;
      while ((n = W.nextNode())) { r.selectNodeContents(n); const q = [...r.getClientRects()]; if (!q.some(b => b.width && b.left < w.right && b.right > w.left)) continue; for (let k = 0; k < n.length; k++) { r.setStart(n, k); r.setEnd(n, k + 1); const b = r.getClientRects()[0]; if (!b || !n.data[k].trim()) continue;          // a letter may have no width of its own: “Th” is one sign in some faces
        const x = b.left + b.width / 2; if (x < w.left || x > w.right) continue; const y = b.top + b.height / 2; seen.push(n.data[k]); if (y < w.top || y > w.bottom || b.left < win.left - 1 || b.right > win.right + 1) cut.push(n.data[k]); } }
      out.push({ span: f.span(), seen: seen.join(''), cut: cut.join('') }); if (s.place.peek().done) break; f.next(); await wait(12);
    }
    return { pages: out, text: B.blocks.map((_, b) => B.text(b)).join('').replace(/\s+/g, ''), end: B.chars, total: s.place.peek().total };
  });
  let at = 0; for (const p of all.pages) { assert.ok(Math.abs(p.span[0] - at) <= 2, `a page begins at ${p.span[0]}, the one before ended at ${at}`); at = p.span[1]; assert.equal(p.cut, '', 'nothing lies outside the page'); }
  const squeezed = all.pages.map(p => p.seen).join('').replace(/\s+/g, ''); let k = 0; while (k < all.text.length && squeezed[k] === all.text[k]) k++; assert.ok(k === all.text.length && squeezed.length === k, `differs at ${k}: “${squeezed.slice(k - 40, k + 30)}” for “${all.text.slice(k - 40, k + 30)}”`); assert.ok(all.pages.length > 8, all.pages.length + ' pages');
}));
