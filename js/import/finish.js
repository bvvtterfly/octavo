/* Raw blocks from a walker -> the finished model: verse lines merged, breaks and headings settled, links resolved. */
import { render, plain, textOf, esc } from './inline.js';

const BREAK = /^[\s*⁂•·~∙—–\-_#◆◇❦❧☙✻✽❖✦✧†=.…+×xoO○●♦♣§]{1,40}$/, LETTER = /[\p{L}\p{N}]/u;
export const BIB_HEAD = /^\W*(\d+\W+|[ivx]+\.\s+)?((select(ed)?|annotated|general|primary|secondary)\s+)?(bibliograph(y|ie|ía|ia)|references?( cited)?|works?\s+(cited|consulted)|sources?( cited)?|literature( cited)?|further reading|literaturverzeichnis|literatur|bibliografía|bibliografia|références|منابع( و مآخذ)?|کتاب‌?نامه|فهرست منابع|المراجع|المصادر)\W*$/i;
const NUMERAL = /^[^\p{L}\p{N}]*([ivxlcdm]{1,8}|\d{1,3}|[\u06f0-\u06f9\u0660-\u0669]{1,3})[^\p{L}\p{N}]*$/iu;
const CHAPTERISH = /^(chapter|book|part|section|act|scene|canto|letter|lecture|essay|appendix|volume|vol|stave|kapitel|buch|teil|chapitre|livre|partie|capítulo|capitolo|parte|libro|глава|часть|книга|فصل|باب|بخش|دفتر|الفصل|الباب|פרק|חלק|ספר)(?![\p{L}])/iu;
const LABEL = /^(chapter|book|part|section|act|scene|canto|letter|lecture|appendix|volume|vol|kapitel|buch|teil|chapitre|livre|partie|capítulo|capitolo|parte|libro|глава|часть|книга|فصل|باب|بخش|دفتر|الفصل|الباب|פרק|חלק)\.?\s+(the\s+)?(\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|[\u0600-\u06ff]+|[\u0590-\u05ff]+)\W*$/iu;
const runText = b => (b.runs || []).map(r => r.s !== undefined ? r.s : r.br ? '\n' : r.t || '').join('');
const squash = s => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * opts: { entries: [{ t, l, to }], notes: Map(id -> { n, body(), key, el, inflow }), pages: [{ n }], rtl }
 * Returns { blocks, toc, notes, pages }.
 */
export function finish(raw, opts = {}) {
  let out = joinVerse(spacing(raw)); out = out.map(shape);
  const entries = opts.entries || [], byKey = new Map();
  for (const b of out) for (const r of b.runs || []) if (r.id !== undefined) byKey.set(r.id, b);

  // paragraphs that act as headings
  const real = out.filter(b => b.k === 'h'), top = real.length ? Math.min(...real.map(b => b.l)) : 1;
  const sizes = [...new Set(out.filter(b => b.k === 'p' && b._headish).map(b => b._size || 1))].sort((a, b) => b - a);
  for (const b of out) if (b.k === 'p' && b._headish && !b._by) { const t = runText(b).trim(); if (t.length < 150 && !(/[.;,]$/.test(t) && t.length > 70)) { b.k = 'h'; b.l = real.length ? Math.min(6, top + (/sub|sect|h[3-6]/.test(b._headish) ? 1 : 0)) : 1 + Math.min(3, sizes.indexOf(b._size || 1)); delete b.a; } }
  for (const e of entries) {
    const b = byKey.get(e.to); if (!b) continue; const i = out.indexOf(b), t = squash(e.t || '');
    for (let j = i; j < Math.min(out.length, i + 3); j++) { const c = out[j], s = squash(runText(c)); if (c.k === 'h') break; if (c.k === 'p' && s && t && s.length < 160 && (s === t || (s.length > 3 && t.startsWith(s)) || (t.length > 5 && s.startsWith(t) && s.length < t.length + 40))) { c.k = 'h'; c.l = real.length ? Math.max(top, Math.min(6, e.l + top - 1)) : e.l; delete c.a; break; } }
  }
  // an alignment shared by most paragraphs is just how the file was typed
  for (const a of ['right', 'center']) { const ps = out.filter(b => b.k === 'p'), n = ps.filter(b => b.a === a); if (n.length > 5 && n.length > 0.4 * ps.length) for (const b of n) delete b.a; }
  titles(out, opts);
  numberedTitles(out);
  attributions(out);
  bibliographies(out);

  // heading levels without gaps
  const used = [...new Set(out.filter(b => b.k === 'h').map(b => b.l))].sort((a, b) => a - b); for (const b of out) if (b.k === 'h') b.l = Math.min(6, used.indexOf(b.l) + 1);
  for (let i = 0; i < out.length; i++) {
    const b = out[i], n = out[i + 1]; if (b.k !== 'h') continue; const t = runText(b).trim(); if (NUMERAL.test(t)) b.num = 1; if (!n || n.k !== 'h' || n.sub || b.sub) continue;
    const u = runText(n).trim(), label = LABEL.test(t); if (!(b.num || label || (CHAPTERISH.test(t) && t.length < 26)) || NUMERAL.test(u) || LABEL.test(u)) continue;
    if (n.l >= b.l) { n.sub = 1; n.l = b.l; } else if (label && n.l === b.l - 1) { b.l = n.l; n.sub = 1; }       // the label set smaller than the title it announces
  }

  // a heading that is all italic or all small capitals is a matter of style, which the reader decides
  for (const b of out) if (['h', 'title', 'by'].includes(b.k)) for (const f of [1, 2, 4, 8]) { const t = b.runs.filter(r => r.s !== undefined && /[\p{L}\p{N}]/u.test(r.s)); if (t.length && (b.k !== 'by' || f > 2) && t.every(r => r.f & f || (f > 2 && b.k === 'by'))) for (const r of b.runs) if (r.f & f) r.f &= ~f; }

  // render, and learn where every anchor and printed page landed
  const at = new Map(), pages = (opts.pages || []).map(p => ({ ...p, b: null, o: 0 })), blocks = [];
  for (const b of out) {
    const i = blocks.length, r = put(b); blocks.push(r.block);
    for (const x of r.ids) if (!at.has(x.id)) at.set(x.id, { b: i, o: x.o });
    for (const p of r.pages) if (pages[p.i] && pages[p.i].b === null) { pages[p.i].b = i; pages[p.i].o = p.o; }
  }
  let next = Math.max(0, blocks.length - 1); for (let i = pages.length - 1; i >= 0; i--) { if (pages[i].b === null) { pages[i].b = next; pages[i].empty = 1; } next = pages[i].b; }

  const link = h => h.includes('data-to=') ? h.replace(/<a class="cr" data-to="([^"]*)">/g, (m, k) => { const t = at.get(k.replace(/&quot;/g, '"').replace(/&amp;/g, '&')); return t ? `<a class="cr" data-b="${t.b}"${t.o ? ` data-o="${t.o}"` : ''}>` : '<a>'; }).replace(/<a>(.*?)<\/a>/g, '$1') : h;
  for (const b of blocks) if (b.h) b.h = link(b.h);
  const notes = {};
  if (opts.notes) for (const [id, n] of opts.notes) { const h = link(n.html), e = notes[id] = { n: n.n, h }; const t = n.key && at.get(n.key); if (t && n.inflow) { e.b = t.b; const b = blocks[t.b]; if (b && b.k !== 'h') b.note = id; } }

  let toc = [];
  for (const e of entries) { const t = at.get(e.to) || at.get((e.to || '').split('#')[0] + '#'); if (t && e.t) toc.push({ t: e.t.replace(/\s+/g, ' ').trim(), l: e.l, b: t.b, o: t.o }); else if (e.t && toc.length) toc.push({ t: e.t, l: e.l, b: toc.at(-1).b, o: toc.at(-1).o }); }
  if (toc.length < 2) { const own = contentsFromHeadings(blocks); if (own.length > toc.length) toc = own; }
  return { blocks, toc, notes, pages, ...(opts.files ? { files: opts.files.map(f => ({ f, ...at.get(f + '#') })).filter(f => f.b !== undefined) } : {}) };       // where each file of an EPUB begins, for the view of the original
}

/** Empty paragraphs: scene breaks if rare, a bad habit of the converter if everywhere. */
function spacing(raw) {
  const text = raw.filter(b => b.k === 'p').length; let between = 0;
  raw.forEach((b, i) => { if (b.k === 'gap' && !b.soft && raw[i - 1] && raw[i - 1].k === 'p' && raw[i + 1] && raw[i + 1].k === 'p') between++; });
  const breaks = between && between < 0.2 * text, out = []; let gap = false;
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i];
    if (b.k === 'gap') { gap = true; const p = raw[i - 1], n = raw[i + 1]; if (breaks && !b.soft && p && n && p.k === 'p' && n.k === 'p' && !p.a && !n.a) out.push({ k: 'hr', runs: b.runs || [], blank: 1 }); continue; }
    if (gap) { b._gap = 1; gap = false; }
    const t = runText(b).trim();
    if ((b.k === 'p' || b.k === 'h') && t && t.length <= 40 && BREAK.test(t) && !LETTER.test(t.replace(/^[xoO\s]+$/, '')) && !(b.runs || []).some(r => r.ref || r.img !== undefined)) { out.push({ k: 'hr', sym: t.replace(/\s+/g, ' '), runs: b.runs.filter(r => r.id !== undefined || r.pg !== undefined) }); continue; }
    out.push(b);
  }
  return out.filter((b, i) => { const p = out[i - 1], n = out[i + 1]; if (b.k !== 'hr' || (b.runs && b.runs.length)) return true; if (p && p.k === 'hr') return false; return !(!b.sym && (!p || !n || n.k === 'h' || p.k === 'h')); });
}

function joinVerse(bs) {
  const many = new Set(bs.filter(b => b.k === 'verse' && b.runs.some(r => r.br)).map(b => b.par)), tops = new Map();
  for (const b of bs) if (b.k === 'verse') { const t = tops.get(b.par) || new Set(); t.add(b._top || 0); tops.set(b.par, t); }
  const out = [];
  for (const b of bs) {
    const a = out.at(-1);
    if (a && a.k === 'verse' && b.k === 'verse' && a.par === b.par && !many.has(b.par) && !b._gap && b.tag !== 'pre' && !((b._top || 0) > 0.5 && tops.get(b.par).size > 1)) { a.runs.push({ br: 1 }, ...b.runs); continue; }
    out.push(b);
  }
  // indentation becomes steps, measured from the leftmost line of the poem
  let i = 0;
  while (i < out.length) {
    if (out[i].k !== 'verse') { i++; continue; }
    let j = i; while (j + 1 < out.length && out[j + 1].k === 'verse') j++;
    const firsts = []; for (let k = i; k <= j; k++) { let start = true; for (const r of out[k].runs) { if (r.br) { start = true; continue; } if (start && r.s !== undefined) { firsts.push(r); start = false; } } }
    const low = Math.min(...firsts.map(r => r.em || 0)); for (const r of firsts) r.in = Math.max(0, Math.min(8, Math.round((r.em || 0) - low)));
    i = j + 1;
  }
  return out;
}

/** Line breaks inside a paragraph: verse if it looks like verse. Typed bullets become list items. */
function shape(b) {
  if (b.k === 'quote' || b.k === 'epi' || (b.k === 'p' && !b.a && !b._tp && !b._by)) {
    const ls = runText(b).split('\n').map(s => s.trim()).filter(Boolean);
    if (ls.length >= (b.k === 'p' ? 4 : 2)) {
      const avg = ls.reduce((n, l) => n + l.length, 0) / ls.length, caps = ls.filter(l => !/^[^\p{L}]*\p{Ll}/u.test(l)).length / ls.length;
      if (avg > 11 && avg < 60 && Math.max(...ls.map(l => l.length)) < 96 && caps >= 0.6 && !ls.every(l => /^\S+@|^\d|:$/.test(l))) { if (b.k === 'epi') b._epi = true; b.k = 'verse'; }
    }
  }
  if (b.k === 'p' && !b._tp) {       // Persian and Arabic couplets: two half-lines of like length
    const ls = runText(b).split('\n').map(s => s.trim()).filter(Boolean), rt = /[\u0600-\u06ff]/; if (ls.length >= 2 && ls.every(l => rt.test(l) && l.length > 13 && l.length < 70) && Math.min(...ls.map(l => l.length)) > 0.55 * Math.max(...ls.map(l => l.length)) && ls.filter(l => /[.؟!:]$/.test(l)).length < 0.6 * ls.length) b.k = 'verse';
  }
  if (b.k === 'p' && b.runs[0] && b.runs[0].s) { const m = /^([•●▪◦‣⁃∙])[\s\u00a0]+/.exec(b.runs[0].s); if (m) { b.runs[0].s = b.runs[0].s.slice(m[0].length); b.k = 'li'; b.m = m[1] === '●' ? '•' : m[1]; b.l = 0; } }
  return b;
}

function titles(out, opts) {
  const tp = out.filter(b => b._tp && b.k !== 'fig' && b.k !== 'hr'), want = squash(opts.title || '');
  if (tp.length) {
    const hs = tp.filter(b => b.k === 'h'), main = hs.find(b => want && squash(runText(b)).startsWith(want.slice(0, 40))) || hs[0] || tp.find(b => want && squash(runText(b)).startsWith(want.slice(0, 40)));
    if (main) { main.k = 'title'; for (const b of tp) if (b !== main && ['p', 'h'].includes(b.k)) { b.k = 'by'; delete b.l; } return; }
  }
  if (opts.article) {        // a web page: the first heading is the title, the lines under it its credits
    const i = out.findIndex(b => b.k === 'h'); if (i < 0 || i > 8) return;
    if (out.slice(0, i).some(b => runText(b).length > 200)) return;
    const l = out[i].l, twins = out.filter(b => b.k === 'h' && b.l <= l).length; if (twins > 1 && squash(runText(out[i])) !== want && !want.startsWith(squash(runText(out[i])))) return;
    out[i].k = 'title'; for (let j = i + 1; j < Math.min(out.length, i + 7); j++) { const b = out[j]; if (b.k !== 'p' || (!b._by && !/^(by|von|par|por)\s+\p{Lu}/iu.test(runText(b)))) { if (!b._by) break; } b.k = 'by'; }
  }
}

/** A bare numeral with its title below as an ordinary line, chapter after chapter. */
function numberedTitles(out) {
  const by = new Map(); out.forEach((b, i) => { if (b.k === 'h' && NUMERAL.test(runText(b).trim())) { if (!by.has(b.l)) by.set(b.l, []); by.get(b.l).push(i); } });
  const titled = i => { const b = out[i + 1], n = out[i + 2]; if (!b || b.k !== 'p' || !n) return false; const t = runText(b).trim(); return t.length > 2 && t.length < 90 && !/[.,;:!?…]["”’)]?$/.test(t) && /^[^\p{L}]*[\p{Lu}\p{Lo}]/u.test(t) && !t.includes('\n'); };
  for (const list of by.values()) { const hit = list.filter(titled); if (list.length > 1 && hit.length > 0.7 * list.length) for (const i of hit) { const b = out[i + 1]; b.k = 'h'; b.l = out[i].l; b.sub = 1; delete b.a; } }
}

/** The name under an epigraph: a short last line without a full stop, after one that has it. */
const signs = (b, a, next, t) => b.k === 'epi' && a.k === 'epi' && (!next || next.k !== 'epi') && t.length < 70 && /^[\p{Lu}“"‘]/u.test(t) && !/[.!?…,;:—–-]["”’)]*$/.test(t) && /[.!?…]["”’)]*$/.test(runText(a).trim());
function attributions(out) {
  for (let i = 1; i < out.length; i++) {
    const b = out[i], a = out[i - 1], t = runText(b).trim();
    if (['quote', 'epi', 'verse', 'cite'].includes(a.k) && /^(p|quote|epi|verse)$/.test(b.k) && !t.includes('\n') && t.length < 160 && (/^[—–―]\s?\S/.test(t) || (b.a === 'right' && t.length < 110 && b.k !== 'p') || (b.k === a.k && /^\(?[\p{Lu}][^.!?]{3,90}[,.]\s*(\d+|p+\.\s*\d+.*)\)?$/u.test(t) && t.length < 90 && a.k === 'epi') || signs(b, a, out[i + 1], t))) { if (!/^[—–―]/.test(t) || !/[.!?]["”’]?$/.test(t) || t.length < 90) { b.k = 'cite'; delete b.a; } }
  }
}

function bibliographies(out) {
  let on = false, l = 0;
  for (const b of out) {
    if (b.k === 'h') { const hit = BIB_HEAD.test(runText(b).trim()); if (hit) { on = true; l = b.l; } else if (on && b.l <= l) on = false; continue; }
    if (on && (b.k === 'p' || (b.k === 'li' && !/^\d/.test(b.m || ''))) && runText(b).length > 24 && !/^(see|this|the following|note)\b/i.test(runText(b))) { b.k = 'bib'; if (b.m && /^[•◦▪]?$/.test(b.m)) delete b.m; }
  }
}

const cellHtml = bs => bs.map(b => (b.m ? esc(b.m) + ' ' : '') + (b.k === 'fig' ? (b.a ? `<img data-a="${b.a}" alt="${esc(b.alt || '').replace(/"/g, '&quot;')}">` : esc(b.alt || '')) : render(b.runs, { verse: b.k === 'verse' }).h)).join('<br>');

function put(b) {
  const o = { k: b.k, h: '' }; let r = { ids: [], pages: [] };
  if (b.k === 'fig') { r = render(b.runs); Object.assign(o, { t: b.t, a: b.a, alt: b.alt || undefined, w: b.w, ht: b.h_, src: b.src }); for (const k in o) if (o[k] === undefined || o[k] === null) delete o[k]; if (r.pages.length) o.pg = r.pages[0].i; return { block: o, ...r }; }
  if (b.k === 'hr') { r = render(b.runs || []); o.h = r.h; if (b.sym) o.sym = b.sym; if (b.blank) o.blank = 1; return { block: o, ...r }; }
  if (b.k === 'table') {
    r = render(b.runs); const row = x => '<tr>' + x.tds.map(c => c.open + cellHtml(c.bs) + c.close).join('\t') + '</tr>', head = b.rows.filter(x => x.head), body = b.rows.filter(x => !x.head);
    o.h = r.h + '<table>' + (head.length ? `<thead>${head.map(row).join('\n')}</thead>\n` : '') + `<tbody>${body.map(row).join('\n')}</tbody></table>`; o.cols = b.cols; return { block: o, ...r };
  }
  if (b.runs.length && b.runs.filter(x => x.s === undefined || x.s.trim()).every(x => x.math || x.id !== undefined || x.pg !== undefined) && b.runs.some(x => x.math)) o.k = 'math';
  // a picture of an initial letter is that letter
  const im = b.runs.find(x => x.img !== undefined || x.s !== undefined); if (im && im.img !== undefined && /^\p{L}$/u.test(im.alt || '')) { const n = b.runs[b.runs.indexOf(im) + 1]; if (n && n.s && /^\p{L}/u.test(n.s)) { im.s = im.alt; im.f = 0; delete im.img; } }
  r = render(b.runs, { verse: b.k === 'verse' }); o.h = r.h;
  if (b.k === 'h') { o.l = b.l; if (b.num) o.num = 1; if (b.sub) o.sub = 1; }
  if (['li', 'bib', 'toc'].includes(b.k)) { if (b.l !== undefined) o.l = b.l; if (b.m !== undefined) o.m = b.m; if (b.c) o.c = 1; }
  if (b.k === 'li' && b.m === undefined) o.m = '';
  if (b.k === 'verse' && b._epi) o.epi = 1;
  if (b.a && !['h', 'title', 'by', 'li', 'bib'].includes(b.k)) o.a = b.a;
  if (b._dt) o.dt = 1;
  return { block: o, ...r };
}

/** Contents built from the headings themselves; "Chapter I" and the title under it are one entry. */
export function contentsFromHeadings(blocks) {
  const toc = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]; if (b.k !== 'h') continue;
    let t = plain(b.h); const n = blocks[i + 1];
    if (n && n.k === 'h' && n.sub) { t += (/[.:]$/.test(t) ? ' ' : '. ') + plain(n.h); toc.push({ t, l: b.l, b: i, o: 0 }); i++; continue; }
    if (t) toc.push({ t, l: b.l, b: i, o: 0 });
  }
  return toc;
}
export { textOf };
