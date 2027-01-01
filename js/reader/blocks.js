/* Blocks -> markup. The markup of a block depends only on the block and the one before it, so any stretch of a book can
 * be drawn on its own and always comes out the same height. */
import { esc, escA } from '../import/inline.js';

const LATIN_START = /^(\s*[“”"'‘’«»¿¡(\[—–-]*\s*)(\p{L}[\u0300-\u036f]*)/u;
const JOINED = /[\u0600-\u08ff\ufb50-\ufeff\u0900-\u0dff\u0e00-\u0eff]/;

function inline(book, h) {
  if (!h.includes('<')) return h;
  return h
    .replace(/<i class="pg" data-p="(\d+)"><\/i>/g, (m, p, at) => { const g = book.pages[p]; return `<i class="pg${h.slice(0, at).replace(/<[^>]*>/g, '').trim() ? '' : ' top'}" data-p="${p}" data-l="${escA(String(g && g.n || ''))}"></i>`; })
    .replace(/<a class="nr" data-n="([^"]+)"><\/a>/g, (m, n) => { const x = book.notes[n], l = x ? x.n : '*'; return `<a class="nr" data-n="${n}" data-l="${escA(String(l))}" role="button" tabindex="0" aria-label="Note ${escA(String(l))}"></a>`; })
    .replace(/<a class="cr"/g, '<a class="cr" role="link" tabindex="0"')
    .replace(/<a href="/g, '<a target="_blank" rel="noopener noreferrer" href="');
}

/** Which kind of space goes above a block: the pair (previous kind, this kind) decides. */
const family = b => !b ? 'top' : b.k === 'fig' ? 'fig' : b.k === 'title' || b.k === 'by' ? 'title' : b.k === 'li' || b.k === 'toc' || b.k === 'bib' ? b.k : b.k === 'quote' || b.k === 'verse' || b.k === 'epi' || b.k === 'cite' ? 'quote' : b.k;

export function blockHtml(book, i) {
  const b = book.blocks[i], p = book.blocks[i - 1], n = book.blocks[i + 1], cls = ['b', 'k-' + b.k, 'a-' + family(p)]; let tag = 'p', h = inline(book, b.h || ''), more = '', inner = null;
  if (b.a) cls.push('to-' + b.a);
  if (b.far) cls.push('far'); if (b.d) more += ` dir="${b.d}"`;
  switch (b.k) {
    case 'h': {
      const l = b.l || 1, gathers = x => x && x.k === 'h' && (x.l || 1) <= book.shift;       // the part above its first chapter is set like the label of a title
      tag = 'h' + Math.min(6, l + 1); cls.push('l' + Math.max(1, l - (book.shift || 0))); if (b.num) cls.push('num'); if (b.sub || (gathers(p) && !gathers(b))) cls.push('sub');
      const part = book.opens.get(i); if (part) cls.push('open'); if (n && n.k === 'h' && (n.sub || (gathers(b) && !gathers(n)))) cls.push('has-sub'); break;
    }
    case 'p': {
      const t = book.text(i); if (p && (p.k === 'quote' || p.k === 'verse' || p.k === 'cite' || p.k === 'math' || (p.k === 'fig' && p.t === 'eq')) && /^[\p{Ll},;:.)]/u.test(t)) cls.push('goes-on');
      if (b.dt) cls.push('dt'); if (book.firsts.has(i)) { cls.push('first'); const m = !JOINED.test(t.slice(0, 12)) && t.length > 60 && LATIN_START.exec(t); if (m) { cls.push('drops'); h = initial(h, m[1].length, m[2].length); } } break;
    }
    case 'quote': tag = 'blockquote'; if (p && p.k === 'quote') cls.push('more'); break;
    case 'epi': tag = 'blockquote'; break;
    case 'cite': tag = 'p'; break;
    case 'verse': tag = 'div'; if (b.epi) cls.push('epi'); break;
    case 'li': tag = 'div'; cls.push('d' + Math.min(5, b.l || 0)); if (b.c) cls.push('more'); if (b.m) more += ` data-m="${escA(b.m)}"`; more += ' role="listitem"'; if (/^[\d(]/.test(b.m || '') && b.m.length > 3) cls.push('wide'); break;
    case 'toc': tag = 'div'; cls.push('d' + Math.min(5, b.l || 0)); break;
    case 'bib': if (b.m) more += ` data-m="${escA(b.m)}"`; break;
    case 'cap': tag = 'div'; if (book.len(i) > 150) cls.push('long'); if (p && (p.k === 'fig' || p.k === 'table')) cls.push('under'); break;
    case 'pre': tag = 'pre'; more += ` style="--cols:${Math.max(24, ...book.text(i).split('\n').map(l => l.replace(/\t/g, '    ').length))}"`; break;
    case 'math': tag = 'div'; break;
    case 'table': tag = 'div'; inner = `<div class="sideways" tabindex="0">${h}</div>`; break;
    case 'hr': tag = 'div'; cls.push(b.sym ? 'mark' : 'gap'); more += ' role="separator"'; inner = h; break;
    case 'title': tag = 'h1'; if (b.leaf) cls.push('alone'); break;
    case 'fig': {
      tag = 'figure'; cls.push('t-' + b.t); if (b.why) cls.push('w-' + b.why); const pg = b.pg !== undefined ? inline(book, `<i class="pg" data-p="${b.pg}"></i>`) : '';
      if (b.t === 'gone') inner = pg + `<span class="gone">${esc(b.alt || 'Picture')}${b.src ? ` <a target="_blank" rel="noopener noreferrer" href="${escA(b.src)}">(on the web)</a>` : ''}</span>`;
      else if (b.c) { const w = Math.max(1, b.c[3] - b.c[1]), ht = Math.max(1, b.c[4] - b.c[2]); inner = `${pg}<span class="crop" style="--w:${Math.round(w)};--ar:${(w / ht).toFixed(4)}"><img alt="${escA((b.alt || '').slice(0, 400))}" data-crop="${i}" decoding="async"></span>`; }
      else inner = `${pg}<span class="crop"${b.w ? ` style="--w:${b.w};--ar:${(b.w / (b.ht || b.w)).toFixed(4)}"` : ''}><img alt="${escA(b.alt || '')}" data-a="${escA(b.a || '')}" decoding="async"></span>`; break;
    }
  }
  if (b.note) { cls.push('is-note'); more += ` data-note="${escA(b.note)}"`; }
  return `<${tag} class="${cls.join(' ')}" data-i="${i}"${more}>${inner ?? h}</${tag}>`;
}

/** Wraps the first letter, with any quotation mark before it, so that it can be set as an initial. */
function initial(h, skip, len) {
  let i = 0, n = 0, start = -1; const total = skip + len;
  while (i < h.length) {
    if (h[i] === '<') { const e = h.indexOf('>', i); if (e < 0) return h; if (start >= 0) return h; i = e + 1; continue; }
    if (start < 0) start = i; const c = h[i] === '&' ? h.indexOf(';', i) - i + 1 : 1; i += c; n++;
    if (n >= total) { const s = h.slice(start, i), letter = s.slice(-len); const k = letter.normalize('NFD').toUpperCase().charCodeAt(0) - 65, orn = k >= 0 && k < 26 && len === 1 ? ` data-g="${String.fromCharCode(0xe100 + k)}" data-f="${String.fromCharCode(0xe120 + k)}"` : ''; return `${h.slice(0, start)}<span class="drop"${orn}>${skip ? `<span class="lead-mark">${s.slice(0, -len)}</span>` : ''}${letter}</span>${h.slice(i)}`; }
  }
  return h;
}

/** Works out once which headings open a chapter and which paragraphs begin one. */
export function prepare(book) {
  book.opens = new Map(); book.firsts = new Set();
  for (const p of book.parts) {
    if (p.head < 0) { if (book.blocks[p.b0] && !book.parts.some(q => q.head >= 0)) firstAfter(book, p.b0, p.b1); continue; }
    book.opens.set(p.b0, p); firstAfter(book, p.b0, p.b1);
  }
}
function firstAfter(book, a, z) { for (let i = a, n = 0; i < Math.min(z, a + 14); i++) { const b = book.blocks[i]; if (b.k === 'p' && !b.a && !b.dt) { if (book.len(i) > 90) book.firsts.add(i); return; } if (!['h', 'title', 'by', 'epi', 'cite', 'fig', 'cap', 'hr', 'quote', 'verse'].includes(b.k) || ((b.k === 'quote' || b.k === 'verse') && ++n > 3)) return; } }

export const rangeHtml = (book, a, z) => { let s = ''; for (let i = a; i < z; i++) s += blockHtml(book, i); return s; };

/* ---------- painting ---------- */
/** Wraps [a, z) of an element's text in marks. spans: [{ a, z, cls, id }], possibly overlapping. */
export function paint(el, spans) {
  if (!spans.length) return; const edges = [...new Set(spans.flatMap(s => [s.a, s.z]))].sort((x, y) => x - y);
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = []; let o = 0; while (walk.nextNode()) { const n = walk.currentNode; nodes.push({ n, a: o, z: o += n.data.length }); }
  for (const { n, a, z } of nodes) {
    const cuts = [a, ...edges.filter(e => e > a && e < z), z]; if (!spans.some(s => s.a < z && s.z > a)) continue;
    if (n.parentElement && (/^(TABLE|TBODY|THEAD|TR)$/.test(n.parentElement.nodeName) || n.parentElement.closest('math'))) continue;
    const frag = document.createDocumentFragment();
    for (let k = 0; k + 1 < cuts.length; k++) {
      const t = n.data.slice(cuts[k] - a, cuts[k + 1] - a), on = spans.filter(s => s.a < cuts[k + 1] && s.z > cuts[k]); if (!on.length) { frag.append(t); continue; }
      const m = document.createElement('mark'), top = on.at(-1); m.className = on.map(s => s.cls).join(' '); if (top.id) m.dataset.id = top.id; else { const w = on.findLast(s => s.id); if (w) m.dataset.id = w.id; }
      if (on.some(s => s.a === cuts[k])) m.classList.add('begins'); if (on.some(s => s.z === cuts[k + 1])) m.classList.add('ends'); m.textContent = t; frag.append(m);
    }
    n.replaceWith(frag);
  }
}
