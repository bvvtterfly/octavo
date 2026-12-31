/* Page numbers of the printed original: nothing is invented, and nothing empty is ever shown. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { Book } from '../../js/reader/book.js'; import { rangeHtml, prepare } from '../../js/reader/blocks.js';
const book = (numbers, format = 'pdf') => { const b = new Book({ blocks: numbers.map((n, i) => ({ k: 'p', h: `<i class="pg" data-p="${i}"></i>Page ${i} has these words.` })), pages: numbers.map((n, i) => ({ n, b: i, o: 0 })), toc: [] }, { id: 'x', title: 'X', format }); prepare(b); return b; };
const shown = b => [...rangeHtml(b, 0, b.blocks.length).matchAll(/data-l="([^"]*)"/g)].map(m => m[1]);

test('a PDF without any number is counted from its first page', () => { const b = book([null, null, null]); assert.equal(b.counted, true); assert.deepEqual(shown(b), ['1', '2', '3']); assert.equal(b.findPage('2'), 1); assert.equal(b.address({ b: 2, o: 0 }).pg, '3'); });
test('a title page without a number stays without', () => { const b = book([null, null, '1', '2']); assert.equal(b.counted, false); assert.deepEqual(shown(b), ['', '', '1', '2']); assert.deepEqual([0, 1, 2].map(i => b.sheetName(i)), ['sheet 1', 'sheet 2', '1']); assert.equal(b.findPage('2'), 3); assert.equal(b.findPage('null'), -1); assert.equal(b.address({ b: 0, o: 0 }).pg, undefined); });
test('other formats show the numbers they have', () => { assert.deepEqual(shown(book(['vii', undefined, ''], 'epub')), ['vii', '', '']); });
