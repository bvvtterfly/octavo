/* The reader's own fonts: every kind of file, one family from several files, and still there after a reload. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { fileURLToPath } from 'node:url'; import fs from 'node:fs'; import { app } from '../tools/app.mjs'; import { plain, prose } from '../tools/books.mjs';
const D = n => fileURLToPath(new URL('../docs/' + n, import.meta.url)), read = n => ({ name: n, mimeType: 'application/octet-stream', buffer: fs.readFileSync(D(n)) });

test('fonts of one’s own', async t => {
  const a = await app({ device: 'desktop' }), P = a.page; await a.open(); await a.look({ ui: { hints: { reader: 1 } } }); await a.add([plain('Notes', [...Array(30).keys()].map(k => prose(k)).join('\n\n'))]);
  const mine = () => P.evaluate(async () => { const { faces } = await import(new URL('js/ui/state.js', document.baseURI).href); return faces.list.value; }), panel = async () => { await a.read('Notes.txt', { b: 3, o: 0 }); await P.keyboard.press('a'); await P.locator('.panel [role=tab]', { hasText: 'Type' }).first().click(); await P.locator('.faces [role=tab]', { hasText: 'Mine' }).click(); };
  const width = () => P.evaluate(() => { const t = [...document.querySelectorAll('.page .k-p')].flatMap(p => [...p.childNodes]).find(n => n.nodeType === 3 && n.length > 60), p = t.parentElement, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 12); return { family: getComputedStyle(p).fontFamily, w: r.getBoundingClientRect().width }; });
  try {
    let before;
    await t.test('several files of one family become one typeface, chosen at once', async () => {
      await panel(); before = await width(); await P.setInputFiles('.faces input[type=file]', [D('Proof-Regular.ttf'), D('Proof-Bold.woff'), D('Proof-Italic.ttf')]); await P.waitForFunction(() => document.querySelector('.face.on .face-name')?.textContent === 'Octavo Proof', null, { timeout: 8000 });
      const l = await mine(); assert.equal(l.length, 1); assert.equal(l[0].files.length, 3); assert.deepEqual(l[0].files.map(f => [f.w, !!f.italic]).sort(), [[400, false], [400, true], [700, false]]); assert.ok(l[0].xh > .3 && l[0].xh < .5 && l[0].avg > .3 && l[0].avg < .5, JSON.stringify(l[0])); await P.waitForTimeout(400); const w = await width(); assert.match(w.family, new RegExp(l[0].id)); assert.notEqual(Math.round(w.w * 10), Math.round(before.w * 10));
    });
    await t.test('OpenType, a variable WOFF2, and a file that is no font', async () => {
      await P.setInputFiles('.faces input[type=file]', [read('Proof-Modern.otf'), read('Proof Sheet Variable.woff2'), { name: 'broken.ttf', mimeType: 'font/ttf', buffer: Buffer.from('this is not a font at all, only words') }]); await P.waitForFunction(() => document.querySelectorAll('.faces .face:not(.add)').length === 3, null, { timeout: 8000 });
      const l = await mine(); assert.ok(l.some(f => f.name === 'Octavo Modern') && l.some(f => /Proof Sheet/.test(f.name)), l.map(f => f.name).join()); assert.match(await P.locator('.toast').first().innerText(), /broken/);
    });
    await t.test('still there and in use after a reload', async () => { const w = await width(); await P.reload(); await P.waitForSelector('.reader .page'); await P.evaluate(() => document.fonts.ready); await P.waitForTimeout(700); const q = await width(); assert.equal(q.family, w.family); assert.ok(Math.abs(q.w - w.w) < .6, `${q.w} ${w.w}`); });
    await t.test('removing one puts the page back into a face of the house, and can be undone', async () => {
      const r = await P.evaluate(async () => { const { faces, type } = await import(new URL('js/ui/state.js', document.baseURI).href), { dropFace } = await import(new URL('js/ui/faces.js', document.baseURI).href); const f = faces.list.value.find(f => f.id === type.value.face), undo = await dropFace(f); await new Promise(r => setTimeout(r, 300)); const gone = faces.list.value.length, fam = getComputedStyle(document.querySelector('.page .k-p')).fontFamily; await undo(); await new Promise(r => setTimeout(r, 300)); return { gone, fam, id: f.id, back: faces.list.value.some(x => x.id === f.id) }; });
      assert.equal(r.gone, 2); assert.ok(!r.fam.includes(r.id), r.fam); assert.equal(r.back, true);
    });
    assert.deepEqual(a.log.filter(l => !/404/.test(l)), []);
  } finally { await a.close(); }
});
