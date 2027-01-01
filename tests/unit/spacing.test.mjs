/* Letters placed one by one with wrong widths: words must come out whole. The PDFs are made by tests/docs/make_spaced.py. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readAll } from '../tools/pdfnode.mjs';
import { analyse } from '../../js/import/pdf/index.js';
const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs'), ROOT = path.join(DOCS, '../..');
const want = /"""(No one[\s\S]*?)"""/.exec(fs.readFileSync(path.join(DOCS, 'make_spaced.py'), 'utf8'))[1].split('\n');

for (const [name, slips] of [['spaced', 1], ['spaced-marked', 0]]) test(`${name}: words and paragraphs are whole`, async () => {
  const { raws, fonts } = await readAll(path.join(DOCS, name + '.pdf')), b = analyse(raws, fonts, {}), text = b.blocks.map(x => x.h.replace(/<[^>]+>/g, ''));
  assert.deepEqual(text.slice(0, 3), ['To Edith and Margaret', 'Part One', 'Chapter One']); assert.equal(text.length, 15, 'paragraphs are not cut at line ends'); assert.equal(b.report.count.missing, 0);
  const all = text.slice(3).join(' ').split(' '), known = new Set(want.join(' ').split(' ')), wrong = all.filter(w => !known.has(w));
  assert.ok(wrong.length <= 2 * slips, wrong.join(' | '));
});
test('the shipped PDF.js carries the gaps exactly as tools/vendor.mjs writes them', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tools/vendor.mjs'), 'utf8'), made = fs.readFileSync(path.join(ROOT, 'vendor/pdf.worker.mjs'), 'utf8');
  const gaps = eval(/export const GAPS = (\[[\s\S]*?\n\]);/.exec(src)[1]); assert.equal(gaps.length, 7); for (const [, b] of gaps) assert.equal(made.split(b).length, 2, b);
});
