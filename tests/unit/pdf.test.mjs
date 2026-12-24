/* The extractor against documents whose true structure is known. Run: node --test 'tests/unit/*.test.mjs' */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs');
process.env.CORPUS = DOCS;
const { score } = await import('../tools/score.mjs');
const { readAll } = await import('../tools/pdfnode.mjs');
const { analyse } = await import('../../js/import/pdf/index.js');
const book = async name => { const { raws, fonts } = await readAll(path.join(DOCS, name + '.pdf')); return analyse(raws, fonts, {}); };

for (const [name, want] of Object.entries({
  litcrit: { words: 99.9, recall: 100, kinds: 100, notes: 10 },
  twocol: { words: 99.9, recall: 100, kinds: 100, notes: 4 },
  keats: { words: 99.9, recall: 97, kinds: 99, notes: 0 },
})) test(`${name}: words, blocks, kinds and notes survive`, async () => {
  const r = await score(name);
  assert.equal(r.missing, 0, 'every character is accounted for');
  assert.ok(r.words >= want.words, `words ${r.words}`);
  assert.ok(r.recall >= want.recall, `blocks ${r.recall}`);
  assert.ok(r.kinds >= want.kinds, `kinds ${r.kinds}`);
  if (want.notes) assert.match(r.notes, new RegExp(`${want.notes} linked`));
});

test('a Persian book reads right to left, joined into words', async () => {
  const b = await book('golestan');
  assert.equal(b.rtl, true); assert.equal(b.report.count.missing, 0);
  assert.match(b.blocks.map(x => x.h).join(' '), /منّت خدای را/);
});
test('a scanned page is shown as a picture and marked', async () => {
  const b = await book('scan-bad');
  assert.equal(b.blocks[0].t, 'page'); assert.deepEqual(b.report.pages[0], ['scan']); assert.equal(b.report.count.missing, 0);
});
test('every page of the original can be found in the text', async () => {
  const b = await book('keats');
  b.pages.forEach((p, i) => { assert.ok(b.blocks[p.b], `page ${i + 1}`); });
  for (let i = 1; i < b.pages.length; i++) assert.ok(b.pages[i].b >= b.pages[i - 1].b, `order at page ${i + 1}`);
});
