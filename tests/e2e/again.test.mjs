/* After an update, books that an older reader has read are read again by themselves, and nothing the reader did may suffer from it. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { app } from '../tools/app.mjs'; import { hand } from '../tools/hand.mjs'; import { fileURLToPath } from 'node:url';
const NOVEL = fileURLToPath(new URL('../docs/novel.pdf', import.meta.url)), HERE = 'the lighthouse wobbled', SAID = '“if Jacob doesn’t want to play”—what a horrid blot!';

/** Puts the book back into the state in which an older reader would have left it: other paragraphs, torn words, straight apostrophes, no title. */
const age = (h, id, more = {}) => h.use('store/library.js', async (L, { id, HERE, SAID, more }) => {
  const at = f => import(new URL('js/' + f, document.baseURI).href), { db } = await at('store/db.js'), M = await at('store/marks.js'), { Book } = await at('reader/book.js'), m = await db.get('books', id), worn = t => t.replace(/’/g, "'").replace(/\b(wobb|hor)(?=\w)/g, '$1 ').replace(/,/g, ' ,');
  m.blocks = [{ k: 'p', h: 'NOT FOR SALE' }, ...m.blocks.map(b => ({ ...b, h: (b.h || '').replace(/(<[^>]*>)|([^<]+)/g, (x, tag, t) => tag || worn(t)) }))]; m.made = 1; m.toc = m.toc.map(t => ({ ...t, b: t.b + 1 })); m.pages = m.pages.map(p => ({ ...p, b: p.b === null ? null : p.b + 1 })); await db.put('books', m);
  const B = new Book(m, L.docs.peek().get(id)), find = s => { const b = B.blocks.findIndex((x, i) => B.text(i).includes(worn(s))), o = B.text(b).indexOf(worn(s)); return [{ b, o }, { b, o: o + worn(s).length }]; }, [p] = find(HERE), [a, z] = find(SAID); for (const x of M.marksOf(id)) await M.dropMark(x.id);
  await M.addMark({ doc: id, kind: 'hl', a, z, ...B.context(a, z), c: 'saffron', n: 'a note' }); await M.addMark({ doc: id, kind: 'bm', a: p, at: B.abs(p), q: B.after(p), pre: '', post: '' });
  await L.patch(id, { parser: 1, title: 'NOT FOR SALE', author: undefined, cover: undefined, madeOf: 1, pos: p, at: B.abs(p), frac: B.abs(p) / B.chars, openedAt: Date.now(), peek: { l: [['p', 'NOT FOR SALE']], c: '', from: 'start' }, again: undefined, ...more }, { touch: false });
  return { q: B.slice(a, z), p: B.text(p.b).slice(p.o, p.o + 24) };
}, { id, HERE, SAID, more });
const look = (h, id) => h.use('store/library.js', async (L, id) => { const at = f => import(new URL('js/' + f, document.baseURI).href), { db } = await at('store/db.js'), M = await at('store/marks.js'), { Book } = await at('reader/book.js'), m = await db.get('books', id), d = L.docs.peek().get(id), B = new Book(m, d); return { d, made: m.made, here: B.text(d.pos.b).slice(d.pos.o), chars: B.chars, marks: M.marksOf(id).map(x => ({ ...x, now: x.z ? B.slice(x.a, x.z) : B.text(x.a.b).slice(x.a.o) })) }; }, id);
const settled = (d, now) => { assert.equal(d.title, 'Jacob’s Room'); assert.equal(d.author, 'Virginia Woolf'); assert.equal(d.cover.kind, 'front'); assert.equal(d.again, undefined); assert.equal(d.state, undefined); assert.equal(d.madeOf, now.made); };

test('a book that an older reader has read', async t => {
  const a = await app({ device: 'phone' }), h = await hand(a), P = a.page; await a.open(); await a.look({ ui: { hints: { reader: 1 } } }); const id = (await a.add([NOVEL]))['novel.pdf'], version = await h.use('import/index.js', m => m.PARSER.pdf);
  const fresh = async () => { await P.reload(); await P.waitForFunction(() => document.querySelector('.house, .reader')); }, renewed = async () => { const end = Date.now() + 25000; for (;;) { const s = await look(h, id); if (s.d.parser === version && !s.d.again) return s; if (Date.now() > end) throw new Error('not read again: ' + JSON.stringify(s.d)); await h.wait(150); } };
  try {
    await t.test('is read again on the first page of the app, and goes on at the same words', async () => {
      const was = await age(h, id); assert.match(was.p, /^the lighthouse wobb led/); assert.match(was.q, /doesn't .*hor rid/); await a.go('home'); await fresh(); await P.waitForSelector('.job'); assert.match(await P.textContent('.job'), /NOT FOR SALE.*Being read again with an improved reader/s); assert.equal(await P.evaluate(() => !!document.querySelector('.open-book')), true, 'the book stays usable meanwhile');
      const s = await renewed(); settled(s.d, s); assert.ok(s.here.startsWith(HERE), s.here.slice(0, 40)); assert.ok(Math.abs(s.d.frac - s.d.at / s.chars) < .001);
      const hl = s.marks.find(m => m.kind === 'hl'), bm = s.marks.find(m => m.kind === 'bm'); assert.equal(hl.q, SAID, 'the quotation is written as in the new text'); assert.equal(hl.now, SAID); assert.equal(hl.n, 'a note'); assert.ok(bm.q.startsWith(HERE)); assert.ok(bm.now.startsWith(HERE));
      assert.equal(await P.textContent('.open-book h2'), 'Jacob’s Room'); assert.match(await P.textContent('.open-book .ob-text'), /^the lighthouse wobbled/); await P.waitForFunction(() => /Jacob’s Room.*Read again with an improved reader/s.test(document.querySelector('.job')?.textContent || ''));
    });
    await t.test('is read again on the way when it is opened at once', async () => {
      await age(h, id); await a.go('book-' + id); await P.waitForFunction(() => /Reading this document again with an improved reader/.test(document.querySelector('.waiting')?.textContent || '')); await P.waitForSelector('.stage[data-ready="1"]', { timeout: 25000 }); await h.wait(500);
      const s = await look(h, id), n = await h.now(); settled(s.d, s); assert.ok((await h.text(n.b, n.o, n.o + 30)).startsWith(HERE) || Math.abs(n.at - s.d.at) < 90, `${n.at} ${s.d.at}`); assert.match(await P.evaluate(() => [...document.querySelectorAll('.stage .hl')].map(e => e.textContent).join('')), /doesn’t want to play/); assert.equal(await P.locator('.job').count(), 0);
    });
    await t.test('can be read again while it lies open', async () => {
      const was = await h.now(); await h.use('ui/reader.js', m => { window.done = m.reading.session.anew().then(() => 1); }); await h.wait(60); await P.evaluate(() => window.done); await P.waitForSelector('.stage[data-ready="1"]'); await h.wait(500); const n = await h.now(); assert.ok(Math.abs(n.at - was.at) < 90, `${was.at} → ${n.at}`); assert.equal((await look(h, id)).d.state, undefined);
    });
    await t.test('keeps its text when reading again was cut short too often, or fails', async () => {
      await a.go('home'); await age(h, id, { again: [version, 4] }); await fresh(); await h.wait(3200); let s = await look(h, id); assert.equal(s.d.parser, 1); await a.go('book-' + id); await P.waitForSelector('.stage[data-ready="1"]'); assert.match(await P.textContent('.stage'), /wobb led/);
      await a.go('home'); await h.wait(300); await age(h, id); await h.use('store/db.js', async ({ db }, id) => { const f = await db.get('files', id); await db.put('files', { ...f, data: new Blob(['%PDF-1.7 torn']) }); }, id); await fresh(); await h.wait(3500); s = await look(h, id); assert.equal(s.d.state, undefined); assert.equal(s.d.parser, 1); assert.ok(s.d.again[1] >= 1);
      assert.equal(await P.locator('.job.bad').count(), 0); await a.go('book-' + id); await P.waitForSelector('.stage[data-ready="1"]'); assert.match(await P.textContent('.stage'), /wobb led/);
    });
    assert.deepEqual(a.log.filter(l => /uncaught/.test(l)), []);
  } finally { await a.close(); }
});
