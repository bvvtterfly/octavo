/* The original under a reader's fingers: pinching, tapping twice, moving about; and the wheel with a key held down. */
import fs from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict'; import { app } from '../tools/app.mjs'; import { hand } from '../tools/hand.mjs'; import { epub, docx } from '../tools/books.mjs';
const DOCS = new URL('../docs/', import.meta.url).pathname;
const look = (h, P) => P.evaluate(async () => { const { reading } = await import(new URL('js/ui/reader.js', document.baseURI).href), v = reading.session.view; return { z: v.z, x: v.box.scrollLeft, y: v.box.scrollTop, wide: v.box.scrollWidth, w: v.box.clientWidth, at: v.book.abs(v.place()), fit: v.fit.value }; });
/** The word of the book that lies under a point of the screen. */
const under = (P, x, y) => P.evaluate(async ([x, y]) => { const { reading } = await import(new URL('js/ui/reader.js', document.baseURI).href), v = reading.session.view, p = v.at({ clientX: x, clientY: y, composedPath: () => [document.elementFromPoint(x, y)], target: document.elementFromPoint(x, y) }); return p ? v.book.abs(p) : null; }, [x, y]);
const wait = (P, ms) => P.waitForTimeout(ms);

test('with two fingers', async t => {
  const a = await app({ device: 'phone' }), h = await hand(a), P = a.page;
  try {
    await a.open(); await a.look({ ui: { hints: { reader: 1 } } }); await a.add([{ name: 'litcrit.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(DOCS + 'litcrit.pdf') }, epub('Pinched', 5, 12), docx('Pinched too', 40)]);
    for (const [name, b] of [['litcrit.pdf', 14], ['Pinched.epub', 20], ['Pinched too.docx', 16]]) await t.test(name, async () => {
      await a.read(name, { b, o: 0 }); await P.keyboard.press('o'); await P.waitForSelector('.org-tools', { timeout: 20000 }); await wait(P, 1300); await h.bars(false); const from = await look(h, P), word = await under(P, 195, 420);
      await h.pinch([195, 420], 120, 264); await wait(P, 900); const big = await look(h, P); assert.ok(Math.abs(big.z / from.z - 2.2) < .12, `${from.z} → ${big.z}`); const now = await under(P, 195, 420); if (word !== null && now !== null) assert.ok(Math.abs(now - word) < 420, `the words under the fingers stay there: ${word} → ${now}`);
      await h.swipe([300, 420], [120, 420]); await wait(P, 700); const side = await look(h, P); if (big.wide > big.w + 200) assert.ok(side.x > big.x + 60, `moved sideways ${big.x} → ${side.x}`);
      await h.pinch([195, 420], 264, 90); await wait(P, 900); const small = await look(h, P); assert.ok(small.z < big.z * .5, `${big.z} → ${small.z}`); await h.tap(195, 420); await wait(P, 90); await h.tap(195, 420); await wait(P, 1100); const twice = await look(h, P); assert.ok(Math.abs(twice.z - small.z) > .02, `two taps change the size: ${small.z} → ${twice.z}`); assert.equal((await h.now()).bars, 'off', 'and do not call the controls');
      await h.tap(195, 420); await h.until(s => s.bars === 'on', 2500, 'one tap calls the controls');
    });
    assert.deepEqual(a.log.filter(l => !/404|net::ERR_/.test(l)), []);
  } finally { await a.close(); }
});

test('with the wheel', async () => {
  const a = await app({ device: 'desktop' }), P = a.page, h = await hand(a);
  try { await a.open(); await a.look({ ui: { hints: { reader: 1 } } }); await a.add([DOCS + 'litcrit.pdf']); await a.read('litcrit.pdf', { b: 14, o: 0 }); await P.keyboard.press('o'); await P.waitForSelector('.org-tools'); await wait(P, 1200); const from = await look(h, P), word = await under(P, 700, 420); await P.mouse.move(700, 420); await P.keyboard.down('Control'); for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -40); await wait(P, 60); } await P.keyboard.up('Control'); await wait(P, 800); const big = await look(h, P); assert.ok(big.z > from.z * 1.5, `${from.z} → ${big.z}`); assert.ok(Math.abs(await under(P, 700, 420) - word) < 300); assert.deepEqual(a.log.filter(l => !/404/.test(l)), []); } finally { await a.close(); }
});
