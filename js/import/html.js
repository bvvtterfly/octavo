/* Web pages: finds the article among the furniture of a site, sets the rest aside, and reads it like a chapter. */
import { parseMarkup, breather, isRtl } from './markup.js';
import { Styles } from './style.js';
import { Walker, solid } from './walk.js';
import { findNotes, noteHtml } from './notes.js';
import { finish } from './finish.js';
import { decodeXml } from './zip.js';
import { dataAsset, svgBytes, tally } from './epub.js';
import { sniffImage } from './images.js';
import { textOf } from './inline.js';

const words = el => ' ' + ((el.getAttribute('class') || '') + ' ' + (el.id || '')).toLowerCase().replace(/[_-]+/g, ' ') + ' ';
const JUNK = /\s(nav|navbar|navigation|menu|sidebar|side ?bar|breadcrumbs?|footer|masthead|cookies?|consent|banner|advert(isement)?s?|ads?|promo|sponsored|share|sharing|social|related|recommended|more stories|newsletter|subscribe|signup|sign up|paywall|popup|modal|comments?|disqus|toolbar|print ?only|skip ?link|mw editsection|editsection|mw jump link|noprint|navbox|toc ?toggle|pagination|pager|widget|login|search ?form)\s/;
const KEEP = /\s(article|content|main|body|entry|post|text|story|chapter)\s/;

/** Removes page furniture from the parsed document and returns what was removed. */
function clear(body) {
  const gone = [], total = solid(body.textContent) || 1;
  const drop = (el, why) => { const t = el.textContent.replace(/\s+/g, ' ').trim(); if (solid(t)) gone.push({ s: t.slice(0, 2000), why, n: solid(el.textContent) }); el.remove(); };
  for (const el of [...body.querySelectorAll('script,style,noscript,template,link,meta')]) el.remove();
  for (const el of [...body.querySelectorAll('nav,aside,footer,header,form,dialog,button,[role=navigation],[role=banner],[role=contentinfo],[role=search],[role=dialog],[role=complementary],[aria-hidden=true],div,section,ul,p,span')]) {
    if (!body.contains(el)) continue;
    const tag = el.localName, n = solid(el.textContent), share = n / total, w = words(el), links = [...el.querySelectorAll('a')].reduce((s, a) => s + solid(a.textContent), 0) / (n || 1);
    if (share > 0.45) continue;
    if (tag === 'header' && (el.querySelector('h1') || share > 0.1)) continue;
    if (tag === 'aside' && (el.closest('article,main') && links < 0.5 && !JUNK.test(w))) continue;
    if (tag === 'footer' && (el.closest('blockquote,figure') || (el.parentElement.closest('article,main,section') && n < 400 && links < 0.3 && !el.querySelector('nav,ul,form,button,input') && !JUNK.test(w) && !/©|copyright|all rights reserved|cookie|privacy/i.test(el.textContent)))) continue;        // a signature, or a place and a date
    if (/^(nav|footer|form|dialog|button)$/.test(tag) || /navigation|banner|contentinfo|search|dialog|complementary/.test(el.getAttribute('role') || '')) { if (!(tag === 'nav' && /\stoc\s/.test(w))) drop(el, tag === 'nav' ? 'navigation' : tag); continue; }
    if (JUNK.test(w) && !KEEP.test(w) && (links > 0.3 || n < 400 || /\s(advert|ads?|cookie|share|social|comments?)/.test(w)) && !el.querySelector('h1')) drop(el, 'page furniture');
    else if (/^(div|section|ul)$/.test(tag) && links > 0.75 && n > 30 && n < 3000 && el.querySelectorAll('a').length > 4 && !el.closest('article') && !/\s(toc|contents|references|footnotes)\s/.test(w)) drop(el, 'links');
    else if (el.getAttribute('aria-hidden') === 'true' && !el.querySelector('img') && tag !== 'span') drop(el, 'hidden');
  }
  return gone;
}

/** The element that holds the article, if one clearly does. */
function mainPart(body) {
  const total = solid(body.textContent) || 1, prose = el => [...el.querySelectorAll('p,li,blockquote,pre,dd')].reduce((n, p) => n + (p.querySelector('p') ? 0 : solid(p.textContent)), 0);
  const all = prose(body) || total, pick = [...body.querySelectorAll('article,main,[role=main],[itemprop=articleBody],#content,#main,.article,.post,.entry-content,.mw-parser-output')];
  let best = null;
  for (const el of pick) { const n = prose(el); if (n < 0.55 * all) continue; if (!best || el.contains(best.el) && best.n < 0.9 * n || best.el.contains(el) && n > 0.93 * best.n && !(best.el.localName === 'article' && solid(best.el.textContent) - solid(el.textContent) < 160)) best = { el, n }; }
  return best ? best.el : body;
}

export async function readHtml(bytes, { name = '', progress = () => {} } = {}) {
  const doc = parseMarkup(decodeXml(bytes)), q = (s, a = 'content') => { const e = doc.querySelector(s); return e ? (e.getAttribute(a) || e.textContent || '').trim() : ''; };
  const lang = (doc.documentElement.getAttribute('lang') || doc.documentElement.getAttribute('xml:lang') || '').toLowerCase();
  let ld = {}; for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) { try { const j = JSON.parse(s.textContent), l = [].concat(j['@graph'] || j); ld = l.find(x => /Article|Posting|Book|Report/.test(x['@type'])) || ld; } catch { /* malformed */ } }
  const author = ld.author && [].concat(ld.author).map(a => a.name || (typeof a === 'string' ? a : '')).filter(Boolean).join(', ');
  const styles = new Styles(); for (const s of doc.querySelectorAll('style')) styles.add(s.textContent);
  const body = doc.body || doc.querySelector('body'), gone = clear(body), part = mainPart(body);
  if (part !== body) {
    const rest = body.cloneNode(false), twin = [...body.querySelectorAll('*')].indexOf(part), copy = body.cloneNode(true), other = [...copy.querySelectorAll('*')][twin];
    const h1 = body.querySelector('h1'); if (h1 && !part.contains(h1)) { part.prepend(h1); const o = copy.querySelector('h1'); if (o) o.remove(); }
    if (other) other.remove(); rest.append(...copy.childNodes); const t = rest.textContent.replace(/\s+/g, ' ').trim(); if (solid(t)) gone.push({ s: t.slice(0, 4000), why: 'outside the article', n: solid(rest.textContent) });
  }
  progress(0.2);
  const title = q('meta[property="og:title"]') || ld.headline || q('title') || q('h1'), h1 = part.querySelector('h1'), site = q('meta[property="og:site_name"]');
  let clean = title.replace(/\s+/g, ' ').trim(); if (h1 && h1.textContent.trim().length > 3 && clean.toLowerCase().includes(h1.textContent.replace(/\s+/g, ' ').trim().toLowerCase())) clean = h1.textContent.replace(/\s+/g, ' ').trim(); else clean = clean.replace(/\s+[|–—·-]\s+[^|–—·]{2,40}$/, '') || clean;
  clean = clean.replace(/^The Project Gutenberg e-?Book of\s+/i, '').replace(/,? by .*$/i, m => /gutenberg/i.test(title) ? '' : m);

  const assets = new Map(), addData = (blob, type, w, h) => { const a = { id: 'a' + assets.size, type, w, h, size: blob.length, bytes: () => blob }; assets.set(a.id, a); return a; };
  const base = q('base', 'href') || q('link[rel=canonical]', 'href') || q('meta[property="og:url"]') || '';
  const file = { body: part, css: styles.resolve(part), key: id => '#' + id, resolve: h => { if (h.startsWith('#')) { try { return '#' + decodeURIComponent(h.slice(1)); } catch { return h; } } const i = h.indexOf('#'); if (i > 0 && (base && h.startsWith(base + '#') || /^[\w-]+\.x?html?#/.test(h) && part.querySelector(`[id="${CSS.escape(h.slice(i + 1))}"]`))) return h.slice(i); return null; } };
  const found = findNotes([file]), pages = [], labels = new Map();
  const host = {
    want: found.want, refs: found.refs, hide: found.hide, back: found.back, key: file.key, asset: src => /^data:/.test(src) ? dataAsset(src, addData) : null,
    drawing: el => { const b = svgBytes(el), d = sniffImage(b); return d && d.w && d.w < 40 ? null : addData(b, 'image/svg+xml', d ? d.w : 0, d ? d.h : 0); },
    link: h => { const k = file.resolve(h); if (k) return { to: k }; try { const u = new URL(h, base || undefined).href; return /^(https?|mailto):/i.test(u) ? { u } : null; } catch { return null; } },
    page: n => { if (!n) return -1; if (!labels.has(n)) { labels.set(n, pages.length); pages.push({ n }); } return labels.get(n); },
  };
  const walker = new Walker(host), pause = breather(); walker.document(part, file.css, lang); await pause(); progress(0.7);
  const notes = new Map(), counted = walker.count; for (const [id, n] of found.list) { walker.count = n.inflow ? { read: 0, marks: 0, hidden: 0 } : counted; notes.set(id, { ...n, html: noteHtml(walker, n, { ...host, back: new Set([...found.back, ...(n.lead || [])]), want: new Set() }) }); }
  walker.count = counted;
  const done = finish(walker.blocks, { notes, pages, title: clean, article: true }), sample = done.blocks.slice(0, 300).map(b => textOf(b.h)).join(' ').slice(0, 20000);
  const by = done.blocks.find(b => b.k === 'by'), aside = [...gone, ...walker.aside], count = tally(counted, done); count.aside = gone.reduce((n, g) => n + g.n, 0);
  progress(1);
  return {
    meta: { title: clean || name.replace(/\.\w+$/, ''), author: (author || q('meta[name=author]') || q('meta[property="article:author"]').replace(/^https?:.*/, '') || q('[rel=author]') || (by ? textOf(by.h).replace(/^by\s+/i, '').split(/[·|\n]/)[0].trim() : '')).slice(0, 160), lang, publisher: site, year: (/\b(1[5-9]|20)\d\d\b/.exec(q('meta[property="article:published_time"]') || ld.datePublished || q('meta[name=citation_publication_date]') || q('meta[name=citation_date]') || q('meta[name="dc.date" i]') || q('meta[name="dcterms.date" i]') || q('meta[name=date]') || '') || [''])[0], about: q('meta[name=description]').slice(0, 1500), url: /^https?:/.test(base) ? base : '' },
    ...done, assets, cover: null, rtl: isRtl(lang, sample) || /rtl/i.test(doc.documentElement.getAttribute('dir') || body.getAttribute('dir') || ''), lang, aside, report: { count, media: walker.media || 0, gone: done.blocks.filter(b => b.t === 'gone').length },
  };
}
