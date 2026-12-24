/* Parsed, inert DOM -> blocks. Shared by the EPUB, web page and Word readers.
 *
 * The walker keeps every run of text it meets and gives each block a kind. finish.js then merges verse lines, resolves
 * links and renders. Whatever is not carried over is counted and listed, so that nothing disappears in silence. */
import { B, I, SC, ASC, CODE, SUP, SUB, U, S, esc, escA, textOf } from './inline.js';
import { em } from './style.js';

const BLOCK = new Set('address article aside blockquote body center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu nav ol p pre section summary ul legend caption search'.split(' '));
const SKIP = new Set('script style noscript template iframe object embed applet audio video canvas map input button select textarea link meta title head base source track param datalist output progress meter'.split(' '));
const NONE = Object.freeze({});
export const solid = s => { let n = 0; for (const c of s) if (!/[\s\u00ad\u200b\u2060\ufeff]/.test(c)) n++; return n; };
export const typesOf = el => `${el.getAttribute('epub:type') || el.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || ''} ${(el.getAttribute('role') || '').replace(/\bdoc-/g, '')}`.toLowerCase().trim();
const classOf = el => (el.getAttribute('class') || '').toLowerCase();
const words = c => ' ' + c.replace(/[_-]+/g, ' ') + ' ' + c + ' ';

const VERSE = /\s(poem|poetry|verse|verses|stanza|strophe|linegroup|line ?group|lg|couplet|sonnet|haiku|poeme?)\d*\s/, VERSE_T = /\b(z3998:(verse|poem|song|hymn|lyrics)|poem|verse)\b/;
const EPI = /\s(epigraph|motto|epi)\d*\s/, QUOTE = /\s(extract|blockquote|block quote|bq|quotation|excerpt|quote|zitat|citation bloc)\d*\s/;
const CAP = /\s(caption|figcaption|legend|captiontext|wp caption text|fig title|image caption)\d*\s/;
const BIB = /\s(biblio\w*|bib|bibentry|bibitem|csl entry|references? (item|entry)|biblioentry)\s/, BIB_T = /\b(bibliography|biblioentry)\b/;
const HEAD = /\s((chapter|chap|part|book|section|sect|sec) ?(title|head|heading|header|number|num|no|name|label)|(sub)?head(ing)?\d?|title\d?|subtitle|ct|cn|chapter|h[1-6]|mw heading\d?)\s/;
const BY = /\s(byline|author|authors|dateline|published|entry date|post date|meta author|article (author|date)|affiliations?)\s/;
const ATTR = /\s(attribution|attrib|source|signature|signed|quote source|epigraph (author|source))\s/, ATTR_T = /\b(credit|z3998:signature|se:name)\b/;
const PAGE_ID = /^(?:page|pg|pagebreak|page-|pb|p)[_-]?([ivxlcdm]+|\d{1,4})$/i;

/** The printed page a marker announces, or null. */
export function pageLabel(el, types, cls) {
  const t = el.textContent.trim(), short = t.length < 14;
  if (/\bpagebreak\b/.test(types)) { const l = el.getAttribute('title') || el.getAttribute('aria-label') || t || (PAGE_ID.exec(el.id || '') || [])[1] || ''; return short ? num(l) : null; }
  if (/\s(pagenum|page ?num(ber)?|pageno|page break|pb|folio)\s/.test(words(cls)) && short && /\d|^[\[({]?\s*(p\.?|pg\.?|page)?\s*[ivxlcdm]+\s*[\])}]?$/i.test(t)) return num(t);
  if (el.localName === 'a' && !t && !el.firstElementChild) { const m = PAGE_ID.exec(el.id || el.getAttribute('name') || ''); if (m && /^(page|pg|pagebreak)/i.test(el.id || el.getAttribute('name'))) return m[1]; }
  return null;
}
const num = s => { const m = /(\d{1,5}|[ivxlcdm]+)\W*$/i.exec(s.trim()); return m ? m[1] : s.replace(/[[\](){}]/g, '').trim(); };

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
export const roman = n => { let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; };
const letters = n => { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } return s; };
export function marker(type, n, depth) {
  switch (type) {
    case 'none': return ''; case 'disc': case 'circle': case 'square': return { disc: '•', circle: '◦', square: '▪' }[type];
    case 'lower-alpha': case 'lower-latin': case 'a': return letters(n) + '.'; case 'upper-alpha': case 'upper-latin': return letters(n).toUpperCase() + '.';
    case 'lower-roman': case 'i': return roman(n) + '.'; case 'upper-roman': return roman(n).toUpperCase() + '.';
    case 'bullet': return ['•', '◦', '▪'][Math.min(2, depth)]; default: return n + '.';
  }
}

export class Walker {
  /** host: { asset(src, el), link(href) -> {to}|{u}|null, page(label) -> index, key(id), want:Set, refs:Map, hide:Set, back:Set } */
  constructor(host) { this.h = host; this.blocks = []; this.count = { read: 0, marks: 0, hidden: 0, notes: 0 }; this.aside = []; this.reset(); }
  reset() { this.runs = []; this.sp = true; this.need = 0; this.soft = false; }

  /** Walks one document. css: Map from Styles.resolve(). */
  document(root, css, lang) {
    this.css = css || new Map(); this.lists = []; this.lang = lang || '';
    const st = { f: 0, kind: 'p', ind: 0, lang: '', align: '', par: root, tag: 'body' };
    this.element(root, st, true); this.flush(st);
  }

  children(el, st) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 || n.nodeType === 4) this.text(n.data, st); else if (n.nodeType === 1) this.element(n, st);
    }
  }
  anchor(el) {
    const id = el.id || (el.localName === 'a' && el.getAttribute('name')); if (!id) return;
    const k = this.h.key ? this.h.key(id) : id; if (!this.h.want || this.h.want.has(k)) this.runs.push({ id: k });
  }
  lose(el, why) { const t = el.textContent.replace(/\s+/g, ' ').trim(), n = solid(t); if (n) { this.count.read += n; this.count.hidden += n; this.aside.push({ s: t.slice(0, 2000), why, n }); } }

  element(el, st) {
    const tag = el.localName.toLowerCase(), css = this.css.get(el) || NONE, h = this.h;
    if (SKIP.has(tag)) { if (/^(audio|video|iframe|object|embed)$/.test(tag)) this.media = (this.media || 0) + 1; return; }
    if (h.hide && h.hide.has(el)) return;
    if (h.refs && h.refs.has(el)) { this.anchors(el); const n = solid(el.textContent); this.count.read += n; this.count.marks += n; this.lineUp(st); this.runs.push({ ref: h.refs.get(el) }); return; }
    if (h.back && h.back.has(el)) { this.anchor(el); const n = solid(el.textContent); this.count.read += n; this.count.marks += n; return; }
    if (css.display === 'none' || el.hasAttribute('hidden') || (css.visibility === 'hidden' && !css.display)) { this.anchors(el); this.lose(el, 'hidden'); return; }
    const types = typesOf(el), cls = classOf(el), pg = pageLabel(el, types, cls);
    if (pg !== null) { const n = solid(el.textContent); this.count.read += n; this.count.marks += n; this.anchors(el); const i = h.page ? h.page(pg) : -1; if (i >= 0) this.runs.push({ pg: i }); return; }
    if (/\s(line ?num(ber)?|lnum|lineno|linenum)\s/.test(words(cls)) && /^\W*\d{1,5}\W*$/.test(el.textContent)) { const n = solid(el.textContent); this.count.read += n; this.count.marks += n; this.runs.push({ raw: `<i class="vn" data-n="${el.textContent.replace(/\D/g, '')}"></i>`, t: '' }); return; }

    switch (tag) {
      case 'br': this.anchor(el); this.br(); return;
      case 'wbr': case 'col': case 'colgroup': case 'rp': return;
      case 'img': case 'image': this.anchor(el); this.image(el, st); return;
      case 'svg': this.anchor(el); this.drawing(el, st); return;
      case 'math': this.anchor(el); this.math(el, st, css); return;
      case 'table': this.flush(st); this.anchor(el); this.table(el, st); this.flush(st); return;
      case 'hr': this.flush(st); this.anchor(el); this.blocks.push({ k: 'hr', runs: [] }); return;
      case 'rt': this.text('\uff08', st, true); this.children(el, st); this.text('\uff09', st, true); return;
      case 'q': { const d = (st.q || 0) % 2; this.text(d ? '‘' : '“', st, true); this.children(el, { ...this.inlineState(el, st, tag, css), q: (st.q || 0) + 1 }); this.text(d ? '’' : '”', st, true); return; }
    }

    const d = css.display || '', known = BLOCK.has(tag), block = d ? /^(block|list-item|flex|grid|flow-root|table)/.test(d) && !(tag === 'a' && !el.querySelector('p,div,h1,h2,h3,h4')) || (known && !/^inline/.test(d)) : known;
    if (!block) { const s = this.inlineState(el, st, tag, css); this.anchor(el); if (s.cell) this.text(' ', st); this.children(el, s); return; }
    if (!known && /^(span|i|em|b|strong|small|cite|a|abbr|time|label)$/.test(tag) && !el.querySelector('p,div,h1,h2,h3,h4,h5,ul,ol,table')) {       // a line of verse or of a title page
      const s = this.inlineState(el, st, tag, css); s.ind = st.ind + em(css['margin-left']) + em(css['padding-left']) + em(css['text-indent']) + classIndent(cls, css);
      this.need = Math.max(this.need, 1); this.soft = true; this.anchor(el); this.children(el, s); this.need = Math.max(this.need, 1); this.soft = true; return;
    }

    this.flush(st);
    const s = this.blockState(el, st, tag, css, types, cls), n0 = this.blocks.length;
    this.anchor(el);
    if (tag === 'ul' || tag === 'ol' || tag === 'menu' || tag === 'dir') this.lists.push({ n: (parseInt(el.getAttribute('start'), 10) || 1) - 1, type: listType(tag, el, css), step: el.hasAttribute('reversed') ? -1 : 1 });
    if (tag === 'li') { const l = this.lists.at(-1); if (l) { const v = parseInt(el.getAttribute('value'), 10); l.n = v || l.n + l.step; s.li = { m: marker(css['list-style-type'] || l.type, l.n, this.lists.length - 1), l: this.lists.length - 1 }; } else s.li = { m: '•', l: 0 }; }
    this.children(el, s);
    this.flush(s);
    if (tag === 'ul' || tag === 'ol' || tag === 'menu' || tag === 'dir') this.lists.pop();
    if (this.blocks.length === n0 && /^(p|div|center)$/.test(tag) && !el.firstElementChild?.localName.match(/^(p|div|img|section|table)$/) && !el.querySelector('img')) this.blocks.push({ k: 'gap', runs: [] });
  }
  anchors(el) { this.anchor(el); for (const x of el.querySelectorAll('[id],a[name]')) this.anchor(x); }

  inlineState(el, st, tag, css) {
    let f = st.f, s = st;
    if (tag === 'b' || tag === 'strong') f |= B; else if (/^(i|em|cite|dfn|var)$/.test(tag)) f |= I; else if (/^(code|kbd|samp|tt)$/.test(tag)) f |= CODE;
    else if (tag === 'sup') f |= SUP; else if (tag === 'sub') f |= SUB; else if (tag === 'u') f |= U; else if (/^(s|strike|del)$/.test(tag)) f |= S;
    f = cssFlags(f, css, tag);
    if (f !== st.f) s = { ...s, f };
    if (tag === 'a' && el.hasAttribute('href')) { const l = this.h.link ? this.h.link(el.getAttribute('href')) : null; if (l) s = { ...s, u: l.u, to: l.to }; }
    if (tag === 'span' && el.getAttribute('class') === 'tp' && st.kind === 'toc') s = { ...s, tp_: 1 };
    const lang = (el.getAttribute('lang') || el.getAttribute('xml:lang') || '').toLowerCase(); if (lang && lang !== (st.lang || this.lang)) s = { ...s, lang: same(lang, this.lang) ? '' : lang };
    if (/^(td|th)$/.test(tag)) s = { ...s, cell: true };
    return s;
  }

  blockState(el, st, tag, css, types, cls) {
    const s = { ...this.inlineState(el, st, tag, css), tag, par: el.parentNode, own: el, li: st.li, up: st }, w = words(cls), ml = em(css['margin-left']) + em(css['padding-left']), mr = em(css['margin-right']), ti = em(css['text-indent']);
    const list = /^(ul|ol|li|dl|dd|menu|dir|body)$/.test(tag);
    s.ind = list ? st.ind : st.ind + ml; s.first = ti; s.top = em(css['margin-top']);
    const al = css['text-align'] || (el.getAttribute('align') || '').toLowerCase(); if (tag === 'center' || al === 'center') s.align = 'center'; else if (al === 'right' || al === 'end') s.align = 'right'; else if (al) s.align = '';
    s.size = css['font-size'] ? em(css['font-size'].endsWith('%') ? parseFloat(css['font-size']) / 100 + 'em' : css['font-size']) : 0;
    const h = /^h([1-6])$/.exec(tag);
    if (el.hasAttribute('data-m')) { s.kind = 'li'; s.li = { m: el.getAttribute('data-m'), l: +el.getAttribute('data-l') || 0, cont: el.getAttribute('data-m') === '' }; }
    else if (el.hasAttribute('data-toc')) { s.kind = 'toc'; s.toc = true; s.li = { m: undefined, l: +el.getAttribute('data-toc') || 0 }; }
    else if (h) { s.kind = 'h'; s.level = +h[1]; s.f &= ~B; }
    else if (/\bheading\b/.test(types) && el.getAttribute('aria-level')) { s.kind = 'h'; s.level = Math.min(6, +el.getAttribute('aria-level') || 2); s.f &= ~B; }
    else if (st.kind === 'h') { /* a block inside a heading stays heading */ }
    else if (tag === 'pre') { s.pre = !/\s(poem|poetry|verse)\s/.test(w); s.kind = s.pre ? 'pre' : 'verse'; s.keep = !s.pre; }
    else if (tag === 'figcaption' || tag === 'caption' || CAP.test(w)) s.kind = 'cap';
    else if (!st.toc && (/\bepigraph\b/.test(types) || EPI.test(w))) { s.kind = 'epi'; s.epi = true; if (VERSE_T.test(types)) s.kind = 'verse'; }
    else if (VERSE_T.test(types) || (VERSE.test(w) && !/^(li|body)$/.test(tag))) s.kind = 'verse';
    else if (tag === 'hgroup' || (tag === 'header' && st.kind !== 'h')) s.hgroup = tag === 'hgroup';
    else if (st.hgroup && tag === 'p') { s.kind = 'h'; s.level = st.hl || 2; s.sub = true; s.f &= ~B; }
    else if (tag === 'blockquote' || (QUOTE.test(w) && !/^(body|section|article|span)$/.test(tag))) { if (st.kind !== 'verse') s.kind = st.epi ? 'epi' : 'quote'; }
    else if (tag === 'li') s.kind = st.toc ? 'toc' : 'li';
    else if (tag === 'dt') { s.kind = 'p'; s.dt = true; s.f |= B; } else if (tag === 'dd') { s.kind = 'li'; s.li = { m: '', l: Math.max(0, this.lists.length) }; }
    else if (tag === 'address') s.kind = 'p';
    else if (/^(p|div)$/.test(tag) && st.kind === 'p') {
      if (ml >= 1.4 && ti <= -0.7 * ml && tag === 'p') s.kind = 'bib';
      else if (ml >= 1.4 && mr >= 0.9 && !s.align) s.kind = 'quote';
    }
    if (/^(quote|epi|verse)$/.test(st.kind) && (tag === 'footer' || ATTR.test(w) || ATTR_T.test(types) || (tag === 'p' && el.children.length === 1 && el.firstElementChild.localName === 'cite' && el.firstElementChild.textContent.trim() === el.textContent.trim()))) s.kind = 'cite';
    if (/\b(toc|landmarks)\b/.test(types) || (/^(nav|div|section|ul|ol)$/.test(tag) && /\s(toc|contents|table of contents)\s/.test(w))) s.toc = true;
    if (/\b(endnotes|rearnotes|footnotes|notes)\b/.test(types) || (/^(div|section|ol|ul|aside)$/.test(tag) && /\s(footnotes?|endnotes?|notes|references)\s/.test(w))) s.notes = true;
    if (BIB_T.test(types) || (BIB.test(w) && !/^h/.test(tag))) { s.bib = true; }
    if (s.bib && /^(li|p|div)$/.test(tag) && /^(p|li|bib)$/.test(s.kind)) s.kind = 'bib';
    if (s.kind === 'p' && st.toc && tag === 'p') s.kind = 'toc';
    if (/\b(titlepage|halftitlepage)\b/.test(types) || (/^(div|section|body)$/.test(tag) && /\s(title ?page|titlepage|halftitle)\s/.test(w))) s.tp = true;
    if (s.kind === 'p' && /^(p|div)$/.test(tag)) { if (HEAD.test(w)) s.headish = w; if (BY.test(w)) s.by = true; }
    return s;
  }

  /** Before anything visible is added: pending line breaks become real. */
  lineUp(st) {
    if (this.need && this.runs.some(r => r.s !== undefined || r.raw || r.img !== undefined || r.ref)) {
      if (this.need > 1 && !this.soft && st.kind !== 'h' && !st.keep) { const n = this.need; this.flush(st); if (st.kind === 'verse' && n > 1) this.blocks.push({ k: 'gap', runs: [], soft: 1 }); }
      else { const t = this.runs.at(-1); if (t.s !== undefined) t.s = t.s.replace(/ +$/, ''); for (let k = 0; k < Math.min(this.need, st.keep ? 9 : 1); k++) this.runs.push({ br: 1 }); }
      this.sp = true;
    }
    this.need = 0; this.soft = false;
  }
  br() { if (this.soft) { this.soft = false; this.need = 1; } else this.need++; }

  text(data, st, made) {
    if (made) this.count.made = (this.count.made || 0) + solid(data); else this.count.read += solid(data);
    let s = data.replace(/[\u00ad\ufeff\u2060]/g, '');
    if (st.pre || st.keep) {
      s = s.replace(/\r\n?/g, '\n').replace(/\t/g, '    '); if (!this.runs.some(r => r.s)) s = s.replace(/^\n+/, ''); if (!s) return;
      if (st.keep) { s.split('\n').forEach((l, i) => { if (i) this.need++; const t = l.replace(/^\s+/, ''); if (t) { this.lineUp(st); this.runs.push({ s: t.replace(/\s+/g, ' '), f: st.f, u: st.u, to: st.to, lang: st.lang, em: (l.length - t.length) * 0.5 }); } }); return; }
      this.runs.push({ s, f: st.f & ~CODE, u: st.u, to: st.to, lang: st.lang, raw_: 1 }); this.sp = false; return;
    }
    s = s.replace(/[ \t\r\n\f\v]+/g, ' ');
    if (this.need && s.trim()) this.lineUp(st);
    if (this.sp || this.need) s = s.replace(/^ +/, '');
    if (!s) return;
    const r = { s, f: st.f, u: st.u, to: st.to, lang: st.lang }; if (st.tp_) { this.runs.push({ raw: `<span class="tp">${esc(s.trim())}</span>`, t: s.trim() }); this.sp = false; return; }
    if (this.runs.at(-1)?.br || !this.runs.some(x => x.s !== undefined)) { r.em = st.ind + (st.own && !this.runs.some(x => x.br) && st.kind === 'verse' ? st.first || 0 : 0); const lead = /^[\u00a0\u2000-\u200a\u3000]+/.exec(s); if (lead && s.length > lead[0].length) { r.em += [...lead[0]].reduce((n, c) => n + (c === '\u2003' || c === '\u3000' ? 1 : 0.5), 0); r.s = s.slice(lead[0].length); r.lead = 1; } }
    this.runs.push(r); this.sp = / $/.test(s);
  }

  image(el, st) {
    const src = el.getAttribute('src') || el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || el.getAttribute('xlink:href') || el.getAttribute('data-src') || '';
    const alt = (el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim(), a = src && this.h.asset ? this.h.asset(src, el) : null;
    if (!a) { if (!/^(data:image\/gif|about:)/.test(src) && (alt.length > 2 || /^https?:/.test(src)) && !(+el.getAttribute('width') < 3 && el.hasAttribute('width'))) { this.lineUp(st); this.runs.push({ gone: src.slice(0, 500), alt }); } return; }
    this.lineUp(st); this.runs.push({ img: a.id, alt, w: a.w, h: a.h }); this.sp = false;
  }

  drawing(el, st) {
    const im = el.querySelector('image');
    if (im && !el.querySelector('path,text,rect,circle,line,polygon,polyline,ellipse')) { this.image(im, st); return; }
    if (!this.h.drawing) return; const a = this.h.drawing(el); if (a) { this.lineUp(st); this.runs.push({ img: a.id, alt: (el.querySelector('title') || {}).textContent || '', w: a.w, h: a.h }); this.count.read += solid(el.textContent); this.count.marks += solid(el.textContent); this.sp = false; }
  }

  math(el, st, css) {
    this.lineUp(st);
    const raw = mathml(el), t = textOf(raw), had = solid(el.textContent), has = solid(t); this.count.read += had; if (has > had) this.count.made = (this.count.made || 0) + has - had; else this.count.marks += had - has;
    this.runs.push({ raw, t, math: 1, big: el.getAttribute('display') === 'block' || css.display === 'block' }); this.sp = false;
  }

  /** A cell, a note or a caption as one stretch of inline markup. */
  within(el, st, opts = {}) {
    const w = new Walker(opts.host || this.h); w.css = this.css; w.lists = []; w.lang = this.lang; w.count = this.count; w.aside = this.aside;
    const s = { f: 0, kind: 'p', ind: 0, lang: st ? st.lang : '', align: '', par: el, tag: 'td' };
    w.children(el, s); w.flush(s); return w.blocks.filter(b => b.k !== 'gap');
  }

  table(el, st) {
    const rows = [...el.querySelectorAll('tr')].filter(r => r.closest('table') === el), cells = rows.map(r => [...r.children].filter(c => /^(td|th)$/i.test(c.localName)));
    const cols = Math.max(0, ...cells.map(c => c.reduce((n, x) => n + (parseInt(x.getAttribute('colspan'), 10) || 1), 0))), big = cells.flat().some(c => c.textContent.length > 1500);
    const cap = [...el.children].find(c => c.localName === 'caption'); if (cap) this.element(cap, st);
    if (cols <= 1 || el.querySelector('table') || (big && cols <= 3) || (el.getAttribute('role') === 'presentation' && el.querySelector('p,div,h1,h2,h3'))) {        // a table used for layout: read it cell by cell
      for (const c of cells.flat()) { this.flush(st); this.anchor(c); const s = { ...st, tag: 'div', par: el, own: c }; this.children(c, s); this.flush(s); } return;
    }
    const out = [], plainText = []; let head = true, imgs = 0;
    rows.forEach((r, i) => {
      const isHead = head && cells[i].every(c => c.localName === 'th') || r.closest('thead'); if (!isHead) head = false;
      const tds = cells[i].map(c => {
        const css = this.css.get(c) || NONE, al = css['text-align'] || (c.getAttribute('align') || '').toLowerCase(), k = al === 'center' ? ' class="c"' : al === 'right' ? ' class="r"' : '';
        const span = ['colspan', 'rowspan'].map(a => { const v = Math.min(60, parseInt(c.getAttribute(a), 10) || 1); return v > 1 ? ` ${a}="${v}"` : ''; }).join(''), t = c.localName === 'th' ? 'th' : 'td';
        const bs = this.within(c, st); imgs += bs.reduce((n, b) => n + b.runs.filter(x => x.img !== undefined).length, 0);
        return { open: `<${t}${k}${span}>`, close: `</${t}>`, bs };
      });
      out.push({ head: !!isHead, tds });
    });
    if (!rows.length) return;
    this.blocks.push({ k: 'table', runs: this.runs.filter(r => r.id !== undefined || r.pg !== undefined), rows: out, cols, li: st.li }); this.reset();
  }

  flush(st) {
    const r = this.runs; while (r.length && (r.at(-1).br || (r.at(-1).s !== undefined && !r.at(-1).s.trim() && !st.pre))) r.pop();
    const last = r.findLast(x => x.s !== undefined); if (last && r.at(-1) === last) last.s = st.pre ? last.s.replace(/\s+$/, '') : last.s.replace(/ +$/, '');
    const shown = r.filter(x => x.s !== undefined ? x.s.replace(/[\s\u00a0]/g, '') : x.raw || x.ref !== undefined || x.img !== undefined || x.gone !== undefined);
    if (!shown.length) { this.runs = r.filter(x => x.id !== undefined || x.pg !== undefined); this.sp = true; this.need = 0; this.soft = false; return; }
    this.reset();
    if (shown.every(x => x.img !== undefined || x.gone !== undefined)) {
      let carry = [];
      for (const x of r) { if (x.img !== undefined || x.gone !== undefined) { this.blocks.push({ k: 'fig', t: x.img !== undefined ? 'img' : 'gone', a: x.img, src: x.gone, alt: x.alt, w: x.w, h_: x.h, runs: carry, own: st.own, li: st.li }); carry = []; } else if (x.id !== undefined || x.pg !== undefined) carry.push(x); }
      this.runs = carry; return;
    }
    const b = { k: st.kind, runs: r, par: st.par, own: st.own, tag: st.tag };
    if (st.kind === 'h') { b.l = st.level || 2; if (st.sub) b.sub = 1; if (st.up && st.up.hgroup) st.up.hl = b.l; }
    if (st.li && (st.kind === 'li' || st.kind === 'bib' || st.kind === 'toc')) { b.m = st.li.used ? '' : st.li.m; b.l = st.li.l; if ((st.li.used || st.li.cont) && st.kind === 'li') b.c = 1; st.li.used = true; }
    if (st.kind === 'toc' && !st.li) b.l = 0;
    if (st.align && st.kind !== 'h') b.a = st.align;
    for (const k of ['headish', 'by', 'tp', 'notes', 'dt', 'top', 'size', 'epi']) if (st[k]) b['_' + k] = st[k];
    this.blocks.push(b);
  }
}

const same = (a, b) => a && b && a.split('-')[0] === b.split('-')[0];
const listType = (tag, el, css) => css['list-style-type'] || (tag === 'ol' ? { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' }[el.getAttribute('type')] || 'decimal' : 'bullet');
function classIndent(cls, css) { if (css['padding-left'] || css['margin-left'] || css['text-indent']) return 0; const m = /(?:^|\s)(?:i|in|ind|indent)-?(\d{1,2})(?:\s|$)/.exec(cls); return m ? +m[1] : 0; }

function cssFlags(f, css, tag) {
  const st = css['font-style'], w = css['font-weight'], v = css['font-variant-caps'], va = css['vertical-align'], td = css['text-decoration-line'], ff = css['font-family'];
  if (st) f = /italic|oblique/.test(st) ? f | I : st === 'normal' ? f & ~I : f;
  if (w) f = /bold|[6-9]00/.test(w) ? f | B : /normal|[1-5]00/.test(w) ? f & ~B : f;
  if (v) f = v === 'small-caps' ? f | SC : v === 'all-small-caps' ? f | ASC : v === 'normal' ? f & ~(SC | ASC) : f;
  if (va === 'super') f |= SUP; else if (va === 'sub') f |= SUB; else if (va === 'baseline') f &= ~(SUP | SUB);
  if (td && tag !== 'a') { if (/underline/.test(td)) f |= U; if (/line-through/.test(td)) f |= S; }
  if (ff && /monospace/.test(ff) && tag !== 'pre') f |= CODE;
  return f;
}

/* MathML is copied element by element from a fixed list, which also makes it safe. */
const M_TAGS = new Set('math mi mn mo ms mtext mspace mrow mfrac msqrt mroot mstyle merror mpadded mphantom mfenced menclose msub msup msubsup munder mover munderover mmultiscripts mprescripts none mtable mtr mtd mlabeledtr maction semantics'.split(' '));
const M_ATTR = new Set('display mathvariant stretchy fence separator accent accentunder linethickness columnalign rowalign columnspacing rowspacing columnlines rowlines frame rowspan columnspan lspace rspace minsize maxsize displaystyle scriptlevel largeop movablelimits symmetric form width height depth voffset notation dir open close separators bevelled'.split(' '));
export function mathml(el) {
  const tag = el.localName; if (!M_TAGS.has(tag)) return '';
  let a = ''; for (const at of el.attributes) if (M_ATTR.has(at.localName) && !at.prefix) a += ` ${at.localName}="${escA(at.value)}"`;
  if (tag === 'mfenced') { const kids = [...el.children].map(mathml), sep = (el.getAttribute('separators') ?? ',').trim(); return `<mrow><mo>${esc(el.getAttribute('open') ?? '(')}</mo>${kids.map((k, i) => (i && sep ? `<mo>${esc(sep[Math.min(i - 1, sep.length - 1)])}</mo>` : '') + k).join('')}<mo>${esc(el.getAttribute('close') ?? ')')}</mo></mrow>`; }
  let h = ''; for (const n of el.childNodes) { if (n.nodeType === 1) h += mathml(n); else if (n.nodeType === 3 && /^(mi|mn|mo|ms|mtext)$/.test(tag)) h += esc(n.data.replace(/\s+/g, ' ')); }
  return `<${tag}${a}>${h}</${tag}>`;
}
