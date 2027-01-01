/* Reads one PDF page into plain geometry: text runs, fonts, ruled lines, picture regions and links.
 * Knows PDF.js; nothing after this file does. */
import { mul, boxOf, area } from './geometry.js';

const SPACE = /[\s\u00a0\u2000-\u200a\u202f\u3000]/;
export const solid = s => { let n = 0; for (const c of s) if (!SPACE.test(c)) n++; return n; };

/** What a PostScript font name says about its style. */
export function fontStyle(raw) {
  const name = (raw || '').replace(/^[A-Z]{6}\+/, ''), n = name.replace(/PSMT$|PS$|MT$/, '');
  const cm = /^(CM|SF|LM|EC|TC|EU|PL|CS|VN)/.test(n);
  return {
    name,
    b: /bold|black|heavy|demi|ultra(?!light)/i.test(n) || /[-_ ,](bd|blk|sb|b|bi)$/i.test(n) || /-Medi(Ital|Obli)?$/.test(n) || /^LinLibertine.*[OT][BZ]/.test(n) || (cm && /^..BX|^LM.*Bold|^SFB|^ECB/.test(n)),
    i: /ital|obli|slant|kursiv|cursiv|inclined/i.test(n) || /[-_ ,](it|ita|i|bi|obl)$/i.test(n) || /^LinLibertine.*I$/.test(n) || (cm && /^..(TI|SL|BXTI|BXSL|MI|U)\d|^SF(TI|SL|BI)|^EC(TI|SL|BI)/.test(n)),
    sc: /small ?caps|smcp|[-_ ](sc|osf ?sc|scosf)\b|caps?10|CSC|LMRomanCaps|SFCC|expert ?sc|SC\d*(-|$)/i.test(n) && !/^(all|disp).*caps/i.test(n),
    mono: /courier|mono(?!type)|typewriter|consol|menlo|inconsol|CMTT|SFTT|LMMono|code ?pro|fixed/i.test(n),
    math: /^(CMMI|CMSY|CMEX|MSAM|MSBM|EUFM|EUSM|RSFS|LMMathI|LMMathS|LMMathE|MathematicalPi|MTSY|MTMI|MTEX|EURM|TeX.*Math|STIXMath|CambriaMath)|Symbol(MT)?$|Math(I|S|E)/i.test(n),
  };
}

/** Some fonts call a letter by a wrong name: in a row of codes that stand for a, b, c … one says "R" where "r" belongs
 * (small capitals in PDFs made by XeTeX). codes: Map code -> letter. Returns the codes that are wrong, with the right letter. */
export function misnamed(codes) {
  const rows = new Map(), out = new Map(); for (const [c, u] of codes) if (u >= 'a' && u <= 'z' && u.length === 1) { const o = c - u.charCodeAt(0); if (!rows.has(o)) rows.set(o, new Set()); rows.get(o).add(u); }
  for (const [c, u] of codes) if (u >= 'A' && u <= 'Z' && u.length === 1) { const r = rows.get(c - u.toLowerCase().charCodeAt(0)); if (r && r.size >= 6) out.set(c, u.toLowerCase()); }
  return out.size > 3 ? new Map() : out;
}
/** What the drawing operators say about letters, as replacements [font, wrong, right] with a little of what stands around them. */
function letterFixes(runs, known) {
  const fixes = [], seen = new Set(); for (const [f, l] of runs) { if (!known.has(f)) known.set(f, new Map()); const k = known.get(f); if (k.size < 2000) for (const g of l) if (g && g.unicode) k.set(g.originalCharCode, g.unicode); }
  const wrong = new Map(); for (const f of new Set(runs.map(r => r[0]))) { const w = misnamed(known.get(f)); if (w.size) wrong.set(f, w); } if (!wrong.size) return fixes;
  const gap = g => !g || (typeof g === 'number' ? g < -180 : !g.unicode || SPACE.test(g.unicode)), part = (l, i, d, n) => { let s = ''; for (let k = i + d; k >= 0 && k < l.length && n > 0; k += d) { if (gap(l[k])) break; if (typeof l[k] === 'number') continue; s = d > 0 ? s + l[k].unicode : l[k].unicode + s; n--; } return s; };
  for (const [f, l] of runs) { const w = wrong.get(f); if (w) l.forEach((g, i) => { if (!g || !w.has(g.originalCharCode)) return; const a = part(l, i, -1, 2), z = part(l, i, 1, 4), key = f + a + g.unicode + z; if ((a + z).length > 1 && !seen.has(key)) { seen.add(key); fixes.push([f, a + g.unicode + z, a + w.get(g.originalCharCode) + z]); } }); }
  return fixes;
}

function scanOperators(ol, OPS, T, known) {
  const rules = [], boxes = [], stack = [], runs = [];
  let m = T.slice(), fill = '#000000', mode = 0, hidden = 0, shown = 0, skip = 0, font = '';
  const image = kind => { const b = boxOf(m, 0, 0, 1, 1); if (area(b) > 40) boxes.push({ b, kind }); };
  const HIDE = new Set([OPS.endPath]), FILLS = new Set([OPS.fill, OPS.eoFill]);
  for (let i = 0; i < ol.fnArray.length; i++) {
    const f = ol.fnArray[i], a = ol.argsArray[i];
    if (f === OPS.beginAnnotation) { skip++; continue; }
    if (f === OPS.endAnnotation) { skip--; continue; }
    if (skip > 0) continue;
    switch (f) {
      case OPS.save: stack.push([m, fill, mode, font]); break;
      case OPS.restore: if (stack.length) [m, fill, mode, font] = stack.pop(); break;
      case OPS.setFont: font = a[0]; break;
      case OPS.transform: m = mul(m, a); break;
      case OPS.paintFormXObjectBegin: stack.push([m, fill, mode, font]); if (a && a[0]) m = mul(m, a[0]); break;
      case OPS.beginGroup: stack.push([m, fill, mode, font]); if (a && a[0] && a[0].matrix) m = mul(m, a[0].matrix); break;
      case OPS.paintFormXObjectEnd: case OPS.endGroup: if (stack.length) [m, fill, mode, font] = stack.pop(); break;
      case OPS.setFillRGBColor: fill = typeof a[0] === 'string' ? a[0] : '#' + [...a].slice(0, 3).map(v => (v | 0).toString(16).padStart(2, '0')).join(''); break;
      case OPS.setTextRenderingMode: mode = a[0]; break;
      case OPS.showText: { const n = a[0] ? a[0].length : 0; if (n) runs.push([font, a[0]]); if (mode === 3 || mode === 7) hidden += n; else shown += n; break; }
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintInlineImageXObjectGroup: case OPS.paintImageXObjectRepeat: image('image'); break;
      case OPS.paintImageMaskXObject: case OPS.paintImageMaskXObjectGroup: case OPS.paintImageMaskXObjectRepeat: image('mask'); break;
      case OPS.shadingFill: break;
      case OPS.constructPath: {
        const [paint, data, mm] = a;
        if (HIDE.has(paint) || !mm || (FILLS.has(paint) && /^#f[c-f]f[c-f]f[c-f]$/i.test(fill))) break;
        tracePath(data && data[0], mm, m, rules, boxes);
      }
    }
  }
  return { rules, boxes, hidden, shown, fixes: letterFixes(runs, known) };
}

/** Straight horizontal and vertical strokes become rules (tables, footnote separators); anything else is drawing. */
function tracePath(d, mm, m, rules, boxes) {
  const whole = boxOf(m, mm[0], mm[1], mm[2], mm[3]), w = whole[2] - whole[0], h = whole[3] - whole[1];
  const thin = b => (b[3] - b[1] < 2.2 && b[2] - b[0] > 10) || (b[2] - b[0] < 2.2 && b[3] - b[1] > 10);
  if (thin(whole)) { rules.push(whole); return; }
  if (!d || d.length > 6000) { boxes.push({ b: whole, kind: 'path', busy: true }); return; }
  const P = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  let i = 0, cur = null, start = null, curved = false, sub = [], subs = [];
  const seg = (p, q) => sub.push([p, q]);
  while (i < d.length) {
    const op = d[i++];
    if (op === 0) { if (sub.length) subs.push(sub); sub = []; cur = start = P(d[i], d[i + 1]); i += 2; }
    else if (op === 1) { const p = P(d[i], d[i + 1]); i += 2; if (cur) seg(cur, p); cur = p; }
    else if (op === 2) { curved = true; cur = P(d[i + 4], d[i + 5]); i += 6; }
    else if (op === 3) { curved = true; cur = P(d[i + 2], d[i + 3]); i += 4; }
    else if (op === 4) { if (cur && start) seg(cur, start); cur = start; }
    else break;
  }
  if (sub.length) subs.push(sub);
  let straight = !curved;
  if (straight) for (const s of subs) for (const [p, q] of s) if (Math.abs(p[0] - q[0]) > 0.6 && Math.abs(p[1] - q[1]) > 0.6) { straight = false; break; }
  if (!straight) { if (w > 1 || h > 1) boxes.push({ b: whole, kind: 'path', busy: d.length > 60 }); return; }
  for (const s of subs) {   // rectangles and grids: keep their thin parts as rules, their area as a plain frame
    let b = null;
    for (const [p, q] of s) { const e = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; b = b ? [Math.min(b[0], e[0]), Math.min(b[1], e[1]), Math.max(b[2], e[2]), Math.max(b[3], e[3])] : e; }
    if (!b) continue;
    if (thin(b)) rules.push(b); else if (area(b) > 60) boxes.push({ b, kind: 'rect' });
  }
}

/** ctx: { OPS, fonts: Map, tagged, light }. `light` skips the drawing operators, which for a scan means decoding a
 *  huge picture only to learn that it fills the page; engine.js uses it once a long run of scanned pages is certain. */
export async function readPage(page, index, ctx) {
  const vp = page.getViewport({ scale: 1 }), T = vp.transform;
  const raw = { i: index, w: vp.width, h: vp.height, items: [], rules: [], boxes: [], links: [], hidden: 0, shown: 0, chars: 0 };
  const tc = await page.getTextContent({ includeMarkedContent: !!ctx.tagged });
  raw.lang = tc.lang || null;
  if (ctx.light) Object.assign(raw, { boxes: [{ b: [0, 0, vp.width, vp.height], kind: 'image' }], hidden: tc.items.reduce((n, it) => n + (it.str ? it.str.length : 0), 0) });
  else {
    try { Object.assign(raw, scanOperators(await page.getOperatorList(), ctx.OPS, T, ctx.codes ||= new Map())); }
    catch (e) { raw.opsFailed = String(e && e.message || e); }
  }
  let roles = null;
  if (ctx.tagged) { try { roles = tagRoles(await page.getStructTree()); } catch { roles = null; } }
  const open = [];
  let n = 0;
  for (const it of tc.items) {
    if (it.type) {
      if (it.type === 'endMarkedContent') open.pop();
      else open.push(it.tag === 'Artifact' ? 'Artifact' : (it.id && roles && roles.get(it.id)) || null);
      continue;
    }
    if (!it.str) continue;
    const m = mul(T, it.transform), size = Math.hypot(m[2], m[3]) || it.height || 1;
    if (!ctx.fonts.has(it.fontName)) {
      let f = null;
      try { f = page.commonObjs.has(it.fontName) ? page.commonObjs.get(it.fontName) : null; } catch { /* not resolved */ }
      const st = fontStyle(f && f.name), css = tc.styles[it.fontName] || {};
      if (/mono/.test(css.fontFamily || '') && !st.math) st.mono = st.mono || /mono|courier|typewriter/i.test(st.name);
      if (f || !ctx.light) ctx.fonts.set(it.fontName, st);
    }
    let s = it.str; for (const [f, bad, good] of raw.fixes || []) if (f === it.fontName && s.includes(bad)) s = s.replaceAll(bad, good);
    const c = solid(s); raw.chars += c;
    const g = it.gaps && it.gaps.length === [...s].reduce((k, ch) => k + (SPACE.test(ch) ? 0 : ch.length), 0) ? Int16Array.from(it.gaps) : null;
    raw.items.push({
      n: n++, s, x: m[4], y: m[5], w: it.width, z: size, f: it.fontName, d: it.dir === 'rtl' ? 1 : 0,
      a: Math.atan2(m[1], m[0]), c, r: [...open].reverse().find(Boolean) || null, g,
    });
  }
  try {
    for (const an of await page.getAnnotations()) if (an.subtype === 'Link' && an.url && /^(https?|mailto):/i.test(an.url)) raw.links.push({ b: boxOf(T, ...an.rect), u: an.url });
  } catch { /* links are a nicety */ }
  page.cleanup(); delete raw.fixes;
  return raw;
}

function tagRoles(tree) {
  const map = new Map();
  const walk = (n, role) => {
    if (!n) return;
    if (n.type === 'content') { if (role) map.set(n.id, role); return; }
    const r = /^(H[1-6]?|Title|Note|FENote|Caption|Figure|Table|BlockQuote|LI|LBody|Lbl|TOCI|Code|Formula|BibEntry|Artifact)$/.test(n.role) ? n.role : role;
    (n.children || []).forEach(c => walk(c, r));
  };
  walk(tree, null);
  return map;
}
