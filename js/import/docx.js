/* Word documents. WordprocessingML is rewritten as clean HTML that says what each paragraph is, and the shared walker
 * does the rest, so notes, verse, lists and tables behave exactly as in the other formats. */
import { Zip, resolvePath } from './zip.js';
import { parseXml, all, one, breather, isRtl } from './markup.js';
import { Styles } from './style.js';
import { Walker, solid, marker } from './walk.js';
import { findNotes, noteHtml } from './notes.js';
import { finish } from './finish.js';
import { sniffImage } from './images.js';
import { ImportError, tally, textFromHtml } from './epub.js';
import { esc, escA, textOf, lost } from './inline.js';
import { omml } from './omml.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', W2 = 'http://purl.oclc.org/ooxml/wordprocessingml/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const at = (e, n) => e ? e.getAttributeNS(W, n) ?? e.getAttributeNS(W2, n) ?? e.getAttribute('w:' + n) ?? e.getAttribute(n) : null, rid = (e, n) => e.getAttributeNS(R, n) || e.getAttribute('r:' + n) || '';
const kids = (e, n) => e ? [...e.children].filter(c => c.localName === n) : [], kid = (e, n) => kids(e, n)[0] || null;
const flag = (p, n) => { const e = kid(p, n); return e ? !/^(0|false|off|none)$/i.test(at(e, 'val') || '') : undefined; };
const WING = { 'f0fc': '✓', 'f0fb': '✗', 'f0a7': '▪', 'f0b7': '•', 'f0d8': '➢', 'f0e0': '→', 'f0df': '←', 'f0e8': '➔', 'f04a': '☺', 'f0a8': '◻', 'f0fe': '☑' };
const SYMBOL = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ';

function runProps(p) {
  if (!p) return {}; const o = {}; for (const k of ['b', 'i', 'caps', 'smallCaps', 'strike', 'dstrike', 'vanish']) { const v = flag(p, k); if (v !== undefined) o[k] = v; }
  const u = at(kid(p, 'u'), 'val'); if (u) o.u = u !== 'none'; const va = at(kid(p, 'vertAlign'), 'val'); if (va) o.va = va; const sz = at(kid(p, 'sz'), 'val'); if (sz) o.sz = +sz;
  const f = kid(p, 'rFonts'); if (f) { const n = at(f, 'ascii') || at(f, 'hAnsi'); if (n) o.font = n; } const l = at(kid(p, 'lang'), 'val'); if (l) o.lang = l; const s = at(kid(p, 'rStyle'), 'val'); if (s) o.style = s; return o;
}
function paraProps(p) {
  if (!p) return {}; const o = {}, s = at(kid(p, 'pStyle'), 'val'); if (s) o.style = s;
  const ol = at(kid(p, 'outlineLvl'), 'val'); if (ol !== null && ol !== undefined) o.outline = +ol; const jc = at(kid(p, 'jc'), 'val'); if (jc) o.jc = jc;
  const ind = kid(p, 'ind'); if (ind) { const v = n => { const x = at(ind, n); return x === null || x === undefined ? undefined : parseInt(x, 10); }; o.left = v('left') ?? v('start'); o.right = v('right') ?? v('end'); const h = v('hanging'), f = v('firstLine'); if (h !== undefined) o.first = -h; else if (f !== undefined) o.first = f; for (const k of ['left', 'right']) if (o[k] === undefined) delete o[k]; }
  const n = kid(p, 'numPr'); if (n) { o.num = at(kid(n, 'numId'), 'val'); const l = at(kid(n, 'ilvl'), 'val'); if (l !== null && l !== undefined) o.lvl = +l; } const bd = flag(p, 'bidi'); if (bd !== undefined) o.bidi = bd; const sp = kid(p, 'spacing'); if (sp && at(sp, 'before')) o.before = +at(sp, 'before'); return o;
}

export async function readDocx(bytes, { name = '', progress = () => {} } = {}) {
  let zip; try { zip = new Zip(bytes); } catch { throw new ImportError('damaged', 'This Word file is damaged: its contents cannot be unpacked.'); }
  const relsOf = p => { const out = new Map(), t = zip.text(p.replace(/([^/]+)$/, '_rels/$1.rels')), d = t && parseXml(t); if (d) for (const r of all(d, 'Relationship')) out.set(r.getAttribute('Id'), { type: (r.getAttribute('Type') || '').split('/').pop(), target: r.getAttribute('Target') || '', out: r.getAttribute('TargetMode') === 'External' }); return out; };
  const rootRels = (() => { const t = zip.text('_rels/.rels'), d = t && parseXml(t); return d ? all(d, 'Relationship') : []; })(), mainRel = rootRels.find(r => /officeDocument$/.test(r.getAttribute('Type') || '')), main = (mainRel && mainRel.getAttribute('Target') || 'word/document.xml').replace(/^\//, '');
  const text = zip.text(main), doc = text && parseXml(text); if (!doc) throw new ImportError(zip.find('EncryptedPackage') ? 'locked' : 'damaged', 'This Word file has no readable document inside.');
  const rels = relsOf(main), part = type => { const r = [...rels.values()].find(x => x.type === type && !x.out); const t = r && zip.text(resolvePath(main, r.target)); return t ? { doc: parseXml(t), path: resolvePath(main, r.target) } : null; };
  progress(0.1);

  // styles, resolved through their parents
  const styles = new Map(), sx = part('styles'); let base = {};
  if (sx && sx.doc) {
    for (const s of all(sx.doc, 'style')) styles.set(at(s, 'styleId'), { name: (at(kid(s, 'name'), 'val') || '').toLowerCase(), base: at(kid(s, 'basedOn'), 'val'), type: at(s, 'type'), def: at(s, 'default') === '1', p: paraProps(kid(s, 'pPr')), r: runProps(kid(s, 'rPr')) });
    const dd = all(sx.doc, 'rPrDefault')[0]; if (dd) base = runProps(kid(dd, 'rPr'));
  }
  const chain = id => { const out = []; for (let s = styles.get(id), n = 0; s && n < 12; s = styles.get(s.base), n++) out.unshift(s); return out; }, memo = new Map();
  const look = id => { if (!memo.has(id)) { const c = chain(id); memo.set(id, { names: c.map(s => s.name), p: Object.assign({}, ...c.map(s => s.p)), r: Object.assign({}, ...c.map(s => s.r)) }); } return memo.get(id); };
  const normal = [...styles.entries()].find(([, s]) => s.def && s.type === 'paragraph'), normalLook = normal ? look(normal[0]) : { names: [], p: {}, r: {} }, bodySize = normalLook.r.sz || base.sz || 22;

  // numbering
  const abs = new Map(), nums = new Map(), nx = part('numbering');
  if (nx && nx.doc) {
    for (const a of all(nx.doc, 'abstractNum')) abs.set(at(a, 'abstractNumId'), kids(a, 'lvl').map(l => ({ fmt: at(kid(l, 'numFmt'), 'val') || 'decimal', text: at(kid(l, 'lvlText'), 'val') || '', start: +(at(kid(l, 'start'), 'val') || 1), style: at(kid(l, 'pStyle'), 'val') })));
    for (const n of all(nx.doc, 'num')) { const a = at(kid(n, 'abstractNumId'), 'val'), over = new Map(kids(n, 'lvlOverride').map(o => [+at(o, 'ilvl'), +(at(kid(o, 'startOverride'), 'val') || 0)])); nums.set(at(n, 'numId'), { a, lv: abs.get(a) || [], over, c: [] }); }
  }
  const counters = new Map();
  const numberFor = (id, l) => {
    const n = nums.get(id); if (!n || !n.lv[l]) return null; const lv = n.lv[l], c = counters.get(n.a) || counters.set(n.a, []).get(n.a);
    if (n.over.has(l) && !n.used) { c[l] = n.over.get(l) - 1; n.used = true; } c[l] = c[l] === undefined ? lv.start : c[l] + 1; c.length = l + 1; for (let k = 0; k < l; k++) if (c[k] === undefined) c[k] = n.lv[k] ? n.lv[k].start : 1;
    if (lv.fmt === 'bullet') { const t = lv.text; return ['•', '◦', '▪'][Math.min(2, l)] && (/^[\uf000-\uf0ff]$/.test(t) ? WING[t.charCodeAt(0).toString(16)] || '•' : t === 'o' ? '◦' : t || '•'); } if (lv.fmt === 'none') return '';
    const f = { decimal: 'decimal', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' };
    return lv.text.replace(/%(\d)/g, (m, d) => { const k = +d - 1; return marker(f[(n.lv[k] || lv).fmt] || 'decimal', c[k] ?? 1, 0).replace(/\.$/, ''); });
  };

  const aside = [], state = { page: 1, breaks: all(doc, 'lastRenderedPageBreak').length > 0, notes: [], field: [], charts: 0, gone: 0, del: 0 };
  const pageMark = () => `<span role="doc-pagebreak" title="${++state.page}"></span>`;
  const comments = part('comments'); if (comments && comments.doc) for (const c of all(comments.doc, 'comment')) { const t = c.textContent.trim(); if (t) aside.push({ s: `${at(c, 'author') || 'Reviewer'}: ${t}`, why: 'comment', n: solid(t) }); }

  const wrap = (s, p) => {
    if (!s) return ''; let h = s; const st = p.style ? look(p.style) : null; const o = { ...(st ? st.r : {}), ...p }, nm = st ? st.names.join(' ') : '';
    if (o.vanish) { aside.push({ s: textOf(s), why: 'hidden', n: solid(textOf(s)) }); return ''; }
    if (o.caps) h = `<span style="font-variant-caps:normal">${h.replace(/>([^<]*)|^([^<]*)/g, (m, a, b) => a !== undefined ? '>' + a.toLocaleUpperCase() : (b || '').toLocaleUpperCase())}</span>`; if (o.smallCaps) h = `<span style="font-variant-caps:small-caps">${h}</span>`;
    if (/code|verbatim|typewriter/.test(nm) || /^(courier|consolas|menlo|monaco|lucida console)/i.test(p.font || '')) h = `<code>${h}</code>`;
    if (o.va === 'superscript') h = `<sup>${h}</sup>`; else if (o.va === 'subscript') h = `<sub>${h}</sub>`;
    if (o.u) h = `<u>${h}</u>`; if (o.strike || o.dstrike) h = `<s>${h}</s>`; if (o.i) h = `<i>${h}</i>`; if (o.b) h = `<b>${h}</b>`; return h;
  };

  /** Inline content of a paragraph; floating boxes found on the way are returned separately. */
  function inline(p, dflt, ctx) {
    let h = '', any = 0;
    const link = (href, inside) => href && inside ? `<a href="${escA(href)}">${inside}</a>` : inside;
    const walk = e => {
      let out = '';
      for (const c of e.children) {
        switch (c.localName) {
          case 'r': out += run(c); break;
          case 'hyperlink': { const id = rid(c, 'id'), a = at(c, 'anchor'), r = id && ctx.rels.get(id); const u = r ? r.target + (a ? '#' + a : '') : a ? '#' + a : ''; const inside = walk(c); out += link(u, inside); break; }
          case 'ins': case 'smartTag': case 'sdt': case 'sdtContent': case 'dir': case 'bdo': case 'customXml': case 'moveTo': out += walk(c); break;
          case 'fldSimple': { const m = /HYPERLINK\s+(?:\\l\s+)?"([^"]+)"/.exec(at(c, 'instr') || ''); out += m ? link(/\\l/.test(at(c, 'instr')) ? '#' + m[1] : m[1], walk(c)) : walk(c); break; }
          case 'del': case 'moveFrom': { const t = all(c, 'delText').map(x => x.textContent).join(''); if (t.trim()) { aside.push({ s: t, why: 'tracked deletion', n: solid(t) }); state.del++; } break; }
          case 'bookmarkStart': { const n = at(c, 'name'); if (n && n !== '_GoBack') out += `<a id="${escA(n)}"></a>`; break; }
          case 'oMath': out += omml(c, false); any++; break; case 'oMathPara': out += kids(c, 'oMath').map(m => omml(m, true)).join(''); any++; break;
          case 'AlternateContent': { const w = kid(c, 'Choice') || kid(c, 'Fallback'); if (w) out += walk(w); break; }
        }
      }
      return out;
    };
    const run = r => {
      const props = { ...dflt, ...runProps(kid(r, 'rPr')) }; let s = '', tail = '';
      const flush = () => { const t = wrap(s, props); s = ''; return t; }; let out = '';
      const each = list => { for (const c of list) switch (c.localName) {
        case 't': s += esc(/^(symbol|wingdings)/i.test(props.font || '') ? [...c.textContent].map(x => sym(x.charCodeAt(0), props.font)).join('') : c.textContent); break;
        case 'tab': s += h || out || s ? (ctx.toc ? '\u0001' : ' \u2003') : ''; break; case 'ptab': s += ctx.toc ? '\u0001' : ' '; break;
        case 'br': if (at(c, 'type') === 'page') { if (!state.breaks) state.hard = true; } else if (at(c, 'type') !== 'column') { out += flush() + '<br>'; } break; case 'cr': out += flush() + '<br>'; break;
        case 'lastRenderedPageBreak': out += flush() + pageMark(); break; case 'noBreakHyphen': s += '\u2011'; break; case 'softHyphen': break;
        case 'sym': s += esc(sym(parseInt(at(c, 'char') || '0', 16), at(c, 'font') || '')); break;
        case 'footnoteReference': case 'endnoteReference': { const k = (c.localName[0] === 'f' ? 'fn' : 'en') + at(c, 'id'); if (!state.notes.includes(k)) state.notes.push(k); out += flush() + `<a role="doc-noteref" href="#${k}">${state.notes.indexOf(k) + 1}</a>`; break; }
        case 'fldChar': { const t = at(c, 'fldCharType'); if (t === 'begin') state.field.push({ i: '' }); else if (t === 'separate') { const f = state.field.at(-1); if (f) { f.sep = true; const m = /HYPERLINK\s+(\\l\s+)?"([^"]+)"/.exec(f.i); if (m) { f.open = true; out += flush() + `<a href="${escA((m[1] ? '#' : '') + m[2])}">`; } } } else { const f = state.field.pop(); if (f && f.open) out += flush() + '</a>'; } break; }
        case 'instrText': { const f = state.field.at(-1); if (f && !f.sep) f.i += c.textContent; break; }
        case 'drawing': case 'pict': case 'object': out += flush() + picture(c); break;
        case 'AlternateContent': { const w = kid(c, 'Choice') || kid(c, 'Fallback'); if (w) each(w.children); break; }
      } };
      each(r.children); return out + flush() + tail;
    };
    const picture = d => {
      let o = ''; const pr = all(d, 'docPr')[0], alt = (pr && (pr.getAttribute('descr') || pr.getAttribute('title')) || '').replace(/\s+/g, ' ');
      for (const b of [...all(d, 'blip').map(x => rid(x, 'embed') || rid(x, 'link') || (one(x, 'svgBlip') && rid(one(x, 'svgBlip'), 'embed'))), ...all(d, 'imagedata').map(x => rid(x, 'id'))]) { const r = ctx.rels.get(b); if (r) o += `<img src="${escA(r.out ? r.target : 'part:' + resolvePath(ctx.path, r.target))}" alt="${escA(alt)}">`; }
      if (!o && (all(d, 'chart').length || all(d, 'relIds').length)) { state.charts++; o = `<img src="part:none" alt="${escA((all(d, 'chart').length ? 'A chart' : 'A diagram') + ' drawn by Word' + (alt ? ': ' + alt : '') + '. It appears in the original view.')}">`; }
      for (const t of all(d, 'txbxContent')) if (!t.parentElement.closest || !hasAncestor(t.parentElement, 'txbxContent', d)) ctx.boxes.push(t);
      return o;
    };
    const sym = (c, f) => { const k = (c < 0xf000 ? c + 0xf000 : c).toString(16); if (/symbol/i.test(f)) { const x = c & 0xff; if (x >= 0x61 && x <= 0x7a) return [...SYMBOL][x - 0x61]; return { 0xb7: '•', 0xae: '→', 0xac: '←', 0xb3: '≥', 0xa3: '≤', 0xb9: '≠', 0xa5: '∞', 0xb1: '±', 0xb4: '×', 0x2d: '−', 0xd7: '⋅' }[x] || (x < 0x7f && x > 0x1f ? String.fromCharCode(x) : '\ufffd'); } return WING[k] || (c >= 0xf020 && c <= 0xf07e && !/wing|webd/i.test(f) ? String.fromCharCode(c - 0xf000) : c < 0xe000 ? String.fromCharCode(c) : '▪'); };
    for (;;) { h = walk(p); break; }
    return { h, any };
  }

  const headings = all(doc, 'p').some(p => { const s = at(kid(kid(p, 'pPr'), 'pStyle'), 'val'), l = s && look(s); return l && (l.names.some(n => /^heading \d/.test(n)) || l.p.outline < 9); });
  function paragraph(p, ctx) {
    const own = paraProps(kid(p, 'pPr')), st = own.style ? look(own.style) : normalLook, o = { ...normalLook.p, ...st.p, ...own }, nm = st.names.slice().reverse(), is = re => nm.some(n => re.test(n));
    const isToc = is(/^toc \d|^(table of contents|contents)/), sub = { ...ctx, toc: isToc, boxes: [] }, dflt = { ...st.r }; delete dflt.sz; delete dflt.lang; delete dflt.font;
    const hx = nm.map(n => /^heading (\d)/.exec(n)).find(Boolean), title = is(/^title$|^book title/), subtitle = is(/^subtitle|^author$|^date$/);
    if (hx || title || subtitle) { delete dflt.b; delete dflt.i; delete dflt.caps; delete dflt.smallCaps; delete dflt.u; }
    const { h } = inline(p, dflt, sub), plainText = textOf(h.replace(/<br>/g, ' ')).trim(); let num = o.num && o.num !== '0' ? numberFor(o.num, o.lvl || 0) : null, out = '', attr = '';
    const css = []; if (o.jc === 'center') css.push('text-align:center'); else if ((o.jc === 'right' || o.jc === 'end') && !o.bidi) css.push('text-align:right'); if (css.length) attr += ` style="${css.join(';')}"`; if (o.bidi !== undefined) attr += ` dir="${o.bidi ? 'rtl' : 'ltr'}"`;
    const level = hx ? +hx[1] : own.outline !== undefined && own.outline < 9 ? own.outline + 1 : st.p.outline !== undefined && st.p.outline < 9 ? st.p.outline + 1 : 0, big = !headings && !ctx.cell && !ctx.note && plainText && plainText.length < 110 && !/[.;,:]$/.test(plainText) ? typed(p, st, bodySize) : 0;
    if (title && !ctx.note) out = `<h1 class="word-title"${attr}>${h}</h1>`;
    else if (subtitle && !ctx.note) out = `<p class="byline"${attr}>${h}</p>`;
    else if (level && plainText && !ctx.note) out = `<h${Math.min(6, level)}${attr}>${num ? esc(num) + ' ' : ''}${h}</h${Math.min(6, level)}>`;
    else if (big && !num) out = `<h${big}${attr}>${h}</h${big}>`;
    else if (isToc) { const d = +(/(\d)/.exec(nm.find(n => /^toc \d/.test(n)) || '') || [0, 1])[1] - 1, [a, b] = h.split('\u0001').length > 1 ? [h.slice(0, h.lastIndexOf('\u0001')), h.slice(h.lastIndexOf('\u0001') + 1)] : [h, '']; out = `<p data-toc="${d}">${a.replace(/\u0001/g, ' ')}${b ? ` <span class="tp">${b}</span>` : ''}</p>`; }
    else if (num !== null) out = `<p data-m="${escA(num)}" data-l="${o.lvl || 0}"${attr}>${h}</p>`;
    else if (is(/epigraph/)) out = `<div class="epigraph"><p${attr}>${h}</p></div>`; else if (is(/verse|poem|poetry/)) out = `<div class="verse"><p${attr}>${h}</p></div>`;
    else if (is(/quot|block ?text|extract|zitat/)) out = `<blockquote><p${attr}>${h}</p></blockquote>`; else if (is(/^caption|image caption|table caption/)) out = `<p class="caption"${attr}>${h}</p>`; else if (is(/bibliograph|references/)) out = `<p class="bibentry"${attr}>${h}</p>`; else if (is(/^(source code|html preformatted|plain text|code)$/)) out = `<pre>${h.replace(/<br>/g, '\n')}</pre>`;
    else if (is(/^list paragraph|^list( \d)?$|^list continue/) && ctx.list && (o.left || 0) > 100) out = `<p data-m="" data-l="${ctx.list - 1}"${attr}>${h}</p>`;
    else if (!ctx.cell && !ctx.note && (o.left || 0) >= 480 && (o.first || 0) <= -240 && plainText.length > 30) out = `<p class="bibentry"${attr}>${h}</p>`;
    else if (!ctx.cell && !ctx.note && (o.left || 0) - (normalLook.p.left || 0) >= 420 && o.jc !== 'center' && plainText.length > 60 && !(o.first < 0)) out = `<blockquote><p${attr}>${h}</p></blockquote>`;
    else out = `<p${attr}>${h}</p>`;
    ctx.list = num !== null && !level ? (o.lvl || 0) + 1 : /data-m=""/.test(out) ? ctx.list : 0;
    for (const t of sub.boxes) out += `<div class="textbox">${blocks(t, { ...ctx, list: 0 })}</div>`;
    return out;
  }
  /** Headings made by hand: a short line set entirely in bold or in larger type. */
  function typed(p, st, body) {
    let n = 0, bold = 0, z = 0; for (const r of all(p, 'r')) { const t = kids(r, 't').map(x => x.textContent).join('').trim().length; if (!t) continue; const o = { ...st.r, ...runProps(kid(r, 'rPr')) }; n += t; if (o.b) bold += t; z += t * (o.sz || body); }
    if (!n) return 0; const k = z / n / body; return k >= 1.45 ? 1 : k >= 1.15 ? 2 : bold > 0.95 * n ? 3 : 0;
  }
  function table(t, ctx) {
    const rows = kids(t, 'tr').concat(kids(t, 'sdt').flatMap(s => all(s, 'tr'))), grid = [], out = [];
    rows.forEach((r, i) => {
      let c = 0; const cells = [], head = flag(kid(r, 'trPr'), 'tblHeader');
      for (const tc of [...kids(r, 'tc'), ...kids(r, 'sdt').flatMap(s => all(s, 'tc'))]) { const p = kid(tc, 'tcPr'), span = +(at(kid(p, 'gridSpan'), 'val') || 1), vm = kid(p, 'vMerge'); if (vm && at(vm, 'val') !== 'restart') { const up = grid[c]; if (up) up.rows++; c += span; continue; } const cell = { span, rows: 1, h: blocks(tc, { ...ctx, cell: true, list: 0 }) }; if (vm) grid[c] = cell; else grid[c] = null; cells.push(cell); c += span; }
      out.push({ head, cells });
    });
    const line = (r, tag) => `<tr>${r.cells.map(c => `<${tag}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.rows > 1 ? ` rowspan="${c.rows}"` : ''}>${c.h}</${tag}>`).join('')}</tr>`, hd = out.filter(r => r.head), bd = out.filter(r => !r.head);
    return `<table>${hd.length ? `<thead>${hd.map(r => line(r, 'th')).join('')}</thead>` : ''}<tbody>${bd.map(r => line(r, 'td')).join('')}</tbody></table>`;
  }
  function blocks(e, ctx) { let h = ''; for (const c of e.children) switch (c.localName) { case 'p': h += paragraph(c, ctx); break; case 'tbl': h += table(c, ctx); break; case 'sdt': { const s = kid(c, 'sdtContent'); if (s) h += blocks(s, ctx); break; } case 'ins': case 'customXml': case 'moveTo': h += blocks(c, ctx); break; case 'AlternateContent': { const w = kid(c, 'Choice') || kid(c, 'Fallback'); if (w) h += blocks(w, ctx); break; } case 'altChunk': aside.push({ s: 'An embedded document that Word merges on opening', why: 'embedded file', n: 0 }); break; } return h; }

  const pause = breather(), bodyEl = all(doc, 'body')[0], chunks = [], ctx = { rels, path: main, boxes: [], list: 0 }, n = bodyEl ? bodyEl.children.length : 0; let i = 0;
  for (const c of bodyEl ? bodyEl.children : []) { chunks.push(blocks({ children: [c] }, ctx)); if (++i % 60 === 0) { progress(0.1 + 0.5 * i / n); await pause(); } }
  let html = (state.breaks ? '<span role="doc-pagebreak" title="1"></span>' : '') + chunks.join('');
  for (const [type, k] of [['footnotes', 'fn'], ['endnotes', 'en']]) { const x = part(type); if (!x || !x.doc) continue; const r = relsOf(x.path); for (const f of all(x.doc, type.slice(0, -1))) { const id = k + at(f, 'id'); if (!state.notes.includes(id)) continue; html += `<aside role="doc-footnote" id="${id}">${blocks(f, { rels: r, path: x.path, boxes: [], note: true, list: 0 })}</aside>`; } }

  const dom = new DOMParser().parseFromString(html, 'text/html'), core = (() => { const t = zip.text('docProps/core.xml'); return t ? parseXml(t) : null; })(), prop = nme => { const e = core && all(core, nme)[0]; return e ? e.textContent.trim() : ''; };
  const lang = (prop('language') || base.lang || normalLook.r.lang || '').toLowerCase(), assets = new Map(), byPath = new Map();
  const file = { body: dom.body, css: new Styles().resolve(dom.body), key: id => '#' + id, resolve: h => h.startsWith('#') ? h : null }, found = findNotes([file]), pages = [];
  const host = {
    want: found.want, refs: found.refs, hide: found.hide, back: found.back, key: file.key, page: l => { pages.push({ n: l }); return pages.length - 1; },
    link: h => h.startsWith('#') ? { to: h } : /^(https?|mailto):/i.test(h) ? { u: h } : null,
    asset: src => { if (!src.startsWith('part:')) return null; const p = zip.find(src.slice(5)); if (!p) return null; if (byPath.has(p)) return byPath.get(p); const b = zip.bytes(p), d = b && sniffImage(b, p); const a = d ? { id: 'a' + assets.size, type: d.type, w: d.w, h: d.h, size: b.length, bytes: () => zip.bytes(p) } : null; if (a) assets.set(a.id, a); byPath.set(p, a); return a; },
  };
  for (const im of dom.querySelectorAll('img[src^="part:"]')) if (/\.(emf|wmf|wdp|tiff?)$/i.test(im.getAttribute('src'))) { const e = /\.(\w+)$/.exec(im.getAttribute('src'))[1].toUpperCase(); im.alt = `${im.alt ? im.alt + ' ' : ''}(a picture in ${e} format, which browsers cannot show)`; state.gone++; }
  const walker = new Walker(host); walker.document(dom.body, file.css, lang); progress(0.9);
  const notes = new Map(); for (const [id, nt] of found.list) notes.set(id, { ...nt, html: noteHtml(walker, nt, { ...host, want: new Set() }) });
  const title = prop('title'), done = finish(walker.blocks, { notes, pages, title, article: true }), tb = done.blocks.find(b => b.k === 'title'), h1 = done.blocks.find(b => b.k === 'h'), sample = done.blocks.slice(0, 300).map(b => textOf(b.h)).join(' ').slice(0, 20000);
  progress(1);
  return {
    meta: { title: (tb ? textOf(tb.h) : title && !/^(document|untitled|microsoft)/i.test(title) ? title : name.replace(/\.\w+$/, '').replace(/[_]+/g, ' ') || (h1 ? textOf(h1.h) : '')).replace(/\s+/g, ' ').trim(), author: prop('creator'), lang, year: (prop('created') || '').slice(0, 4), about: textFromHtml(prop('description')).slice(0, 3000), subjects: prop('keywords') ? prop('keywords').split(/[,;]\s*/).slice(0, 10) : [] },
    ...done, assets, cover: null, rtl: isRtl(lang, sample) || all(doc, 'bidi').length > 0.5 * all(doc, 'p').length, lang, aside: [...aside, ...walker.aside], report: { count: tally(walker.count, done), media: state.charts, gone: lost(done.blocks), deletions: state.del },
  };
}
const hasAncestor = (e, n, stop) => { for (let x = e; x && x !== stop; x = x.parentElement) if (x.localName === n) return true; return false; };
