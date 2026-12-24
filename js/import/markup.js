/* Text -> inert DOM. Nothing parsed here is ever attached to the page. */
import { typesOf } from './walk.js';

const known = new Map([['amp', '&amp;'], ['lt', '&lt;'], ['gt', '&gt;'], ['quot', '&quot;'], ['apos', '&apos;']]);
const entity = n => { if (!known.has(n)) { const t = new DOMParser().parseFromString(`<p>&${n};</p>`, 'text/html').body.textContent; known.set(n, t.startsWith('&') ? '&amp;' + t.slice(1) : t); } return known.get(n); };
const VOID = 'area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr';

export function parseMarkup(s, strict = /^\s*(<\?xml|<!DOCTYPE[^>]*XHTML|(<!--[\s\S]*?-->\s*)*<html[^>]*xmlns)/i.test(s.slice(0, 1500))) {
  if (strict) {
    const d = new DOMParser().parseFromString(s.replace(/&([a-z][a-z0-9]*);/gi, (m, n) => entity(n)).replace(/&(?!#?\w+;)/g, '&amp;'), 'application/xhtml+xml');
    if (!d.querySelector('parsererror') && d.querySelector('body')) return alias(d);
  }
  const t = s.replace(/<\?xml[^>]*\?>/, '').replace(new RegExp(`<(?!(?:${VOID}|path|rect|circle|ellipse|line|polygon|polyline|image|use|stop|mspace|mprescripts|none)\\b)([a-z][\\w:-]*)((?:\\s+[\\w:-]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?)*)\\s*/>`, 'gi'), '<$1$2></$1>');
  return alias(new DOMParser().parseFromString(t, 'text/html'));
}
/** epub:type in a form that selectors can reach whichever parser was used. */
function alias(d) { for (const el of d.querySelectorAll('*')) { const t = el.getAttribute('epub:type'); if (t) el.setAttribute('data-epub-type', t); } return d; }

export function parseXml(s) { const d = new DOMParser().parseFromString(s, 'application/xml'); return d.querySelector('parsererror') && !d.documentElement.childElementCount ? null : d; }
export const all = (el, name) => [...el.getElementsByTagNameNS('*', name)];
export const one = (el, name) => el.getElementsByTagNameNS('*', name)[0] || null;

/** Lets the interface breathe during long work. */
export function breather(ms = 24) { let t = performance.now(); return async () => { if (performance.now() - t > ms) { await new Promise(r => setTimeout(r)); t = performance.now(); } }; }

const RTL = /^(ar|fa|he|iw|ur|ps|sd|ug|yi|dv|ckb|arc|syr)\b/i;
export const isRtl = (lang, sample) => { if (lang && RTL.test(lang)) return true; const r = (sample.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g) || []).length, l = (sample.match(/\p{L}/gu) || []).length; return l > 0 && r > 0.5 * l; };
export { typesOf };
