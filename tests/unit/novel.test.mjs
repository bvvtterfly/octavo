/* A novel as converters leave it: see tests/docs/make_novel.py, which makes the PDF and says what should come out of it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readAll } from '../tools/pdfnode.mjs';
import { analyse } from '../../js/import/pdf/index.js';
import { mendHyphens, mendQuotes, Vocabulary } from '../../js/import/pdf/words.js';
import { noTitle } from '../../js/import/pdf/front.js';
import { divisionOf, labelOf } from '../../js/import/divisions.js';
import { Book } from '../../js/reader/book.js';
import { prepare, rangeHtml } from '../../js/reader/blocks.js';
import { fromName } from '../../js/import/index.js';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs'), truth = JSON.parse(fs.readFileSync(path.join(DOCS, 'novel.truth.json'), 'utf8'));
const { raws, fonts } = await readAll(path.join(DOCS, 'novel.pdf')), copy = structuredClone({ raws, fonts }), model = analyse(raws, fonts, { name: 'Woolf-Virginia-Jacobs-Room-1922.pdf' });
const plain = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), text = model.blocks.map(b => plain(b.h)), at = s => text.indexOf(s);

test('every paragraph comes out whole, letter for letter', () => {
  const want = truth.chapters.flatMap((c, i) => [...(truth.parts[i + 1] ? [truth.parts[i + 1]] : []), c.t, ...c.p]); assert.deepEqual(text.slice(at('Part One')), want);
  assert.equal(model.report.count.missing, 0); assert.deepEqual(model.report.pages, {}, 'no false alarm because of fonts that hold nothing but commas'); assert.equal(model.report.hyphens, truth.cut.length);
});
test('title and author come from the title page, not from the half-title or a stamp', () => {
  assert.equal(model.title, truth.title); assert.equal(model.byline, truth.author); const t = model.blocks.findIndex(b => b.k === 'title'); assert.equal(text[t], truth.title); assert.equal(model.blocks[t].leaf, 1); assert.match(text[t + 1], /^A novel by/);
  const other = analyse(...Object.values(structuredClone(copy)), { name: 'scan 12.pdf' }); assert.equal(other.title, truth.title, 'without help from the name of the file'); assert.equal(other.byline, truth.author); assert.equal(other.blocks.findIndex(b => b.k === 'title'), t);
});
test('notices of whoever made the file are set aside and listed', () => {
  assert.ok(!/example\.com|NOT FOR SALE/.test(text.join(' '))); const l = model.aside.filter(a => a.why === 'maker'); assert.equal(l.length, 5); assert.equal(model.blocks[0].why, 'plate'); assert.equal(model.blocks[0].bare, 1, 'the cover is drawn without the address on it');
});
test('dedication and place stand by themselves', () => { for (const s of ['To Edith and Margaret', 'Cornwall, late 1910s']) { const b = model.blocks[at(s)]; assert.equal(b.k, 'epi', s); assert.equal(b.far, 1, s); } assert.equal(model.blocks[at(truth.blurb[1])].k, 'p'); });
test('parts hold chapters, and each chapter opens alike', () => {
  assert.deepEqual(model.toc.map(t => [t.l, t.t]), truth.chapters.flatMap((c, i) => [...(truth.parts[i + 1] ? [[1, truth.parts[i + 1]]] : []), [2, c.t]]));
  const book = new Book(model, { id: 'x', title: model.title, format: 'pdf' }), one = at('Chapter One'), two = at('Chapter Two'), ten = at('Part Two'), cls = (html, i) => new RegExp(`class="([^"]*)" data-i="${i}"`).exec(html)[1].split(' ');
  prepare(book); const html = rangeHtml(book, 0, model.blocks.length); for (const i of [one - 1, two, ten]) assert.ok(cls(html, i).includes('open'), text[i]); assert.ok(!cls(html, one).includes('open'));
  assert.ok(cls(html, one - 1).includes('has-sub')); assert.ok(cls(html, one).includes('sub')); for (const i of [one, two, ten + 1]) { assert.ok(cls(html, i).includes('l1'), text[i]); assert.ok(cls(html, i + 1).includes('drops') || !/^\p{Lu}/u.test(text[i + 1].replace(/^\W+/, '')), text[i + 1]); }
});
test('divisions are known by name in several languages', () => {
  for (const [t, d] of [['Part One', 1], ['BOOK III', 1], ['Chapter 12: The Return', 2], ['Chapter Twenty-Three', 2], ['Kapitel 4', 2], ['فصل اول', 2], ['Act II', 3], ['Parting', 0], ['Chapters', 0], ['Book reviews', 0]]) assert.equal(divisionOf(t), d, t);
  assert.equal(labelOf('CHAPTER 12 · The Return   145'), 'chapter 12'); assert.equal(labelOf('A chapter of accidents'), null);
});
test('hyphens go only where a file gives itself away', () => {
  const v = () => { const w = new Vocabulary(); w.learn('earlier earlier company company exchange exchange newspapers newspapers news papers changes ex-changes long-legged recover recover cover'); return w; }, mend = s => { const r = [{ s }]; return [mendHyphens(r, v()), r[0].s]; };
  assert.deepEqual(mend('earl-ier and com-pany'), [0, 'earl-ier and com-pany']); assert.deepEqual(mend('earl-ier, com-pany, earl-ier: news-papers, long-legged, re-cover'), [4, 'earlier, company, earlier: newspapers, long-legged, re-cover']);
});
test('straight apostrophes follow curved quotation marks', () => {
  const p = s => ({ runs: [{ s, f: 0 }] }), curved = Array.from({ length: 7 }, () => p('“Yes,” she said.')), one = s => { const l = [...curved, p(s)]; mendQuotes(l, 64); return l.at(-1).runs[0].s; };
  for (const [a, b] of [["I'm sure", 'I’m sure'], ["she said: 'I'll come.' ”", 'she said: ‘I’ll come.’\u202f”'], ["the boys' room", 'the boys’ room'], ["the '90s", 'the ’90s'], ["get 'em", 'get ’em'], ["5'10 tall", "5'10 tall"], ["f'(x)", "f'(x)"], ["rock 'n' roll", 'rock ’n’ roll'], ["ג'ורג'", "ג'ורג'"]]) assert.equal(one(a), b);
  const l = [p("It's \"straight\" throughout")]; assert.equal(mendQuotes(l, 64), 0); const two = [...curved, { runs: [{ s: 'the', f: 0 }, { s: "boys'", f: 2, sp: true }, { s: "'rubbish'", f: 0, sp: true }] }]; mendQuotes(two, 64); assert.deepEqual(two.at(-1).runs.map(r => r.s), ['the', 'boys’', '‘rubbish’']);
});
test('a name that is none, and a name taken from the file', () => {
  for (const t of ['NOT FOR SALE', 'Microsoft Word - draft3.doc', 'www.example.com', 'untitled-2', 'Uncorrected Proof']) assert.ok(noTitle(t), t); for (const t of ['Draft of a Letter', 'The Untitled Space', 'Sale of the Century']) assert.ok(!noTitle(t), t);
  assert.equal(fromName('Woolf-Virginia-Jacobs-Room-1922.pdf'), 'Woolf Virginia Jacobs Room 1922'); assert.equal(fromName('well-known.pdf'), 'well-known'); assert.equal(fromName('A well-known-to-all case.pdf'), 'A well-known-to-all case'); assert.equal(fromName('my_notes_2.txt'), 'my notes 2');
});
