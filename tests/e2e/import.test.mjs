/* What the importers make of one document of every kind (tests/tools/samples.mjs): nothing may be lost, and what is lost
 * must be named. PDF has its own tests with known texts in tests/unit/pdf.test.mjs. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { browser } from '../tools/browser.mjs'; import { app } from '../tools/app.mjs'; import * as D from '../tools/samples.mjs';

test('every kind of text survives', async t => {
  const x = await browser(); await x.page.goto(x.site.url + 'tests/blank.html');
  const read = f => x.page.evaluate(async ([b, name]) => { const { readDocument } = await import('/js/import/index.js'); try { const m = await readDocument({ bytes: Uint8Array.from(atob(b), c => c.charCodeAt(0)), name }); return { meta: m.meta, report: m.report, notes: m.notes, toc: m.toc, pages: m.pages, blocks: m.blocks, aside: m.aside, rtl: m.rtl }; } catch (e) { return { code: e.code, message: e.message }; } }, [f.buffer.toString('base64'), f.name]);
  const kinds = m => m.blocks.map(b => b.k + (b.k === 'h' ? b.l : '') + (b.l && b.k === 'li' ? '+' : '')).join(' '), has = (m, k, h) => assert.ok(m.blocks.some(b => b.k === k && (b.h || '').includes(h)), `${k}: ${h}\n${m.blocks.filter(b => b.k === k).map(b => b.h).join('\n')}`);
  try {
    await t.test('EPUB', async () => {
      const m = await read(D.EPUB); assert.equal(kinds(m), 'h1 p p p epi cite h2 p quote quote verse li li li+ li+ cap table fig cap p hr pre h1 p p h1 p p h2 bib bib'); assert.equal(m.report.count.missing, 0); assert.equal(m.report.gone, 1);
      has(m, 'h', 'Forms of <i>emphasis</i>'); has(m, 'p', 'An <i>italic</i>, a <b>bold</b>, a <i>sloping</i> and a <span class="sc">Small</span> word, with H<sub>2</sub>O and x<sup>2</sup>, and a note<a class="nr" data-n="n1"></a>.<i class="pg" data-p="0"></i> Then page twelve begins.'); has(m, 'p', '<i class="lost" data-t="the lost map"></i>'); has(m, 'p', 'data-b="26"');
      has(m, 'verse', '<span class="ln">Tyger Tyger, burning bright,</span>\n<span class="ln">In the forests'); has(m, 'pre', 'let a = 1;\n  let b = 2;'); has(m, 'table', '<th>Name</th>'); has(m, 'bib', '<i>Mimesis</i>'); assert.equal(m.notes.n1.h, 'The note with a <i>title</i> in it.<br>And its second paragraph.'); assert.deepEqual(m.pages[0].n, '12'); assert.deepEqual(m.toc.map(e => [e.t, e.b]), [['Chapter 1', 0], ['Chapter 2', 22], ['Chapter 3', 25]]);
    });
    await t.test('Word', async () => { const m = await read(D.DOCX); assert.equal(kinds(m), 'h1 p p h1 p quote li li table p'); assert.equal(m.report.count.missing, 0); has(m, 'p', 'An <i>italic</i>, a <b>bold</b> and a <span class="sc">Small</span> word, with a note<a class="nr" data-n="n1"></a> and <a href="https://example.org/">a link</a>.'); assert.deepEqual(m.blocks.filter(b => b.k === 'li').map(b => b.m), ['i.', 'ii.']); assert.equal(m.notes.n1.h, 'See <i>Mimesis</i>, chapter one.'); has(m, 'p', 'stay out: kept.'); assert.deepEqual(m.aside.map(a => [a.s, a.why]), [['never', 'tracked deletion']]); });
    await t.test('web page', async () => { const m = await read(D.HTML); assert.equal(kinds(m), 'title by p p h1 quote p li li p li'); assert.equal(m.meta.author, 'Eleanor Whitcombe'); assert.equal(m.report.count.missing, 0); assert.equal(m.notes.n1.h, 'Abrams, <i>The Mirror and the Lamp</i>.'); assert.deepEqual(m.blocks.filter(b => b.k === 'li').map(b => b.m), ['3.', '4.', '1.']); assert.deepEqual(m.aside.map(a => a.why), ['navigation', 'footer']); assert.ok(!JSON.stringify(m.blocks).includes('taken over')); });
    await t.test('plain text, wrapped by hand', async () => { const m = await read(D.TXT); assert.equal(kinds(m), 'title h1 p p verse p hr h1 p'); assert.equal(m.report.wrapped, true); has(m, 'p', 'It was <i>never</i> sent, <i>not once</i>.'); assert.equal(m.blocks[6].sym, '* * *'); });
    await t.test('older encodings', async () => { const a = await read(D.LATIN); has(a, 'p', 'Die Bäume standen längs der Straße, und niemand hörte, daß die Glocke schlug. Das „Buch“ lag offen.'); assert.equal(a.meta.lang, 'de'); assert.equal(a.report.guessed, true); const b = await read(D.WIDE); has(b, 'p', 'Größe und Maß.'); has(b, 'p', 'Ночь, улица, фонарь, аптека.'); });
    await t.test('what cannot be read says why', async () => {
      const file = (name, bytes) => ({ name, buffer: Buffer.from(bytes) }), code = async f => (await read(f)).code; assert.equal(await code(file('nothing.txt', [])), 'empty'); assert.equal(await code(file('half.epub', D.EPUB.buffer.subarray(0, 900))), 'damaged'); assert.equal(await code(file('half.docx', D.DOCX.buffer.subarray(0, 700))), 'damaged'); assert.equal(await code(file('broken.pdf', '%PDF-1.7\nnothing of use')), 'damaged'); assert.equal(await code(file('song.mp3', [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0])), 'unsupported');
      const old = await read(file('old.doc', [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...Array(600).fill(0)])); assert.equal(old.code, 'unsupported'); assert.match(old.message, /docx|Word/);
    });
    assert.deepEqual(x.log.filter(l => !/404/.test(l)), []);
  } finally { await x.close(); }
});

test('a book that is opened too early opens by itself when it has been read', { timeout: 40000 }, async () => {
  const a = await app({ device: 'phone' }), P = a.page; try {
    await a.open(); await P.evaluate(async b64 => { const L = await import(new URL('js/store/library.js', document.baseURI).href), s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); L.importFiles([new File([u], 'early.pdf')]); for (;;) { const d = [...L.docs.value.values()].find(d => d.name === 'early.pdf' && d.state === 'importing'); if (d) { location.hash = 'book-' + d.id; return; } await new Promise(r => setTimeout(r, 5)); } }, fs.readFileSync(new URL('../docs/litcrit.pdf', import.meta.url)).toString('base64'));
    await P.getByText('still being read').waitFor(); await P.waitForSelector('.stage[data-ready="1"]'); assert.match(await P.locator('.bar-title strong').innerText(), /Sayer/); assert.deepEqual(a.log, []);
  } finally { await a.close(); }
});
