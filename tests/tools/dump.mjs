/* node dump.mjs file.pdf [from] [to] — prints the extracted book, block by block */
import { readAll, pdfjs } from './pdfnode.mjs';
import { analyse } from '../../js/import/pdf/index.js';
const [f, a, b] = process.argv.slice(2);
const t0 = Date.now(), { raws, fonts, doc } = await readAll(f); const t1 = Date.now();
const book = analyse(raws, fonts, {}); const t2 = Date.now();
console.log(f.split('/').pop(), raws.length, 'pages; read', t1 - t0, 'ms; analyse', t2 - t1, 'ms; title:', book.title, '| by', book.byline);
console.log(JSON.stringify(book.report));
const from = +(a || 1) - 1, to = +(b || 1e9) - 1;
for (const [i, x] of book.blocks.entries()) { const p = x.s ? x.s[0] : null; if (p !== null && (p < from || p > to)) continue; if (p === null && (a)) continue;
  console.log(`${i} [${x.k}${x.l !== undefined ? x.l : ''}${x.t ? ':' + x.t : ''}${x.a ? ' ' + x.a : ''}${x.m ? ' «' + x.m + '»' : ''}] ${(x.h || x.alt || x.sym || '').replace(/\n/g, ' ⏎ ').slice(0, +process.env.W || 300)}`); }
if (process.env.NOTES) for (const [id, n] of Object.entries(book.notes)) console.log(id, n.n, n.loose ? 'LOOSE' : '', n.b ?? '', n.h.slice(0, 160));
if (process.env.TOC) for (const t of book.toc) console.log('  '.repeat(t.l) + t.t + ' → ' + t.b);
