/* The original of an EPUB, a web page, a Word file or a plain text, with the look its makers gave it.
 *
 * Foreign markup is shown inside a closed-off part of the page (a shadow tree): its styles cannot reach the interface nor
 * the other way round. Scripts, forms and frames are taken out by DOMPurify, and nothing is ever fetched from outside:
 * pictures and fonts come from the file itself or not at all. */
import { effect } from '../../vendor/signals.js';
import DOMPurify from '../../vendor/purify.js';
import { Facsimile } from './facsimile.js';
import { Words, Passage, letters, twin } from './letters.js';
import { el } from './surface.js';
import { original } from '../store/library.js';
import { openEpub } from '../import/epub.js';
import { parseMarkup, parseXml, all, one, breather } from '../import/markup.js';
import { resolvePath, decodeXml } from '../import/zip.js';
import { sniffImage } from '../import/images.js';
import { decodeText } from '../import/txt.js';

const CLEAN = { RETURN_DOM: true, ADD_ATTR: ['xlink:href', 'epub:type'], FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea', 'option', 'dialog', 'marquee'], FORBID_ATTR: ['srcset', 'autofocus', 'popover', 'popovertarget'], SANITIZE_DOM: false, ALLOW_DATA_ATTR: true, ALLOWED_URI_REGEXP: /^(?!\s*(?:javascript|vbscript|data:text)\s*:)/i };
const LOADS = ['src', 'poster', 'background', 'data', 'lowsrc', 'srcset', 'xlink:href'], BASE = `:host { all: initial; display: block; contain: layout style; isolation: isolate; color-scheme: only light; } x-html, x-body { display: block; } x-html { font: 16px/1.4 "Times New Roman", Times, serif; color: #000; background: var(--leaf, #fff); overflow-wrap: break-word; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; } x-body { padding: 1px 0; min-height: inherit; } img, svg, video { max-width: 100%; } [data-photo] { filter: var(--photo, none); } a[data-go] { cursor: pointer; } .org-gone { display: inline-block; padding: .3em .7em; border: 1px dashed #999; color: #555; font: italic 14px/1.4 Georgia, serif; }
::highlight(org-saffron) { background: #f3d06b; } ::highlight(org-verdigris) { background: #a9d8c4; } ::highlight(org-madder) { background: #f0b3b0; } ::highlight(org-lapis) { background: #b3cbef; } ::highlight(org-heather) { background: #d8c0ea; } ::highlight(org-find) { background: #ffe58a; } ::highlight(org-now) { background: #ff9d3c; color: #000; } ::highlight(org-here) { background: #efe4c4; }`;
const scoped = s => s.replace(/(^|[\s>+~,(])(html|body)(?![\w-])/gi, (m, a, t) => `${a}x-${t.toLowerCase()}`).replace(/:root(?![\w-])/gi, 'x-html:not(#_)');
const fontUrls = src => [...src.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)].map(m => m[2]);

/** Shown like a facsimile: one leaf for each file of an EPUB, a single leaf for everything else. */
export class Foreign extends Facsimile {
  kind = 'foreign';
  constructor(host, s) {
    super(host, s); this.format = s.doc.peek().format; this.bed.classList.add('leaves'); this.urls = new Map(); this.photos = new Set(); this.faces = []; this.sheets = new Map(); this.parts = [{ b0: 0, b1: this.book.blocks.length }]; this.leaves = []; this.now = -1;
    this.offs = [effect(() => { void s.marks.value; void s.hits.value; void s.hit.value; this.paint(); })]; this.grown = new ResizeObserver(l => this.#grew(l));
  }
  async open(fit, stage = () => {}) {
    const bytes = await original(this.s.id); if (!bytes) throw new Error('The original file is not on this device.'); this.w = this.box.clientWidth; this.h = this.box.clientHeight; this.fit.value = fit || 'width';
    if (this.format === 'epub') { this.#book(bytes); this.#mount(this.partOf(this.s.start || { b: 0 })); } else { const l = this.#leaf(0); if (this.format === 'docx') await this.#word(l, bytes, stage); else if (this.format === 'html') this.#web(l, bytes); else await this.#plain(l, bytes); if (this.dead) return this; this.#index(l); }
    this.ready = true; this.refit(); this.window(); return this;
  }

  /* ---------- what comes out of the file ---------- */
  /** A file inside the book as an address that the browser can show, or null for anything outside. */
  #local(u, base) {
    u = (u || '').trim(); if (/^data:(image\/|font\/|application\/(x-)?font)/i.test(u)) return u; if (!u || /^([a-z][\w+.-]*:|\/\/)/i.test(u) || !this.pub) return null;
    let p = resolvePath(base, u.split(/[?#]/)[0]); p = p && (this.pub.zip.find(p) || this.pub.zip.find(safe(p))); if (!p) return null; if (this.urls.has(p)) return this.urls.get(p);
    const b = this.pub.zip.bytes(p), d = b && sniffImage(b, p), type = d ? d.type : { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm' }[p.split('.').pop().toLowerCase()]; const url = b && type ? URL.createObjectURL(new Blob([b], { type })) : null; this.urls.set(p, url); if (type === 'image/jpeg') this.photos.add(url); return url;
  }
  #css(text, base, depth = 0) {
    let out = ''; text = text.replace(/<!--|-->/g, '').replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g, (m, u) => { const p = this.pub && depth < 4 && resolvePath(base, u), t = p && this.pub.zip.text(p); if (t) out += this.#css(t, p, depth + 1); return ''; }).replace(/@(charset|namespace)[^;]+;/g, '').replace(/\[\s*([a-z][\w-]*)\|([a-z][\w-]*)/gi, '[$1\\:$2').replace(/(^|[\s,>+~(}])[a-z*][\w-]*\|(?=[a-z*])/gi, '$1');       // [epub|type] is an ordinary attribute here
    let sheet; try { sheet = new CSSStyleSheet(); sheet.replaceSync(text); } catch { return out; }
    const fix = v => v.replace(/url\(\s*(["']?)(.*?)\1\s*\)/g, (m, q, u) => { const l = this.#local(u, base); return l ? `url("${l}")` : 'url("data:,")'; }).replace(/(-webkit-)?image-set\([^;]*/g, 'none').replace(/([\d.]+)rem\b/g, (m, n) => `calc(${n} * var(--rem, 16px))`).replace(/([\d.]+)d?vh\b/g, '$1cqh').replace(/([\d.]+)d?vw\b/g, '$1cqw');
    const take = rules => { for (const r of rules) {
      if (r.selectorText !== undefined && r.style) { const sel = scoped(r.selectorText); if (/^\s*(html|:root)\s*$/i.test(r.selectorText) && r.style.fontSize) { const v = r.style.fontSize, n = parseFloat(v); if (n) this.rem = /%$/.test(v) ? n * .16 : /em$/.test(v) ? n * 16 : /px$/.test(v) ? n : this.rem; } out += `${sel} { ${fix(r.style.cssText)} }\n`; }
      else if (typeof CSSFontFaceRule !== 'undefined' && r instanceof CSSFontFaceRule) this.#face(r.style, base); else if (r.media) { if (!/^\s*(only\s+)?(print|speech)\b/i.test(r.media.mediaText) && !/amzn/i.test(r.media.mediaText)) { out += `@media ${r.media.mediaText} {\n`; take(r.cssRules); out += '}\n'; } }
      else if (typeof CSSSupportsRule !== 'undefined' && r instanceof CSSSupportsRule) { out += `@supports ${r.conditionText} {\n`; take(r.cssRules); out += '}\n'; } else if (typeof CSSKeyframesRule !== 'undefined' && r instanceof CSSKeyframesRule) out += fix(r.cssText) + '\n';
    } }; take(sheet.cssRules); return out;
  }
  /** Fonts work only for the whole document, so they are lent to it while the original is open. */
  async #face(st, base) {
    const family = st.getPropertyValue('font-family').replace(/^["']|["']$/g, ''), src = st.getPropertyValue('src'); if (!family || !src) return; const opts = { weight: st.getPropertyValue('font-weight') || 'normal', style: st.getPropertyValue('font-style') || 'normal' }; const range = st.getPropertyValue('unicode-range'); if (range) opts.unicodeRange = range;
    for (const u of fontUrls(src)) { try { let from = null; if (/^(data:|blob:)/.test(u)) from = this.format === 'docx' || /^data:/.test(u) ? `url("${u}")` : null; else if (this.pub) { const p = resolvePath(base, u.split(/[?#]/)[0]), b = p && this.pub.zip.bytes(p); if (b) from = await this.#clear(b, this.pub.zip.find(p)); } if (!from || this.dead) continue; const f = new FontFace(family, from, opts); this.faces.push(f); document.fonts.add(f); f.load().catch(() => {}); return; } catch { /* a font that the browser refuses */ } }
  }
  /** Some publishers scramble the beginning of their fonts, with the book's own number as the key. */
  async #clear(b, path) {
    if (this.locks === undefined) { const x = this.pub.zip.text('META-INF/encryption.xml'); this.locks = new Map(); if (x) { for (const e of all(parseXml(x), 'EncryptedData')) { const m = one(e, 'EncryptionMethod'), r = one(e, 'CipherReference'); if (m && r) this.locks.set(this.pub.zip.find(safe(r.getAttribute('URI') || '')), m.getAttribute('Algorithm') || ''); } const opf = parseXml(this.pub.zip.text(this.pub.path)), pk = one(opf, 'package'), id = all(opf, 'identifier').find(i => i.getAttribute('id') === (pk && pk.getAttribute('unique-identifier'))) || one(opf, 'identifier'); this.uid = id ? id.textContent : ''; } }
    const how = this.locks.get(path); if (!how) return b; const out = b.slice(); let key, n; if (/embedding/.test(how)) { key = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(this.uid.replace(/\s/g, '')))); n = 1040; } else { const h = this.uid.replace(/^urn:uuid:|[^0-9a-f]/gi, ''); if (h.length !== 32) return b; key = Uint8Array.from(h.match(/../g), x => parseInt(x, 16)); n = 1024; }
    for (let i = 0; i < Math.min(n, out.length); i++) out[i] ^= key[i % key.length]; return out;
  }

  /** Untrusted markup -> harmless elements with their pictures. */
  #tame(body, base) {
    const still = document.implementation.createHTMLDocument(''); still.body.append(...[...body.childNodes].map(n => still.importNode(n, true)));       // a document without a window: nothing in it loads or runs
    const box = DOMPurify.sanitize(still.body.innerHTML, CLEAN);
    for (const e of box.querySelectorAll('*')) {
      for (const a of LOADS) if (e.hasAttribute(a)) { const v = e.getAttribute(a), l = v.startsWith('#') ? v : this.#local(v, base); if (l) e.setAttribute(a, l); else { e.removeAttribute(a); if (e.localName === 'img') { const g = el('span', 'org-gone'); g.textContent = e.alt ? `Picture: ${e.alt}` : 'A picture that is not part of the file'; e.replaceWith(g); } } }
      if (e.hasAttribute('style') && /url\(|image-set|expression/i.test(e.getAttribute('style'))) e.setAttribute('style', e.getAttribute('style').replace(/url\(\s*(["']?)(.*?)\1\s*\)/g, (m, q, u) => { const l = this.#local(u, base); return l ? `url(${l})` : 'none'; }).replace(/(-webkit-)?image-set\([^;]*/g, 'none'));
      if (e.namespaceURI === 'http://www.w3.org/2000/svg' && e.localName !== 'a' && e.hasAttribute('href')) { const v = e.getAttribute('href'), l = v.startsWith('#') ? v : this.#local(v, base); if (l) e.setAttribute('href', l); else e.removeAttribute('href'); }
      if (e.localName === 'a' || e.localName === 'area') { const h = e.getAttribute('href') || e.getAttribute('xlink:href'); e.removeAttribute('target'); if (!h) continue; if (/^(https?|mailto):/i.test(h)) { e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noopener noreferrer'); } else { e.removeAttribute('href'); if (!/^[a-z][\w+.-]*:/i.test(h)) { e.dataset.go = h; e.tabIndex = 0; e.setAttribute('role', 'link'); } } }
      if (this.photos.size && ['src', 'href', 'xlink:href'].some(a => this.photos.has(e.getAttribute(a)))) e.setAttribute('data-photo', ''); if (e.localName === 'img') e.setAttribute('decoding', 'async');
    }
    return [...box.childNodes];
  }
  /** Puts a page together: its styles, and its text in stand-ins for the html and body elements. */
  #set(l, doc, css, base) {
    const h = document.createElement('x-html'), b = document.createElement('x-body'), html = doc.documentElement, body = doc.body || doc.querySelector('body'), st = document.createElement('style'), own = document.createElement('style'); own.textContent = BASE; this.rem = 16; st.textContent = css();
    for (const [to, src] of [[h, html], [b, body]]) for (const a of ['class', 'id', 'dir', 'lang', 'style']) { const v = src && src.getAttribute(a); if (v && !(a === 'style' && /url\(|image-set/i.test(v))) to.setAttribute(a, v); } for (const [a, p] of [['bgcolor', 'background'], ['text', 'color']]) { const v = body && body.getAttribute(a); if (v && /^#?\w+$/.test(v)) b.style[p] = v; }
    h.style.setProperty('--rem', this.rem + 'px'); b.append(...this.#tame(body, base)); h.append(b); l.root.replaceChildren(own, st, h); l.page = b;
    for (const e of [h, b]) { const c = getComputedStyle(e); if (c.backgroundColor === 'rgb(255, 255, 255)' && c.backgroundImage === 'none') e.style.background = 'var(--leaf, #fff)'; }
  }

  /* ---------- EPUB: the files of the book one below the other, as far as they are near the window ---------- */
  #book(bytes) {
    this.pub = openEpub(bytes); const starts = new Map((this.s.model.files || []).map(f => [f.f, f])); this.parts = this.pub.spine.map(i => ({ path: this.pub.zip.find(i.path), type: i.type, from: starts.get(this.pub.zip.find(i.path)) || null }));
    let next = this.book.blocks.length; for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; p.b0 = p.from ? p.from.b : next; p.b1 = Math.max(p.b0, next); if (p.from) next = p.b0; }
  }
  partOf(p) { let k = 0; this.parts.forEach((x, i) => { if (x.b0 <= p.b && x.b1 > x.b0) k = i; }); return k; }
  leafOf(k) { return this.leaves.find(l => l.k === k); }
  #leaf(k) { const e = el('div', 'org-leaf'); e.dataset.format = this.format; const l = { k, el: e, root: e.attachShadow({ mode: 'open' }) }, next = this.leaves.find(x => x.k > k); this.bed.insertBefore(e, next ? next.el : null); this.leaves.push(l); this.leaves.sort((a, b) => a.k - b.k); return l; }
  #mount(k) {
    const l = this.#leaf(k), p = this.parts[k], t = this.pub.zip.text(p.path) || '', svg = /svg/.test(p.type), doc = svg ? new DOMParser().parseFromString(`<body>${t.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')}</body>`, 'text/html') : parseMarkup(t);
    if (this.pub.fixed) { const v = doc.querySelector('meta[name=viewport]'), m = v && /width\s*=\s*(\d+)[\s\S]*?height\s*=\s*(\d+)/.exec(v.getAttribute('content') || ''); if (m) l.size = [+m[1], +m[2]]; }
    this.#set(l, doc, () => { let css = ''; for (const s of doc.querySelectorAll('link[rel~="stylesheet"], style')) { if (s.localName === 'style') css += this.#css(s.textContent, p.path); else if (!/alternate/i.test(s.getAttribute('rel'))) { const f = resolvePath(p.path, s.getAttribute('href') || ''), x = f && this.pub.zip.text(f); if (x) { if (!this.sheets.has(f)) this.sheets.set(f, { css: this.#css(x, f), rem: this.rem }); css += this.sheets.get(f).css; this.rem = this.sheets.get(f).rem; } } } return css; }, p.path);
    if (l.size) { l.el.style.width = l.size[0] + 'px'; l.page.style.minHeight = l.size[1] + 'px'; l.el.classList.add('fixed'); } this.#index(l); if (this.ready) this.#size(l); return l;
  }
  #index(l) { const p = this.parts[l.k]; l.words = Words.of(l.page); l.text = new Passage(this.book, p.b0, p.b1); l.h = l.el.offsetHeight; this.grown.observe(l.el); this.#light(l); }
  #off(l) { this.grown.unobserve(l.el); this.light(l.k, null); l.el.remove(); this.leaves = this.leaves.filter(x => x !== l); }
  /** Changes something without moving what is in the window. */
  #hold(fn) { const l = this.#under(this.h * .3), y = l && l.el.getBoundingClientRect().top; fn(); if (l && l.el.isConnected) { const d = l.el.getBoundingClientRect().top - y; if (Math.abs(d) > .5) this.box.scrollTop += d; } for (const x of this.leaves) x.h = x.el.offsetHeight; }
  /** A picture has arrived or a font was changed: what lies above the window must not push it down. */
  #grew(list) { if (this.dead || !this.ready) return; let d = 0; const top = this.#edge(); for (const e of list) { const l = this.leaves.find(x => x.el === e.target); if (!l) continue; const h = l.el.offsetHeight; if (l.h && h !== l.h && l.el.getBoundingClientRect().bottom - (h - l.h) <= top + 1) d += h - l.h; l.h = h; } if (this.aim && performance.now() - this.aim.t < 2500) this.goTo(this.aim.p, { ...this.aim.o, soft: false, quietly: true, again: true }); else if (d) this.box.scrollTop += d; }
  #under(y) { const top = this.#edge() + y; let best = this.leaves[0]; for (const l of this.leaves) if (l.el.getBoundingClientRect().top <= top) best = l; return best; }
  /** Lays the next file down before the reader gets there, and takes up what is far away. */
  window() {
    if (this.dead || !this.ready) return; const l = this.#under(this.h * .3); if (l && l.k !== this.now) { this.now = l.k; if (this.parts.length > 1) this.room.value = { i: l.k, n: this.parts.length, parts: true }; if (l.z) this.zoom.value = l.z; }
    if (this.parts.length < 2 || this.adding) return; this.adding = setTimeout(() => {
      this.adding = 0; if (this.dead || !this.leaves.length) return; const a = this.leaves[0], z = this.leaves.at(-1), top = this.#edge(), low = z.el.getBoundingClientRect().bottom - top, high = a.el.getBoundingClientRect().top - top;
      if (low < this.h * 2.6 && z.k < this.parts.length - 1) this.#mount(z.k + 1); else if (high > -this.h * 1.4 && a.k > 0) this.#hold(() => this.#mount(a.k - 1)); else if (this.leaves.length > 9) { const far = this.leaves.filter(x => { const r = x.el.getBoundingClientRect(); return r.bottom - top < -this.h * 5 || r.top - top > this.h * 7; }), x = far[0] && (far[0] === a ? a : far.at(-1) === z ? z : null); if (!x) return; this.#hold(() => this.#off(x)); } else return;
      this.window();
    }, 20);
  }
  /** Makes sure that a file of the book is there; far jumps start afresh. */
  #ensure(k) { let l = this.leafOf(k); if (l) return l; const a = this.leaves[0], z = this.leaves.at(-1); if (a && k === a.k - 1) this.#hold(() => { l = this.#mount(k); }); else if (z && k === z.k + 1) l = this.#mount(k); else { for (const x of [...this.leaves]) this.#off(x); this.box.scrollTop = 0; l = this.#mount(k); } return l; }
  toPage(k) { k = Math.max(0, Math.min(this.parts.length - 1, k)); const l = this.#ensure(k); this.aim = null; this.slide(0, this.box.scrollTop + l.el.getBoundingClientRect().top - this.#edge()); this.window(); const p = this.place(); this.hooks.moved(p); this.hooks.settled(p); }
  turn(d) { if (this.parts.length < 2) { d > 0 ? this.next() : this.prev(); return; } const l = this.#under(this.h * .3), k = l.k + (d < 0 && this.#edge() - l.el.getBoundingClientRect().top > 80 ? 0 : d); if (k >= 0 && k < this.parts.length) this.toPage(k); }

  /* ---------- the other kinds ---------- */
  #web(l, bytes) { const doc = parseMarkup(decodeXml(bytes)); this.#set(l, doc, () => [...doc.querySelectorAll('style')].map(s => this.#css(s.textContent, '')).join('\n'), ''); }
  async #plain(l, bytes) {
    const t = decodeText(bytes).text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n'), lines = t.split('\n'), lens = lines.map(x => x.length).filter(Boolean).sort((a, b) => a - b), w = lens[Math.floor(lens.length * .97)] || 0, own = document.createElement('style'), h = document.createElement('x-html'), b = document.createElement('x-body'), pause = breather(), cols = w <= 112 ? Math.max(40, w) : 0, mono = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';
    own.textContent = BASE + ` pre { margin: 0; font: 14px/1.45 ${mono}; tab-size: 8; white-space: ${cols ? 'pre' : 'pre-wrap'}; unicode-bidi: plaintext; }`; for (let i = 0; i < lines.length; i += 400) { const p = document.createElement('pre'); p.textContent = lines.slice(i, i + 400).join('\n') + (i + 400 < lines.length ? '\n' : ''); b.append(p); await pause(); }
    h.append(b); l.root.replaceChildren(own, h); l.page = b; if (cols) { l.el.style.font = '14px ' + mono; l.el.style.width = `calc(${cols + 1}ch + 48px)`; l.sized = Math.ceil(l.el.getBoundingClientRect().width); }
  }
  async #word(l, bytes, stage) {
    stage('Setting the pages as Word would'); const W = await import('../../vendor/docx-preview.js'), doc = await W.parseAsync(new Blob([bytes]), { trimXmlDeclaration: true }), nodes = await W.renderDocument(doc, { className: 'docx', inWrapper: true, ignoreLastRenderedPageBreak: false, renderAltChunks: false, renderChanges: true, experimental: false });
    const h = document.createElement('x-html'), b = document.createElement('x-body'), own = document.createElement('style'), over = document.createElement('style'), styles = []; own.textContent = BASE; over.textContent = 'x-html { background: none; } .docx-wrapper { background: none !important; padding: 0 !important; } .docx-wrapper > section.docx { width: 612pt; padding: 72pt; box-sizing: border-box; background: var(--leaf, #fff); margin: 0 auto 14px !important; box-shadow: 0 1px 5px rgb(0 0 0 / .3) !important; } ins { text-decoration: underline; color: #1a5; } del { color: #b33; }';
    for (const n of nodes) { if (n.nodeName === 'STYLE') { const s = document.createElement('style'); s.textContent = n.textContent.replace(/@font-face\s*\{[^}]*\}/g, m => { const r = new CSSStyleSheet(); try { r.replaceSync(m); this.#face(r.cssRules[0].style, ''); } catch { /* not a font */ } return ''; }).replace(/url\(\s*["']?(?!blob:|data:image)[^)]*\)/g, 'none'); styles.push(s); } else if (n.nodeType === 1) b.append(this.#harmless(n)); }
    h.append(b); l.root.replaceChildren(own, ...styles, over, h); l.page = b; l.sized = Math.max(320, ...[...b.querySelectorAll('section.docx')].map(s => s.offsetWidth)) + 2; l.el.style.width = l.sized + 'px';
  }
  /** Elements made by the Word reader itself: only addresses need looking at. */
  #harmless(n) { for (const e of [n, ...n.querySelectorAll('*')]) { if (/^(script|iframe|object|embed|link|meta|base|form)$/i.test(e.localName)) { e.remove(); continue; } for (const a of [...e.attributes]) if (/^on/i.test(a.name)) e.removeAttribute(a.name); else if (/^(src|href|xlink:href)$/i.test(a.name) && e.localName !== 'a' && !/^(blob:|data:image\/|#)/i.test(a.value)) e.removeAttribute(a.name); if (e.localName === 'a') { const h = e.getAttribute('href') || ''; if (/^(https?|mailto):/i.test(h)) { e.target = '_blank'; e.rel = 'noopener noreferrer'; } else { e.removeAttribute('href'); if (h.includes('#')) { e.dataset.go = h.slice(h.indexOf('#')); e.tabIndex = 0; } } } } return n; }

  /* ---------- size ---------- */
  #fitted(l) { const w = this.box.clientWidth, f = this.fit.peek(), own = l.size ? l.size[0] : l.sized || 0; if (typeof f === 'number') return f; const z = own ? Math.min((w - (w < 700 ? 0 : 24)) / own, l.size ? 2 : 1.35) : 1; return f === 'page' && l.size ? Math.min(z, this.box.clientHeight / l.size[1]) : z; }
  /** Word pages with narrow margins, for small screens: the lines stay as they are, only the white around them goes. */
  #trim(l) {
    const f = this.fit.peek(), on = f === 'text' || (typeof f === 'number' && !!l.trimmed); if (this.format !== 'docx' || !l.page || !!l.trimmed === on) return; l.trimmed = on; const list = [...l.page.querySelectorAll('section.docx')];
    for (const s of list) { if (!on) { for (const k of ['width', 'paddingLeft', 'paddingRight']) s.style[k] = s.was[k]; continue; } const c = getComputedStyle(s), pad = parseFloat(c.paddingLeft) + parseFloat(c.paddingRight); s.was = { width: s.style.width, paddingLeft: s.style.paddingLeft, paddingRight: s.style.paddingRight }; if (pad > 44) { s.style.width = s.offsetWidth - pad + 44 + 'px'; s.style.paddingLeft = s.style.paddingRight = '22px'; } }
    l.el.style.width = ''; l.sized = Math.max(320, ...list.map(s => s.offsetWidth)) + 2; l.el.style.width = l.sized + 'px';
  }
  #size(l) { this.#trim(l); l.z = Math.max(this.least, Math.min(this.most, this.#fitted(l))); l.el.style.zoom = l.z; l.h = l.el.offsetHeight; }
  get sized() { return !!(this.leaves[0] && (this.leaves[0].size || this.leaves[0].sized)); }
  refit() { for (const l of this.leaves) this.#size(l); const l = this.#under(this.h * .3); if (l) this.zoom.value = l.z; }
  scale(z) { if (!this.ready) return; this.fitTo(Math.max(this.least, Math.min(this.most, z))); }
  fitTo(f) { const keep = this.place(); this.fit.value = f; this.refit(); this.goTo(keep, { quietly: true }); this.window(); }
  closer() { if (this.zoom.peek() > (this.sized ? this.#fitted({ ...this.leaves[0] }) * 1.1 : 1.3)) this.fitTo('width'); else this.scale(Math.max(1.2, this.zoom.peek() * 1.6)); }

  /* ---------- marks ---------- */
  #light(l) { const T = l.text, W = l.words, B = this.book, p = this.parts[l.k], a = B.starts[p.b0], z = B.starts[p.b1]; if (!T || !(z > a)) return; this.light(l.k, this.marksIn(a, z).map(m => { const i = T.index(m.a), q = letters(B.slice(m.a, m.z)).s, r = W.span(q, i / Math.max(1, T.s.length) * W.s.length); return r && { tone: m.tone, id: m.id, range: W.range(...r) }; }).filter(Boolean)); }
  paint() { if (!this.dead && this.leaves) for (const l of this.leaves) this.#light(l); }
  #pickedIn(root) { if (root.getSelection) { const s = root.getSelection(); return s && s.rangeCount && !s.isCollapsed ? s.getRangeAt(0) : null; } const s = getSelection(); if (!s || !s.getComposedRanges) return null; let l; try { l = s.getComposedRanges({ shadowRoots: [root] }); } catch { l = s.getComposedRanges(root); } const c = l && l[0]; if (!c || c.collapsed || !root.contains(c.startContainer)) return null; const r = document.createRange(); r.setStart(c.startContainer, c.startOffset); r.setEnd(c.endContainer, c.endOffset); return r; }
  picked() { for (const l of this.leaves) { const r = this.#pickedIn(l.root); if (r && String(r).trim()) return r; } return null; }
  selection() { const r = this.picked(), l = r && this.leaves.find(x => x.page && x.page.contains(r.commonAncestorContainer)); if (!l || !l.words) return null; const W = l.words, T = l.text, i = W.index(r.startContainer, r.startOffset), j = W.index(r.endContainer, r.endOffset), q = W.s.slice(i, j); if (q.length < 2) return null; const f = T.span(q, i / Math.max(1, W.s.length) * T.s.length); return f ? { a: T.place(f[0]), z: T.place(f[1] - 1, true), rect: r.getBoundingClientRect() } : null; }
  follow(a) {
    const [path, id] = a.dataset.go.split('#'), from = this.leaves.find(l => l.root.contains(a)); this.s.leaveTrail(); let l = from; if (this.format === 'epub' && path) { const f = this.pub.zip.find(safe(resolvePath(this.parts[from.k].path, path) || '')), k = this.parts.findIndex(p => p.path === f); if (k < 0) return; l = this.#ensure(k); }
    const e = id && l.root.querySelector(`[id="${CSS.escape(safe(id))}"], [name="${CSS.escape(safe(id))}"]`); this.aim = null; this.slide(0, this.box.scrollTop + (e || l.el).getBoundingClientRect().top - this.#edge() - (e ? 24 : 0), l === from); this.window(); if (l !== from) { const p = this.place(); this.hooks.moved(p); this.hooks.settled(p); }
  }

  /* ---------- the place ---------- */
  #line(l, p) { const T = l.text, W = l.words; if (!T.s || !W.s) return -1; const i = T.index(p); return twin(T, Math.min(i, T.s.length - 1), W, i / T.s.length * W.s.length); }
  #back(l, i) { const T = l.text, W = l.words, p = this.parts[l.k]; if (!T.s || !W.s) return { b: Math.min(p.b0, this.book.blocks.length - 1), o: 0 }; const k = twin(W, Math.min(i, W.s.length - 1), T, i / W.s.length * T.s.length); return T.place(k < 0 ? Math.round(i / W.s.length * T.s.length) : k); }
  #edge() { return this.box.getBoundingClientRect().top; }
  /** The place of the book at a height of the screen. */
  #from(y) { let l = this.leaves.find(x => x.el.getBoundingClientRect().bottom > y) || this.leaves.at(-1); return l && l.words ? this.#back(l, l.words.s ? l.words.below(y) : 0) : { b: 0, o: 0 }; }
  at(e) { const t = e.composedPath()[0], b = t && t.closest && t.closest('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,pre,dd,dt,figcaption,div'); if (!b || !this.leaves.some(l => l.page && l.page.contains(b))) return null; return { ...this.#from(e.clientY), on: b.localName !== 'div' }; }
  place() { if (!this.ready) return { b: 0, o: 0, at: 0, frac: 0 }; const first = this.box.scrollTop < 4 && this.leaves[0] && this.leaves[0].k === 0; return this.report(first ? { b: 0, o: 0 } : this.#from(this.#edge() + this.box.clientHeight * .12)); }
  last() { const l = this.leaves.at(-1); return !!l && l.k === this.parts.length - 1; }
  span() { const a = this.book.abs(this.#from(this.#edge() + 4)), z = this.book.abs(this.#from(this.#edge() + this.box.clientHeight - 6)); return [a, Math.max(a + 1, z)]; }
  goTo(p, o = {}) {
    if (!this.ready) return; const { where = 'top', flash = false, soft = false, quietly = false, again = false } = o, l = this.#ensure(this.partOf(p)), i = p.b === 0 && !p.o ? -2 : this.#line(l, p), h = this.box.clientHeight, here = this.box.scrollTop - this.#edge(); if (!again) this.aim = { p, o, t: performance.now() };
    if (i >= 0) this.slide(0, Math.max(0, here + l.words.rect(i).top - h * (where === 'middle' ? .34 : .12) + 1), soft); else if (i === -2 && l.k === 0) this.slide(0, 0, soft); else { const q = this.parts[l.k], a = this.book.starts[q.b0], z = this.book.starts[q.b1], f = z > a ? (this.book.abs(p) - a) / (z - a) : 0, r = l.el.getBoundingClientRect(); this.slide(0, Math.max(0, here + r.top + f * r.height - (f ? h * .2 : 0)), soft); }
    this.window(); if (flash) this.show(p, true); if (!quietly && !soft) this.hooks.moved(this.place());
  }
  visible(p) { const l = this.leafOf(this.partOf(p)), i = l ? this.#line(l, p) : -1; if (i < 0) return false; const y = l.words.rect(i).top - this.#edge(); return y > 4 && y < this.box.clientHeight - 50; }
  show(p, flash) { clearTimeout(this.fading); const l = this.leafOf(this.partOf(p)); if (!l) return; const T = l.text, q = letters(this.book.text(p.b)).s, r = q.length > 1 && l.words.span(q, T.index({ b: p.b, o: 0 }) / Math.max(1, T.s.length) * l.words.s.length); this.light('here', r ? [{ tone: 'here', range: l.words.range(...r) }] : null); if (flash) this.fading = setTimeout(() => this.s.mode.peek() === 'original' && this.light('here', null), 2400); }
  accompany(p) { const l = this.leafOf(this.partOf(p)), i = l ? this.#line(l, p) : -1, y = i < 0 ? -1 : l.words.rect(i).top - this.#edge(), h = this.box.clientHeight; if (y < h * .03 || y > h * .5) { this.own = performance.now() + 700; this.goTo(p, { soft: true, quietly: true }); } this.show(p); }
  destroy() { for (const f of this.offs) f(); this.grown.disconnect(); clearTimeout(this.fading); clearTimeout(this.adding); for (const u of this.urls.values()) if (u) URL.revokeObjectURL(u); for (const f of this.faces) document.fonts.delete(f); super.destroy(); }
}
const safe = s => { try { return decodeURIComponent(s); } catch { return s; } };
