/* Scores the extraction against documents whose true structure is known.
 * node score.mjs name [name…]   (corpus directory in $CORPUS) */
import fs from 'node:fs';
import path from 'node:path';
import { readAll } from './pdfnode.mjs';
import { analyse } from '../../js/import/pdf/index.js';

const DIR = process.env.CORPUS || new URL('../docs', import.meta.url).pathname;
export const plain = h => h.replace(/<sup>.*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const words = s => (s.normalize('NFKC').replace(/[’‘]/g, "'").match(/[\p{L}\p{M}\p{N}']+(?:-[\p{L}\p{N}']+)*/gu) || []).map(w => w.toLowerCase());

/** Myers diff: returns pairs of equal indices. */
function align(a, b) {
  const N = a.length, M = b.length; let pre = 0; while (pre < N && pre < M && a[pre] === b[pre]) pre++;
  const max = Math.min(N + M, 24000), V = new Int32Array(2 * max + 2), trace = []; let D = -1;
  const off = max; V[off + 1] = 0;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k;
      while (x < N && y < M && a[x] === b[y]) { x++; y++; }
      V[off + k] = x; if (x >= N && y >= M) { D = d; break outer; }
    }
    if (d > 6000) break;
  }
  if (D < 0) return null;
  const pairs = []; let x = N, y = M;
  for (let d = D; d >= 0; d--) {
    const v = trace[d], at = k => v[k + d + 1], k = x - y, pk = d === 0 ? null : (k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1);
    const px = d === 0 ? 0 : at(pk), py = d === 0 ? 0 : px - pk;
    while (x > px && y > py && x > 0 && y > 0 && a[x - 1] === b[y - 1]) { pairs.push([--x, --y]); }
    if (d === 0) break; x = px; y = py;
  }
  return { pairs: pairs.reverse(), D };
}

const MAP = { title: ['title'], h: ['h', 'title'], p: ['p', 'by', 'cite'], quote: ['quote', 'epi'], epigraph: ['epi', 'quote', 'cite'], verse: ['verse'], cite: ['cite', 'epi', 'p'], hr: ['hr'], bib: ['bib'], abstract: ['p', 'quote'] };
export async function score(name) {
  const t0 = Date.now(), { raws, fonts } = await readAll(path.join(DIR, name + '.pdf')), t1 = Date.now(), book = analyse(raws, fonts, {}), t2 = Date.now();
  const truth = JSON.parse(fs.readFileSync(path.join(DIR, name + '.truth.json'), 'utf8')).blocks;
  const A = [], As = [], B = [], Bs = [];
  truth.forEach((b, i) => { const w = words(b.text); if (w.length) { As.push({ at: A.length, i, k: b.k, n: w.length }); A.push(...w); } });
  book.blocks.forEach((b, i) => { if (b.k === 'fig' || b.k === 'cap' || b.k === 'toc') return; const w = words(plain(b.h).replace(b.k === 'bib' ? /^\s*\[\d+\]\s*/ : /^$/, '')); if (w.length) { Bs.push({ at: B.length, i, k: b.k, n: w.length }); B.push(...w); } });
  const al = align(A, B), out = { name, ms: [t1 - t0, t2 - t1], missing: book.report.count.missing };
  if (!al) return { ...out, failed: 'texts differ too much' };
  const a2b = new Map(al.pairs), b2a = new Map(al.pairs.map(([x, y]) => [y, x]));
  out.words = +(100 * al.pairs.length / A.length).toFixed(2); out.extra = B.length - al.pairs.length;
  const bStart = new Map(Bs.map(b => [b.at, b])), aStart = new Set(As.map(a => a.at));
  let hit = 0, kind = 0; const wrong = [], miss = [], conf = {};
  for (const a of As) { const y = a2b.get(a.at), b = y !== undefined && bStart.get(y); if (b) { hit++; const ok = (MAP[a.k] || [a.k]).includes(b.k); if (ok) kind++; else { conf[a.k + '→' + b.k] = (conf[a.k + '→' + b.k] || 0) + 1; wrong.push(`${a.k}→${b.k} #${b.i}: ${truth[a.i].text.slice(0, 60)}`); } } else miss.push(`${a.k} not a block start: ${truth[a.i].text.slice(0, 60)}`); }
  const extra = Bs.filter(b => { const x = b2a.get(b.at); return x === undefined || !aStart.has(x); });
  out.recall = +(100 * hit / As.length).toFixed(1); out.precision = +(100 * (Bs.length - extra.length) / Bs.length).toFixed(1); out.kinds = +(100 * kind / Math.max(1, hit)).toFixed(1); out.conf = conf;
  // verse lines
  let vl = 0, vh = 0; for (const a of As) if (a.k === 'verse') { let at = a.at; for (const ln of truth[a.i].text.split('\n')) { const n = words(ln).length; if (!n) continue; if (at !== a.at) { vl++; const y = a2b.get(at); if (y !== undefined && lineStarts(book, Bs, y)) vh++; } at += n; } }
  if (vl) out.verseLines = +(100 * vh / vl).toFixed(1);
  // notes
  const tn = truth.flatMap(b => (b.notes || []).map(n => typeof n === 'string' ? n : n.text)); if (tn.length) { const have = Object.values(book.notes); let ok = 0, linked = 0; for (const t of tn) { const w = words(t).join(' '), n = have.find(x => !x.used && words(plain(x.h)).join(' ') === w); if (n) { n.used = 1; ok++; if (!n.loose) linked++; } } out.notes = `${ok}/${tn.length} text, ${linked} linked`; }
  if (process.env.V) { const d = []; let pa = -1, pb = -1; for (const [x, y] of [...al.pairs, [A.length, B.length]]) { if (x > pa + 1 || y > pb + 1) d.push(`-[${A.slice(pa + 1, x).join(' ').slice(0, 90)}] +[${B.slice(pb + 1, y).join(' ').slice(0, 90)}] after “${A.slice(Math.max(0, pa - 3), pa + 1).join(' ')}”`); pa = x; pb = y; } out.detail = { wrong: wrong.slice(0, +process.env.V), miss: miss.slice(0, +process.env.V), extra: extra.slice(0, +process.env.V).map(b => `${b.k} #${b.i}: ${plain(book.blocks[b.i].h).slice(0, 70)}`), diff: d.slice(0, +process.env.V) }; }
  return out;
}
function lineStarts(book, Bs, y) {
  const b = Bs.filter(b => b.at <= y).at(-1); if (!b) return false; if (b.at === y) return true;
  let at = b.at; for (const ln of plain(book.blocks[b.i].h).split('\n')) { if (at === y) return true; at += words(ln).length; } return false;
}
if ((process.argv[1] || '').endsWith('score.mjs')) {
  const names = process.argv.slice(2);
  const res = await Promise.all((names.length ? names : ['litcrit', 'twocol', 'emerson_book', 'nietzsche_a4', 'keats']).map(score));
  for (const r of res) { const { detail, ...o } = r; console.log(JSON.stringify(o)); if (detail) for (const k in detail) { if (detail[k].length) console.log(' ' + k); detail[k].forEach(x => console.log('    ' + x)); } }
}
