/* EPUB 2 and 3 -> the book model. */
import { Zip, resolvePath } from './zip.js';
import { parseMarkup, parseXml, all, one, breather, isRtl, typesOf } from './markup.js';
import { Styles } from './style.js';
import { Walker, solid } from './walk.js';
import { findNotes, noteHtml } from './notes.js';
import { finish } from './finish.js';
import { sniffImage } from './images.js';
import { textOf, lost } from './inline.js';

export class ImportError extends Error { constructor(code, message) { super(message); this.name = 'ImportError'; this.code = code; } }

/** Opens the package: metadata, manifest, reading order, contents. Also used by the original view. */
export function openEpub(bytes) {
  let zip; try { zip = new Zip(bytes); } catch { throw new ImportError('damaged', 'This EPUB is damaged: its archive cannot be opened.'); }
  const cont = zip.text('META-INF/container.xml'), root = cont && one(parseXml(cont), 'rootfile'), path = (root && root.getAttribute('full-path')) || zip.list().find(n => /\.opf$/i.test(n));
  const opfText = path && zip.text(path), opf = opfText && parseXml(opfText); if (!opf) throw new ImportError('damaged', 'This EPUB has no package file, so its contents cannot be found.');
  const enc = zip.text('META-INF/encryption.xml');
  if (enc) { const bad = all(parseXml(enc), 'EncryptedData').some(e => { const m = one(e, 'EncryptionMethod'), u = one(e, 'CipherReference'); return !/embedding|enc#RC/.test(m ? m.getAttribute('Algorithm') || '' : '') && /\.(x?html?|xml|opf|ncx)$/i.test(u ? u.getAttribute('URI') || '' : ''); }); if (bad) throw new ImportError('drm', 'This book is locked with DRM by the shop it came from, so no other application can open it.'); }

  const meta = one(opf, 'metadata') || opf, items = new Map(), text = n => { const e = one(meta, n); return e ? e.textContent.trim() : ''; };
  for (const i of all(opf, 'item')) if (i.getAttribute('href')) items.set(i.getAttribute('id'), { id: i.getAttribute('id'), path: resolvePath(path, i.getAttribute('href').split('#')[0]), type: (i.getAttribute('media-type') || '').toLowerCase(), props: i.getAttribute('properties') || '' });
  const spineEl = one(opf, 'spine'), spine = spineEl ? all(spineEl, 'itemref').map(r => ({ ...items.get(r.getAttribute('idref')), linear: r.getAttribute('linear') !== 'no' })).filter(i => i.path && zip.find(i.path)) : [];
  if (!spine.length) for (const i of items.values()) if (/xhtml|html/.test(i.type) && zip.find(i.path)) spine.push({ ...i, linear: true });
  if (!spine.length) throw new ImportError('damaged', 'This EPUB lists no readable chapters.');
  const refine = (el, prop) => { const id = el.getAttribute('id'); const m = id && all(meta, 'meta').find(x => x.getAttribute('refines') === '#' + id && x.getAttribute('property') === prop); return m ? m.textContent.trim() : ''; };
  const titles = all(meta, 'title'), main = titles.find(t => refine(t, 'title-type') === 'main') || titles[0], sub = titles.find(t => refine(t, 'title-type') === 'subtitle');
  const authors = all(meta, 'creator').filter(c => { const r = c.getAttribute('opf:role') || c.getAttributeNS('http://www.idpf.org/2007/opf', 'role') || refine(c, 'role'); return !r || /aut|cre/.test(r); }).map(c => c.textContent.trim()).filter(Boolean);
  const byProp = p => { const m = all(meta, 'meta').find(x => x.getAttribute('property') === p || x.getAttribute('name') === p); return m ? (m.getAttribute('content') || m.textContent).trim() : ''; };
  const coverId = byProp('cover'), cover = [...items.values()].find(i => /\bcover-image\b/.test(i.props)) || (coverId && (items.get(coverId) || [...items.values()].find(i => i.path.endsWith(coverId)))) || [...items.values()].find(i => /^image\//.test(i.type) && /cover/i.test(i.path));
  const series = byProp('belongs-to-collection') || byProp('calibre:series');
  return {
    zip, path, items, spine, cover: cover && /^image\//.test(cover.type) ? cover.path : null, fixed: byProp('rendition:layout') === 'pre-paginated', rtl: spineEl && spineEl.getAttribute('page-progression-direction') === 'rtl',
    nav: [...items.values()].find(i => /\bnav\b/.test(i.props)), ncx: items.get(spineEl ? spineEl.getAttribute('toc') : '') || [...items.values()].find(i => /dtbncx/.test(i.type) || /\.ncx$/i.test(i.path)),
    meta: {
      title: main ? main.textContent.replace(/\s+/g, ' ').trim() : '', subtitle: sub ? sub.textContent.trim() : '', author: authors.slice(0, 4).join(', '), lang: text('language').slice(0, 12).toLowerCase(), publisher: text('publisher'), series,
      year: (/\b(1[0-9]|20)\d\d\b/.exec(all(meta, 'date').map(d => d.textContent).join(' ')) || [''])[0], about: textFromHtml(text('description')).slice(0, 3000), subjects: all(meta, 'subject').map(s => s.textContent.trim()).filter(Boolean).slice(0, 12),
    },
  };
}
export const textFromHtml = s => /<\w/.test(s) ? new DOMParser().parseFromString(s, 'text/html').body.textContent.trim() : s;

/** Contents and page list, from the navigation document or the older NCX file. */
export function navigation(pub) {
  const out = { toc: [], pages: [] }, file = pub.nav && pub.zip.text(pub.nav.path);
  if (file) {
    const d = parseMarkup(file), read = (ol, l, into) => { for (const li of ol ? ol.children : []) { const a = [...li.children].find(c => /^(a|span)$/.test(c.localName)), sub = [...li.children].find(c => c.localName === 'ol'); if (a) { const h = a.getAttribute('href'); into.push({ t: a.textContent.replace(/\s+/g, ' ').trim(), l, to: h ? target(pub.nav.path, h) : null }); } read(sub, l + 1, into); } };
    for (const n of d.querySelectorAll('nav')) { const t = typesOf(n), ol = [...n.querySelectorAll('ol')].find(o => o.closest('nav') === n); if (/\btoc\b/.test(t) || (!t && !out.toc.length)) read(ol, 1, out.toc); else if (/\bpage-list\b/.test(t)) read(ol, 1, out.pages); }
  }
  if (out.toc.length < 2 && pub.ncx) {
    const x = pub.zip.text(pub.ncx.path), d = x && parseXml(x);
    if (d) {
      const read = (p, l) => { for (const n of p.children) if (n.localName === 'navPoint') { const t = one(n, 'text'), c = one(n, 'content'); out.toc.push({ t: t ? t.textContent.replace(/\s+/g, ' ').trim() : '', l, to: c ? target(pub.ncx.path, c.getAttribute('src') || '') : null }); read(n, l + 1); } };
      const old = out.toc; out.toc = []; if (one(d, 'navMap')) read(one(d, 'navMap'), 1); if (out.toc.length < old.length) out.toc = old;
      if (!out.pages.length) for (const n of all(d, 'pageTarget')) { const t = one(n, 'text'), c = one(n, 'content'); out.pages.push({ t: t ? t.textContent.trim() : '', to: c ? target(pub.ncx.path, c.getAttribute('src') || '') : null }); }
    }
  }
  for (let i = 0; i < out.toc.length; i++) if (!out.toc[i].to) { const n = out.toc.slice(i + 1).find(e => e.to); if (n) out.toc[i].to = n.to; }
  return out;
}
function target(base, href) { const [p, id] = href.split('#'), f = p ? resolvePath(base, p) : base; let d = f; try { d = decodeURIComponent(f); } catch { /* keep */ } return d + '#' + (id ? safe(id) : ''); }
const safe = s => { try { return decodeURIComponent(s); } catch { return s; } };

export async function readEpub(bytes, { progress = () => {} } = {}) {
  const pub = openEpub(bytes), { zip } = pub, nav = navigation(pub), pause = breather(), sheets = new Map();
  const stylesFor = (doc, path) => {
    const urls = [...doc.querySelectorAll('link[rel~="stylesheet"][href]')].filter(l => !/alternate/i.test(l.getAttribute('rel'))).map(l => resolvePath(path, l.getAttribute('href'))).filter(Boolean), inline = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n'), key = urls.join('|') + '§' + inline;
    if (!sheets.has(key)) { const s = new Styles(); for (const u of urls) { const css = zip.text(u); if (css) { for (const m of css.matchAll(/@import\s+(?:url\()?["']?([^"')]+)["']?\)?[^;]*;/g)) { const sub = zip.text(resolvePath(u, m[1]) || ''); if (sub) s.add(prep(sub)); } s.add(prep(css)); } } if (inline) s.add(prep(inline)); sheets.set(key, s); }
    return sheets.get(key);
  };
  const prep = css => css.replace(/\[\s*epub\s*(\||\\:)\s*type/gi, '[data-epub-type').replace(/(^|[^-])font-variant\s*:\s*small-caps/gi, '$1font-variant-caps: small-caps');

  // every chapter, parsed; notes may live in any of them
  const files = [];
  for (const [i, s] of pub.spine.entries()) {
    const t = zip.text(s.path); if (!t) continue;
    const isSvg = /svg/.test(s.type), doc = isSvg ? null : parseMarkup(t), path = zip.find(s.path); if (!isSvg && !doc.body && !doc.querySelector('body')) continue;
    const body = isSvg ? new DOMParser().parseFromString(`<body>${t.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')}</body>`, 'text/html').body : doc.body || doc.querySelector('body');
    files.push({ path, body, css: doc ? stylesFor(doc, s.path).resolve(body) : new Map(), key: id => path + '#' + id, resolve: h => { if (/^[a-z][\w+.-]*:/i.test(h)) return null; const k = target(s.path, h), [p, id] = [k.slice(0, k.lastIndexOf('#')), k.slice(k.lastIndexOf('#') + 1)], real = zip.find(p); return real ? real + '#' + id : null; }, isNav: pub.nav && pub.nav.path === s.path, linear: s.linear, lang: doc ? (doc.documentElement.getAttribute('lang') || doc.documentElement.getAttribute('xml:lang') || '') : '' });
    progress(0.4 * (i + 1) / pub.spine.length); await pause();
  }
  if (!files.length) throw new ImportError('damaged', 'None of the chapters listed in this EPUB could be read.');
  const real = k => { if (!k) return null; const i = k.lastIndexOf('#'), p = zip.find(k.slice(0, i)); return p ? p + k.slice(i) : k; };
  const entries = nav.toc.map(e => ({ ...e, to: real(e.to) })), pageTargets = nav.pages.map(p => ({ n: p.t, to: real(p.to) })), found = findNotes(files);
  for (const e of [...entries, ...pageTargets]) if (e.to) found.want.add(e.to);

  const assets = new Map(), byPath = new Map(), pages = [], byLabel = new Map();
  const addAsset = p => { const r = zip.find(p); if (!r) return null; if (byPath.has(r)) return byPath.get(r); const b = zip.bytes(r), d = b && sniffImage(b, r); if (!d) { byPath.set(r, null); return null; } const a = { id: 'a' + assets.size, name: r, type: d.type, w: d.w, h: d.h, size: b.length, bytes: () => zip.bytes(r) }; assets.set(a.id, a); byPath.set(r, a); return a; };
  const addData = (blob, type, w, h) => { const a = { id: 'a' + assets.size, type, w, h, size: blob.length, bytes: () => blob }; assets.set(a.id, a); return a; };
  let cur = null;
  const host = {
    want: found.want, refs: found.refs, hide: found.hide, back: found.back, key: id => cur.key(id),
    asset: src => /^data:/.test(src) ? dataAsset(src, addData) : /^[a-z]+:/i.test(src) ? null : addAsset(resolvePath(cur.path, src.split(/[?#]/)[0])),
    drawing: el => { const b = svgBytes(el); const d = sniffImage(b); return addData(b, 'image/svg+xml', d ? d.w : 0, d ? d.h : 0); },
    link: h => { if (/^(https?|mailto):/i.test(h)) return { u: h }; const k = cur.resolve(h); return k ? { to: k } : null; },
    page: n => { if (!n) return -1; const k = n + '|' + cur.path; if (byLabel.has(k)) return byLabel.get(k); pages.push({ n }); byLabel.set(k, pages.length - 1); return pages.length - 1; },
  };
  const walker = new Walker(host); let i = 0;
  for (const f of files) {
    cur = f; found.want.add(f.path + '#'); walker.runs.push({ id: f.path + '#' });
    for (const n of f.body.querySelectorAll('nav')) if (/\b(page-list|landmarks)\b/.test(typesOf(n))) n.remove();
    walker.document(f.body, f.css, pub.meta.lang); walker.blocks.push({ k: 'gap', runs: [], soft: 1 });
    progress(0.4 + 0.5 * ++i / files.length); await pause();
  }
  if (walker.runs.length) walker.blocks.push({ k: 'gap', runs: walker.runs });
  // a page list without markers in the text still tells where the pages begin
  if (!pages.length && pageTargets.length) for (const b of walker.blocks) for (let k = 0; k < b.runs.length; k++) { const r = b.runs[k]; if (r.id === undefined) continue; const p = pageTargets.filter(x => x.to === r.id && !x.done); for (const x of p) { x.done = 1; pages.push({ n: x.n }); b.runs.splice(++k, 0, { pg: pages.length - 1 }); } }

  const notes = new Map(), noteCount = { read: 0, marks: 0, hidden: 0 }; const counted = walker.count;
  for (const [id, n] of found.list) { cur = n.f; walker.css = n.f.css; walker.count = n.inflow ? noteCount : counted; const lead = new Set(n.lead || []); const back = new Set([...found.back, ...lead]); notes.set(id, { ...n, html: noteHtml(walker, n, { ...host, back, want: new Set() }) }); }
  walker.count = counted;

  const done = finish(walker.blocks, { entries, notes, pages, title: pub.meta.title, files: files.map(f => f.path) }), sample = done.blocks.slice(0, 400).map(b => textOf(b.h)).join(' ').slice(0, 20000);
  let cover = pub.cover ? addAsset(pub.cover) : null; if (!cover) { const f = done.blocks.slice(0, 3).find(b => b.k === 'fig' && b.a); if (f && f.ht > f.w) cover = assets.get(f.a); }
  const count = tally(counted, done);
  progress(1);
  return { meta: pub.meta, ...done, assets, cover: cover ? cover.id : null, rtl: pub.rtl || isRtl(pub.meta.lang, sample), lang: pub.meta.lang, aside: walker.aside, report: { count, media: walker.media || 0, fixed: pub.fixed, gone: lost(done.blocks) } };
}

/** Where every character read has gone. `missing` should be 0. */
export function tally(c, done) {
  const text = done.blocks.reduce((n, b) => n + solid(textOf(b.h)) + solid(b.sym || ''), 0), notes = Object.values(done.notes).reduce((n, x) => n + (x.b === undefined ? solid(textOf(x.h)) : 0), 0);
  return { read: c.read, text, notes, marks: c.marks, hidden: c.hidden, added: c.made || 0, missing: c.read + (c.made || 0) - c.marks - c.hidden - text - notes };
}

export function dataAsset(src, add) {
  const m = /^data:(image\/[\w.+-]+)?(;[\w=-]+)*?(;base64)?,(.*)$/is.exec(src); if (!m) return null;
  let b; try { b = m[3] ? Uint8Array.from(atob(m[4].replace(/\s/g, '')), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[4])); } catch { return null; }
  const d = sniffImage(b); if (!d || (d.w && d.w < 3)) return null; return add(b, d.type, d.w, d.h);
}
export function svgBytes(el) { const c = el.cloneNode(true); for (const x of c.querySelectorAll('script,foreignObject')) x.remove(); let s = new XMLSerializer().serializeToString(c); if (!/xmlns=/.test(s.slice(0, 400))) s = s.replace(/<svg/, '<svg xmlns="http://www.w3.org/2000/svg"'); return new TextEncoder().encode(s); }
