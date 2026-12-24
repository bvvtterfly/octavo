/* The library's memory: nothing imported or written may be lost by reloads, crashes, second tabs or a second import. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { browser } from '../tools/browser.mjs'; import { fileURLToPath } from 'node:url';
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

const boot = page => page.evaluate(async () => {
  const [d, p, l, m, s] = await Promise.all(['db', 'prefs', 'library', 'marks', 'sessions'].map(n => import(`/js/store/${n}.js`)));
  const durable = await d.openStorage(); await p.loadPrefs(); await m.loadMarks(); await s.loadSessions(); await l.loadLibrary(); Object.assign(window, { D: d, P: p, L: l, M: m, S: s }); return durable;
});
const bring = (page, f) => page.evaluate(async f => { const b = await (await fetch('/corpus/' + f)).blob(); return (await L.importFiles([new File([b], f)]))[0]; }, f);

test('the library keeps what it is given', async t => {
  const x = await browser({ corpus: DOCS }), { page } = x; await page.goto(x.site.url + 'tests/blank.html');
  try {
    assert.equal(await boot(page), true); let id;
    await t.test('import, and recognise the same file again', async () => {
      id = await bring(page, 'litcrit.pdf'); assert.ok(id); assert.equal(await bring(page, 'litcrit.pdf'), id);
      const d = await page.evaluate(id => L.doc(id), id); assert.equal(d.format, 'pdf'); assert.equal(d.state, undefined); assert.ok(d.words > 1000 && d.pages > 1); assert.equal(await page.evaluate(() => L.shelfDocs.value.length), 1);
      assert.equal(await page.evaluate(() => L.jobs.value.at(-1).stage), 'known');
    });
    await t.test('marks, place, settings and time survive a reload', async () => {
      await page.evaluate(async id => { const s = P.setting('type', { size: 19, face: 'garamond' }, { early: true }); s.set({ size: 23 }); await P.shelf('col').put({ name: 'Essays' }); await M.addMark({ doc: id, kind: 'hl', a: { b: 6, o: 0 }, z: { b: 6, o: 12 }, at: 100, q: 'x', c: 'lapis', n: 'why?' }); await L.setPlace(id, { b: 9, o: 4, at: 900, frac: .2 }); await S.logReading(id, 90, 300); await S.logReading(id, 30, 100); await new Promise(r => setTimeout(r, 400)); }, id);
      await page.reload(); await boot(page);
      const r = await page.evaluate(id => ({ size: P.setting('type', { size: 19, face: 'garamond' }, { early: true }).value, cols: (() => { const s = P.shelf('col'); return P.loadPrefs().then(() => s.list.value.map(c => c.name)); })(), m: M.highlightsOf(id), d: L.doc(id), s: S.totals.value }), id);
      r.cols = await page.evaluate(() => P.shelf('col').list.value.map(c => c.name));
      assert.deepEqual(r.size, { size: 23, face: 'garamond' }); assert.deepEqual(r.cols, ['Essays']); assert.equal(r.m.length, 1); assert.equal(r.m[0].n, 'why?'); assert.deepEqual(r.d.pos, { b: 9, o: 4 }); assert.deepEqual(r.s, { secs: 120, words: 400 });
    });
    await t.test('the journalled place wins over an older saved one', async () => {
      await page.evaluate(id => L.journalPlace(id, { b: 20, o: 1, at: 2222, frac: .5 }), id); await page.reload(); await boot(page);
      assert.deepEqual(await page.evaluate(id => L.doc(id).pos, id), { b: 20, o: 1 });
    });
    await t.test('deleting can be undone; after that everything goes', async () => {
      await page.evaluate(id => L.remove(id), id); assert.equal(await page.evaluate(() => L.shelfDocs.value.length), 0); await page.evaluate(id => L.restore(id), id); assert.equal(await page.evaluate(() => L.shelfDocs.value.length), 1); assert.equal(await page.evaluate(id => M.highlightsOf(id).length, id), 1);
      assert.equal(await bring(page, 'litcrit.pdf'), id);
    });
    await t.test('an interrupted import is taken up again', async () => {
      const k = await page.evaluate(async () => { const b = new Uint8Array(await (await fetch('/corpus/twocol.pdf')).arrayBuffer()), id = 'cutoff'; await D.db.write({ files: [{ id, name: 'twocol.pdf', type: 'application/pdf', size: b.length, data: new Blob([b], { type: 'application/pdf' }) }], docs: [{ id, hash: 'h', format: 'pdf', name: 'twocol.pdf', title: 'twocol', addedAt: 1, t: 1, state: 'importing', tries: 1, cols: [] }] }); return id; });
      await page.reload(); await boot(page); await page.waitForFunction(k => L.doc(k) && !L.doc(k).state, k, { timeout: 30000 }); assert.ok((await page.evaluate(async k => (await L.model(k)).blocks.length, k)) > 20);
    });
    await t.test('a missing or damaged text is read again from the original', async () => { await page.evaluate(id => D.db.del('books', id), id); assert.ok((await page.evaluate(async id => (await L.model(id)).blocks.length, id)) > 20); });
    await t.test('marks find their words after the text has changed', async () => {
      const r = await page.evaluate(async id => { const { Book } = await import('/js/reader/book.js'); const m = await L.model(id), b = new Book(m, L.doc(id)); const i = m.blocks.findIndex((x, k) => x.k === 'p' && b.len(k) > 200 && k > 10), c = b.context({ b: i, o: 20 }, { b: i, o: 90 }), k = await M.addMark({ doc: id, kind: 'hl', a: { b: i, o: 20 }, z: { b: i, o: 90 }, ...c, c: 'saffron' }); const n = new Book({ ...m, blocks: [{ k: 'p', h: 'A new first paragraph.' }, ...m.blocks] }, L.doc(id)); const lost = await M.reanchor(id, n); const now = M.marks.value.get(k.id); return { i, lost, a: now.a, same: n.slice(now.a, now.z) === c.q }; }, id);
      assert.equal(r.same, true); assert.deepEqual(r.a, { b: r.i + 1, o: 20 });
    });
    await t.test('two tabs agree', async () => {
      const two = await x.ctx.newPage(); await two.goto(x.site.url + 'tests/blank.html'); await boot(two); await two.evaluate(id => L.patch(id, { fav: true }), id); await page.waitForFunction(id => L.doc(id).fav, id, { timeout: 3000 }); await two.close();
    });
    await t.test('unreadable files say why', async () => {
      const r = await page.evaluate(async () => { await L.importFiles([new File([new Uint8Array(0)], 'empty.pdf'), new File([new TextEncoder().encode('%PDF-1.7 broken')], 'broken.pdf'), new File([new TextEncoder().encode('{\\rtf1 hello}')], 'old.rtf')]); return L.jobs.value.slice(-3).map(j => [j.stage, j.code, j.error]); });
      for (const j of r) { assert.equal(j[0], 'failed'); assert.ok(j[2].length > 12); }
    });
    await t.test('purging leaves only a stub', async () => { const n = await page.evaluate(async id => { await L.purge(id); return [await D.db.get('files', id), await D.db.get('books', id), (await D.db.of('marks', id)).length, L.doc(id).purged, (await D.db.of('res', id)).length]; }, id); assert.deepEqual(n, [undefined, undefined, 0, true, 0]); });
    await t.test('without storage it still works, and says so', async () => {
      const c = await x.b.newContext(), q = await c.newPage(); await q.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new DOMException('refused', 'SecurityError'); } } }); }); await q.goto(x.site.url + 'tests/blank.html');
      assert.equal(await boot(q), false); assert.ok(await bring(q, 'keats.pdf')); assert.equal(await q.evaluate(() => D.db.volatile), true); await c.close();
    });
    const bad = x.log.filter(l => !/ImportError|InvalidPDF|structure|404/.test(l)); assert.deepEqual(bad, []);
  } finally { await x.close(); }
});
