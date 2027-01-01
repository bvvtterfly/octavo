/* PDF pages (plain geometry from read.js) -> book model. Pure: runs the same in a browser, a worker or Node. */
import { segmentPage } from './lines.js';
import { findFurniture } from './furniture.js';
import { documentStats, layoutPages } from './layout.js';
import { compose } from './compose.js';
import { toBook, esc } from './html.js';
import { Vocabulary } from './words.js';
import { fontHealth, stuckCapitals } from './health.js';
import { makersNotes } from './front.js';
import { solid } from './read.js';
import { area, median } from './geometry.js';

export const PARSER = 3;

/**
 * raws: pages from readPage(); fonts: Map(id -> style)
 * info: { outline: [{title, level, page, y}], labels: [], lang }
 */
export function analyse(raws, fonts, info = {}) {
  const ill = fontHealth(raws, fonts), rep = { pages: {}, repaired: 0, unreadable: 0 };
  const flag = (i, what) => { (rep.pages[i] ||= []).includes(what) || rep.pages[i].push(what); };
  let total = 0;
  for (const r of raws) for (const it of r.items) {
    total += it.c; const h = ill.get(it.f); if (!h) continue;
    if (h === 'bad') { it.bad = true; continue; }
    it.s = h(it.s); const c = solid(it.s); total += c - it.c; it.c = c; rep.repaired += c;
  }
  const pages = raws.map(r => segmentPage(r, fonts));
  proseInMono(pages, fonts);
  const labels = findFurniture(pages, info.labels); makersNotes(pages, labels.aside); const st = documentStats(pages, fonts);
  quarantine(pages, flag, rep);
  const lay = layoutPages(pages, st, fonts), vocab = new Vocabulary();
  const res = compose(pages, st, fonts, vocab, { ...info, rtl: lay.rtl });
  const { book, ctx, list } = toBook(res, pages, st, vocab, { ...info, labels: labels.labels, rtl: lay.rtl, stuck: stuckCapitals(raws, fonts) });
  insertScans(book, pages, flag);

  // account for every character that was read
  const count = { read: total, dup: 0, text: 0, notes: 0, figures: 0, aside: 0, unmapped: 0 };
  const sum = segs => segs.reduce((n, g) => n + g.parts.reduce((m, p) => m + p.it.c + (p.more ? p.more.reduce((k, x) => k + x.c, 0) : 0), 0), 0);
  const inLines = ls => ls.reduce((n, l) => n + (l.fig ? sum(l.fig.segs) : sum(l.segs)), 0);
  for (const p of pages) { count.dup += p.dup; for (const g of p.segs) for (const q of g.parts) count.unmapped += (q.s.match(/\ufffd/g) || []).length; }
  for (const p of list) if (p.fig) count.figures += sum(p.fig.segs); else if (p.lines) count.text += inLines(p.lines);
  for (const n of res.notes) { count.notes += inLines(n.lines); if (n.figs) count.figures += n.figs.reduce((m, f) => m + sum(f.segs), 0); }
  for (const p of pages) if (p.lost) count.figures += sum(p.lost); else if (p.kind === 'scan' || p.kind === 'plate') count.figures += sum(p.segs);
  count.aside = labels.aside.reduce((n, a) => n + a.n, 0);
  count.missing = count.read - count.dup - count.text - count.notes - count.figures - count.aside;

  for (const p of pages) {
    if (p.kind === 'scan') flag(p.i, 'scan'); if (p.kind === 'ocr') flag(p.i, 'ocr');
    if (p.opsFailed) flag(p.i, 'graphics'); if (p.flows && p.flows.length > 9) flag(p.i, 'complex');
  }
  const figs = book.blocks.filter(b => b.k === 'fig');
  return {
    parser: PARSER, title: book.title, byline: book.byline, rtl: lay.rtl, lang: info.lang || raws.find(r => r.lang)?.lang || null,
    blocks: book.blocks, toc: book.toc, notes: book.notes, pages: book.pages.map((g, i) => ({ ...g, w: Math.round(raws[i].w), h: Math.round(raws[i].h) })),
    aside: labels.aside.map(({ p, s, why }) => ({ p, s, why })),
    report: { ...rep, count, hyphens: ctx.count.hyphens, ...(ctx.count.quotes ? { quotes: ctx.count.quotes } : {}), columns: lay.columns, figures: figs.filter(f => f.t === 'pic').length, tables: figs.filter(f => f.t === 'table').length, equations: figs.filter(f => f.t === 'eq').length, body: { z: Math.round(st.z * 10) / 10, indent: res.doc.byIndent } },
  };
}

/** A fixed-width face used as display type is not a program listing. */
function proseInMono(pages, fonts) {
  const by = new Map();
  for (const p of pages) for (const g of p.segs) for (const q of g.parts) if ((fonts.get(q.it.f) || {}).mono) {
    const f = by.get(q.it.f) || { n: 0, code: 0 }; f.n++; if (/[{}=;<>\\|_$#~]|\(\)|::|->|^\s*(\d+\s+)?(if|for|while|return|def|class|var|let|const|int|void|import|print|end)\b/.test(q.s)) f.code++; by.set(q.it.f, f);
  }
  for (const [f, c] of by) if (c.code < 0.12 * c.n) fonts.get(f).mono = false;
}

/** Lines set in fonts without usable codes become pictures of themselves. */
function quarantine(pages, flag, rep) {
  for (const p of pages) {
    const bad = g => { let b = 0; for (const q of g.parts) if (q.it.bad) b += q.it.c; return b > 0.4 * g.n; };
    const sick = p.segs.filter(bad); if (!sick.length) continue;
    const n = sick.reduce((a, g) => a + g.n, 0), all = p.segs.reduce((a, g) => a + g.n, 0); rep.unreadable += n;
    if (n > 0.6 * all) { p.lost = p.segs; p.segs = []; p.boxes = []; p.unreadable = true; flag(p.i, 'garbled'); continue; }
    const art = p.boxes.filter(b => b.kind !== 'rect' && area(b.b) > 900), within = g => art.some(({ b }) => g.x0 > b[0] - 24 && g.x1 < b[2] + 24 && g.y > b[1] - 24 && g.y < b[3] + 24);
    if (sick.some(g => !within(g))) flag(p.i, 'part-garbled');       // labels inside a chart are part of its picture anyway
    // neighbouring sick lines are cropped together
    for (const g of sick.sort((a, b) => a.y - b.y)) p.boxes.push({ b: [g.x0, g.top - 1, g.x1, g.bot + 1], kind: 'image', sick: true });
  }
}

/** Pages that exist only as pictures appear as pictures, in their place. */
function insertScans(book, pages, flag) {
  const add = [];
  for (const p of pages) if (p.kind === 'scan' || p.unreadable) add.push(p);
  if (!add.length) return;
  const plates = add.filter(p => p.kind === 'scan').length < 0.34 * pages.length;       // a few picture pages in a book of text are plates, not scans
  const at = new Map(add.map(p => [p.i, { k: 'fig', t: 'page', h: '', c: [p.i, 0, 0, Math.round(p.w), Math.round(p.h)], s: [p.i, 0, 0, Math.round(p.w), Math.round(p.h)], pg: p.i, why: p.unreadable ? 'garbled' : plates ? 'plate' : 'scan', ...(p.bare ? { bare: 1 } : {}) }]));
  if (plates) for (const p of add) if (p.kind === 'scan') p.kind = 'plate';
  const order = book.blocks.map((b, i) => ({ b, i, p: b.s ? b.s[0] : null })); let last = 0; order.forEach(x => { if (x.p === null) x.p = last; last = Math.max(last, x.p); });
  const out = [], map = new Map(); const todo = [...at.keys()].sort((a, b) => a - b);
  for (const x of order) { while (todo.length && todo[0] < x.p) { const k = todo.shift(); book.pages[k].b = -1 - out.length; out.push(at.get(k)); } map.set(x.i, out.length); out.push(x.b); }
  for (const k of todo) { book.pages[k].b = -1 - out.length; out.push(at.get(k)); }
  for (const g of book.pages) if (g.b < 0) { g.b = -1 - g.b; g.o = 0; delete g.empty; } else if (g.b !== null) g.b = map.get(g.b) ?? 0;
  for (const t of book.toc) t.b = map.get(t.b) ?? 0;
  for (const id in book.notes) if (book.notes[id].b !== undefined) book.notes[id].b = map.get(book.notes[id].b);
  for (const b of out) if (b.h && b.h.includes('data-b=')) b.h = b.h.replace(/data-b="(\d+)"/g, (m, d) => `data-b="${map.get(+d)}"`);
  book.blocks.length = 0; for (const b of out) book.blocks.push(b);
}
