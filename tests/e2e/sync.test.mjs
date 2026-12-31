/* Two devices and one account; and a backup that travels to a third. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { DEVICES } from '../tools/app.mjs'; import { serve } from '../tools/serve.mjs'; import { account } from '../tools/account.mjs';
const { chromium } = createRequire('/opt/node-tools/')('playwright'), DOCS = fileURLToPath(new URL('../docs/', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
async function until(f, what, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error('waited in vain for: ' + what); await wait(120); } }

async function device(b, site, kind, acc) {
  const ctx = await b.newContext(DEVICES[kind]); if (acc) await acc.attach(ctx); const page = await ctx.newPage(), log = []; page.on('pageerror', e => log.push(String(e.stack || e))); page.on('console', m => { if (m.type() === 'error') log.push(m.text()); }); page.setDefaultTimeout(15000);
  const load = async () => { await page.goto(site.url); await page.waitForSelector('.house, .reader'); await page.evaluate(async () => { const m = await Promise.all(['store/library', 'store/marks', 'store/sync', 'store/sessions', 'store/db', 'store/backup', 'ui/state', 'store/prefs'].map(n => import(new URL(`js/${n}.js`, document.baseURI).href))); [window.L, window.M, window.Y, window.T, window.D, window.B, window.U, window.F] = m; }); }; await load();
  return { ctx, page, log, load, run: (f, a) => page.evaluate(f, a), add: async names => page.evaluate(async l => L.importFiles(l.map(([n, b]) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new File([u], n); })), names.map(n => [path.basename(n), fs.readFileSync(path.isAbsolute(n) ? n : DOCS + n).toString('base64')])) };
}

test('two devices share a library through the account', { timeout: 110000 }, async t => {
  const site = await serve(0), b = await chromium.launch(), acc = account(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'octavo-')); let A, C;
  try {
    A = await device(b, site, 'desktop', acc); await until(() => A.run(() => Y.account.value.state === 'on'), 'the first device to reach the account');
    const text = path.join(tmp, 'letters.txt'); fs.writeFileSync(text, 'LETTERS\n\n' + 'It was a letter of no importance, and yet I kept it for years in the drawer. '.repeat(40) + '\n\nThe second paragraph is shorter, but it ends the text.\n');
    const [pdf, txt] = await A.add(['litcrit.pdf', text]);
    await t.test('documents, notes, places and collections reach the second device', async () => {
      await A.run(async id => { const c = await U.cols.put({ name: 'Romantics' }); await L.patch(id, { cols: [c.id], tags: ['thesis'], fav: 1 }); const m = await L.model(id), i = m.blocks.findIndex((x, k) => x.k === 'p' && k > 10); await M.addMark({ doc: id, kind: 'hl', a: { b: i, o: 0 }, z: { b: i, o: 9 }, at: 50, q: 'something', pre: '', post: '', c: 'lapis', n: 'why?' }); await L.setPlace(id, { b: i, o: 3, at: 55, frac: .3 }); await T.logReading(id, 600, 2000); U.type.set({ size: 21 }); await F.flushPrefs(); Y.mirror.push(); }, pdf);
      await until(() => A.run(() => Y.unkept.value.length === 0 && !Y.carrying.value && Y.waiting.value === 0), 'the files to be carried over'); await A.run(() => Y.mirror.push());
      assert.ok([...acc.blobs.values()].some(x => x.type === 'application/pdf') && [...acc.blobs.values()].some(x => x.type === 'application/json'), 'a PDF as it is, a text inside JSON'); assert.ok([...acc.docs.keys()].every(p => p.startsWith('data/users/u_reader/')), 'only the private part of the store is used');
      C = await device(b, site, 'phone', acc); await until(() => C.run(() => L.shelfDocs.value.length === 2 && M.live.value.length === 1 && U.cols.list.value.length === 1 && U.type.value.size !== 17.5 && T.totals.value.secs > 0), 'the library on the phone');
      const r = await C.run(async id => { const d = L.doc(id); return { t: d.title, s: d.state, cols: U.cols.list.value.map(c => c.name), in: d.cols.length, tags: d.tags, fav: !!d.fav, frac: d.frac, n: M.live.value[0].n, secs: T.totals.value.secs, size: U.type.value.size }; }, pdf);
      assert.equal(r.s, 'away'); assert.deepEqual([r.cols, r.in, r.tags, r.fav, r.frac, r.n], [['Romantics'], 1, ['thesis'], true, .3, 'why?']); assert.equal(r.size, 21, 'the look of the first device is the first suggestion on the second');
    });
    await t.test('a document is fetched when it is opened, and opens at its place', async () => {
      await C.run(id => U.openBook(id), pdf); await C.page.waitForSelector('.stage[data-ready="1"]'); const r = await C.run(async id => ({ s: L.doc(id).state, pos: L.doc(id).pos, f: !!(await D.db.get('files', id)), marks: document.querySelectorAll('.chunk .hl').length }), pdf); assert.equal(r.s, undefined); assert.equal(r.f, true); assert.ok(r.marks > 0, 'the highlight is on the page');
      await C.run(() => U.go('home')); const w = await C.run(async id => { await L.fetchDocument(id); return (await L.model(id)).blocks.map(b => b.h).join(' ').includes('of no importance'); }, txt); assert.equal(w, true, 'what travelled inside JSON comes out whole');
    });
    await t.test('a page left inside a book opens it on a device that knows nothing yet', async () => {
      const ctx = await b.newContext(DEVICES.phone); await acc.attach(ctx); const p = await ctx.newPage(); p.setDefaultTimeout(15000); await p.goto(site.url + '#book-' + pdf); await p.waitForSelector('.stage[data-ready="1"]'); assert.match(await p.locator('.bar-title strong').innerText(), /Sayer/);
      await p.evaluate(() => { location.hash = 'book-nosuchbook'; }); await p.getByRole('heading', { name: 'Not in the library' }).waitFor(); await ctx.close();
      const slow = await b.newContext(DEVICES.phone); await acc.attach(slow); await slow.addInitScript(() => { const use = window.claude.use; window.claude = { use: async n => { await new Promise(r => setTimeout(r, 1500)); return use(n); } }; }); const q = await slow.newPage(); q.setDefaultTimeout(15000); await q.goto(site.url + '#book-' + pdf); await q.getByText('Looking for it in your account').waitFor(); assert.equal(await q.getByRole('heading').count(), 0); await q.waitForSelector('.stage[data-ready="1"]'); await slow.close();
    });
    await t.test('changes go both ways, and the later one stays', async () => {
      await C.run(async () => { const m = M.live.value[0]; await M.editMark(m.id, { n: 'because' }); Y.mirror.push(); }); await until(() => A.run(() => M.live.value[0].n === 'because'), 'the note to come back');
      await A.run(async id => { await L.patch(id, { title: 'Of Poetry' }); Y.mirror.push(); }, pdf); await until(() => C.run(id => L.doc(id).title === 'Of Poetry', pdf), 'the new title');
      await C.run(async () => { await M.dropMark(M.live.value[0].id); Y.mirror.push(); }); await until(() => A.run(() => M.live.value.length === 0), 'the removed note to go');
      await C.run(() => { U.type.set({ size: 17 }); F.flushPrefs(); }); await wait(3200); assert.equal(await A.run(() => U.type.value.size), 21, 'a phone and a computer keep their own size of type');
    });
    await t.test('nothing is passed back and forth without a reason', async () => { await wait(2500); const n = acc.writes.length; await wait(4000); assert.deepEqual(acc.writes.slice(n), []); });
    await t.test('while the account does not answer, work goes on and is carried over later', async () => {
      acc.fail = 'unavailable'; await A.run(async id => { await L.patch(id, { tags: ['late'] }); Y.mirror.push(); }, pdf); await until(() => A.run(() => Y.account.value.state === 'late'), 'the state to be told'); acc.fail = null; await until(() => C.run(id => (L.doc(id).tags || [])[0] === 'late', pdf), 'the change to arrive after all'); assert.equal(await A.run(() => Y.account.value.state), 'on');
    });
    await t.test('the same file added on both sides becomes one document', async () => {
      const E = await device(b, site, 'tablet'); const [own] = await E.add(['litcrit.pdf']); await E.run(async id => { await L.patch(id, { addedAt: Date.now() + 5000 }); await M.addMark({ doc: id, kind: 'hl', a: { b: 12, o: 0 }, z: { b: 12, o: 5 }, at: 60, q: 'x', c: 'madder' }); }, own); const state = await E.ctx.storageState({ indexedDB: true }); await E.ctx.close();
      const ctx = await b.newContext({ ...DEVICES.tablet, storageState: state }); await ctx.close();
      const G = await device(b, site, 'tablet', acc); await until(() => G.run(() => L.shelfDocs.value.length === 2), 'the library on the tablet'); const twin = await G.run(async id => { const d = L.doc(id), rec = { ...d, id: 'twin00000000', addedAt: Date.now() + 9e6, state: undefined, file: undefined, pics: undefined }; await D.db.put('docs', rec); await D.db.put('files', { id: rec.id, name: d.name, type: '', size: 3, data: new Blob(['abc']) }); await M.addMark({ doc: rec.id, kind: 'hl', a: { b: 12, o: 0 }, z: { b: 12, o: 5 }, at: 60, q: 'x', c: 'madder' }); return rec.id; }, pdf); await G.load();
      await until(() => G.run(([a, z]) => (L.doc(z) || {}).into === a && M.marksOf(a).length === 1, [pdf, twin]), 'the two records to be joined'); await until(() => A.run(id => M.marksOf(id).length === 1, pdf), 'its note on the other device'); assert.equal(await G.run(() => L.shelfDocs.value.length), 2); await G.ctx.close();
    });
    await t.test('what is removed for good leaves the account and the other device', async () => {
      const files = acc.blobs.size; await A.run(async id => { await L.remove(id); await L.purge(id); Y.mirror.push(); }, txt); await until(() => C.run(id => L.doc(id).purged, txt), 'the removal'); await until(() => acc.blobs.size < files, 'its file to be thrown away'); assert.equal(await C.run(async id => !!(await D.db.get('files', id)), txt), false);
    });
    await t.test('a full file store is said, not hidden', async () => { acc.room = 10; await A.add(['twocol.pdf']); await until(() => A.run(() => Y.account.value.files === 'full'), 'the message'); assert.equal(await A.run(() => Y.unkept.value.length), 1); acc.room = 1e9; await A.run(() => Y.mirror.files()); await until(() => A.run(() => Y.unkept.value.length === 0), 'the file after room was made'); });
    assert.deepEqual([...A.log, ...C.log].filter(l => !/404|not reached/.test(l)), []);
  } finally { await b.close(); site.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a backup holds everything and adds itself to another library', { timeout: 90000 }, async () => {
  const site = await serve(0), b = await chromium.launch(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'octavo-'));
  try {
    const A = await device(b, site, 'desktop'), [pdf, two] = await A.add(['litcrit.pdf', 'twocol.pdf']);
    await A.run(async id => { const c = await U.cols.put({ name: 'Kept' }); await L.patch(id, { cols: [c.id], title: 'My title', edited: { title: true } }); await M.addMark({ doc: id, kind: 'hl', a: { b: 12, o: 0 }, z: { b: 12, o: 5 }, at: 60, q: 'x', c: 'madder', n: 'Ein Wort: ساده' }); await L.setPlace(id, { b: 14, o: 0, at: 80, frac: .4 }); await T.logReading(id, 300, 900); await D.db.put('kv', { k: 'pw:' + id, v: 'xq-geheim-77', local: true, t: 1 }); }, pdf);
    const file = path.join(tmp, 'b.zip'), zip = async (o, to) => fs.writeFileSync(to, Buffer.from(await A.run(async o => { const x = await B.makeBackup(o); return [...new Uint8Array(await x.blob.arrayBuffer())]; }, o))); await zip({}, file); const small = path.join(tmp, 'small.zip'); await zip({ files: false }, small);
    assert.ok(!fs.readFileSync(small).includes('xq-geheim-77') && fs.statSync(small).size < 200000); const { execFileSync } = await import('node:child_process'); const names = execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("\\n".join(z.namelist())); print(z.read("octavo.json").decode().count("xq-geheim-77"))', file]).toString(); assert.match(names, /documents\/My title \(\w{5}\)\.pdf/); assert.match(names, /\n0\n$/);
    const give = (d, f) => d.run(async s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); const o = await B.openBackup(new Blob([u])); const r = await B.restoreBackup(o); await F.loadPrefs(); await L.loadLibrary(); await M.loadMarks(); await T.loadSessions(); return { r, n: o.docs, notes: o.notes }; }, fs.readFileSync(f).toString('base64'));
    const C = await device(b, site, 'phone'), r = await give(C, file); assert.deepEqual(r, { r: { added: 2, back: 0, notes: 1, without: 0 }, n: 2, notes: 1 });
    const s = await C.run(async id => { const m = await L.model(id), d = L.doc(id); return { title: d.title, words: d.words, blocks: m.blocks.length > 30, frac: d.frac, col: U.cols.list.value.map(c => c.name), n: M.live.value[0].n, secs: T.totals.value.secs, cover: !!(await L.picture(id, 'front')) }; }, pdf); assert.deepEqual({ ...s, words: 0 }, { title: 'My title', words: 0, blocks: true, frac: .4, col: ['Kept'], n: 'Ein Wort: ساده', secs: 300, cover: true }); assert.ok(s.words > 1000);
    assert.deepEqual((await give(C, file)).r, { added: 0, back: 0, notes: 0, without: 0 }, 'a second time it changes nothing');
    await C.run(async ([a, z]) => { await L.patch(a, { title: 'Newer' }); await M.dropMark(M.live.value[0].id); await L.remove(z); await L.purge(z); }, [pdf, two]); assert.deepEqual((await give(C, file)).r, { added: 0, back: 1, notes: 1, without: 0 }); assert.equal(await C.run(id => L.doc(id).title, pdf), 'Newer', 'what is newer here stays'); assert.ok(await C.run(async id => (await L.model(id)).blocks.length, two) > 20);
    const E = await device(b, site, 'phone'); assert.equal((await give(E, small)).r.without, 2); assert.equal(await E.run(id => L.doc(id).state, pdf), 'away'); await E.run(id => U.openBook(id), pdf); await E.page.waitForSelector('.waiting-card h1'); assert.match(await E.page.textContent('.waiting-card'), /not on this device/); const [again] = await E.add(['litcrit.pdf']); assert.equal(again, pdf); assert.equal(await E.run(id => [L.doc(id).title, L.doc(id).state || 'ready', M.marksOf(id).length].join(), pdf), 'My title,ready,1');
    assert.deepEqual([...A.log, ...C.log, ...E.log].filter(l => !/not on this device|absent/.test(l)), []);
  } finally { await b.close(); site.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
