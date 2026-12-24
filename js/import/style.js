/* A small cascade for inert documents. Publishers mark italics, verse lines and centred titles with classes, so an
 * importer that ignores style sheets loses them. Nothing is rendered or loaded: selectors are matched on parsed DOM. */

const WANT = ['display', 'visibility', 'font-style', 'font-weight', 'font-variant-caps', 'font-family', 'font-size', 'text-transform', 'text-align',
  'text-decoration-line', 'vertical-align', 'white-space', 'white-space-collapse', 'margin-left', 'margin-right', 'padding-left', 'text-indent', 'direction', 'list-style-type', 'float', 'margin-top', 'letter-spacing'];

function specificity(sel) {
  const s = sel.replace(/:not\(([^)]*)\)/g, ' $1 ').replace(/\\./g, 'x');
  const a = (s.match(/#[\w-]+/g) || []).length, b = (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length;
  const c = (s.replace(/\[[^\]]*\]|[.#:][\w-]+/g, ' ').match(/[a-z][\w|-]*/gi) || []).length;
  return a * 10000 + b * 100 + c;
}

export class Styles {
  constructor() { this.rules = []; this.n = 0; }

  add(css) {
    let sheet; const clean = css.replace(/@import[^;]+;/g, '').replace(/@namespace[^;]+;/g, '');
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(clean); } catch { return; }
    const take = rules => {
      for (const r of rules) {
        if (r.selectorText !== undefined && r.style) {
          const d = {}; let any = false;
          for (const p of WANT) { const v = r.style.getPropertyValue(p); if (v) { d[p] = v.trim().toLowerCase(); any = true; if (r.style.getPropertyPriority(p)) (d.bang ||= {})[p] = 1; } }
          if (any) for (const sel of splitSelectors(r.selectorText)) this.rules.push({ sel, d, w: specificity(sel), n: this.n++, cls: (sel.replace(/:not\([^)]*\)/g, '').match(/\.[\w-]+/g) || []).map(c => c.slice(1)) });
        } else if (r.cssRules && !(r.media && /dark|print|amzn|speech|min-width:\s*[6-9]\d\d/i.test(r.media.mediaText) && !/not amzn/i.test(r.media.mediaText))) take(r.cssRules);
      }
    };
    take(sheet.cssRules);
  }

  /** Map(element -> declared properties) for everything under root. */
  resolve(root) {
    const out = new Map(), used = new Set();
    for (const el of root.querySelectorAll('[class]')) for (const c of el.classList) used.add(c);
    for (const r of [...this.rules].sort((a, b) => a.w - b.w || a.n - b.n)) {
      if (r.cls.length && !r.cls.every(c => used.has(c))) continue;
      let hits; try { hits = root.querySelectorAll(r.sel); } catch { continue; }
      for (const el of hits) put(out, el, r.d);
    }
    for (const el of root.querySelectorAll('[style]')) {
      const d = {}, st = el.style; if (!st || !st.length) continue;
      for (const p of WANT) { const v = st.getPropertyValue(p); if (v) d[p] = v.trim().toLowerCase(); }
      put(out, el, d);
    }
    return out;
  }
}

function put(out, el, d) {
  let o = out.get(el); if (!o) out.set(el, o = {});
  for (const p in d) { if (p === 'bang') continue; if (o.bang && o.bang[p] && !(d.bang && d.bang[p])) continue; o[p] = d[p]; }
  if (d.bang) o.bang = { ...o.bang, ...d.bang };
}

function splitSelectors(s) {
  const out = []; let depth = 0, cur = '';
  for (const c of s) { if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--; if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c; }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(x => !/::?(before|after|first-l|selection|hover|active|focus|visited|link)/.test(x));
}

/** Lengths as multiples of the text size. */
export function em(v) {
  const m = /^(-?[\d.]+)(em|rem|px|pt|%|ex|ch|in|cm|mm|vw)?$/.exec(v || ''); if (!m) return 0;
  const n = parseFloat(m[1]);
  return { em: n, rem: n, px: n / 16, pt: n / 12, '%': n / 100 * 30, ex: n / 2, ch: n / 2, in: n * 6, cm: n * 2.4, mm: n * 0.24, vw: n * 0.3 }[m[2]] ?? (n === 0 ? 0 : n / 16);
}
