/* Where things are on the page and in which order they are read: pictures, columns, bands, tables, display equations. */
import { union, area, overlap, median, mode, quantile } from './geometry.js';
import { lineSize } from './lines.js';

const CAPTION = /^(fig(ure|s|\.)?|plate|abb(ildung|\.)?|tafel|table|tab(elle|leau|\.)|illustration|map|chart|diagram|scheme|listing|algorithm|exhibit|شکل|جدول|تصویر|نمودار)\s*\.?\s*([0-9\u06f0-\u06f9]+([.\-–][0-9]+)*|[IVXLC]+|[A-Z])\b/i;
export const isCaption = s => CAPTION.test(s);
const MATHCH = /[=+−±×÷∑∏∫√∂∞∈∉⊂⊆∪∩∀∃→←⇒⇔≤≥≠≈≡∝∇∆·⟨⟩‖^\u0370-\u03ff\u2200-\u22ff\u{1d400}-\u{1d7ff}]/gu;

/** Body size, family and line pitch of a document, from every line fragment. */
export function documentStats(pages, fonts) {
  const zs = [], ws = [], fam = new Map();
  for (const p of pages) for (const g of p.segs) { zs.push(g.z); ws.push(g.n); }
  let z = mode(zs, ws, 0.25).value || 10;
  const near = zs.map((v, i) => [v, ws[i]]).filter(([v]) => Math.abs(v - z) <= 0.4);
  if (near.length) z = near.reduce((s, [v, w]) => s + v * w, 0) / near.reduce((s, [, w]) => s + w, 0);
  for (const p of pages) for (const g of p.segs) if (Math.abs(g.z - z) < 0.5) for (const q of g.parts) fam.set(q.it.f, (fam.get(q.it.f) || 0) + q.it.c);
  const font = [...fam].sort((a, b) => b[1] - a[1])[0];
  const dys = [];
  for (const p of pages) {
    const s = p.segs.filter(g => Math.abs(g.z - z) < 0.5 && g.n > 15).sort((a, b) => a.y - b.y);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && j < i + 8; j++) { const d = s[j].y - s[i].y; if (d > 0.8 * z && d < 3 * z && Math.min(s[i].x1, s[j].x1) - Math.max(s[i].x0, s[j].x0) > 0.4 * (s[i].x1 - s[i].x0)) { dys.push(d); break; } }
  }
  return { z, font: font ? font[0] : null, bold: !!(font && (fonts.get(font[0]) || {}).b), pitch: dys.length ? mode(dys, null, 0.25).value : 1.25 * z };
}

/** Clusters of drawing and images that are pictures rather than decoration. */
function pictures(p, st) {
  const page = p.w * p.h, clusters = [];
  let whole = null, small = 0;
  for (const x of p.boxes) {
    const b = [Math.max(0, x.b[0]), Math.max(0, x.b[1]), Math.min(p.w, x.b[2]), Math.min(p.h, x.b[3])];
    if (b[2] <= b[0] || b[3] <= b[1]) continue;
    if (area(b) > 0.8 * page) { if (x.kind === 'image' || x.kind === 'mask') whole = b; continue; }
    let c = { b, images: x.kind === 'image' || x.kind === 'mask' ? 1 : 0, paths: x.kind === 'path' ? 1 : 0, busy: x.busy ? 1 : 0, rects: x.kind === 'rect' ? 1 : 0 };
    if (clusters.length > 1200) { small++; continue; }
    for (let i = clusters.length - 1; i >= 0; i--) {
      const o = clusters[i];
      if (b[0] - 5 <= o.b[2] && b[2] + 5 >= o.b[0] && b[1] - 5 <= o.b[3] && b[3] + 5 >= o.b[1] || (c.b[0] <= o.b[2] && c.b[2] >= o.b[0] && c.b[1] <= o.b[3] && c.b[3] >= o.b[1])) {
        c = { b: union(c.b, o.b), images: c.images + o.images, paths: c.paths + o.paths, busy: c.busy + o.busy, rects: c.rects + o.rects }; clusters.splice(i, 1);
      }
    }
    clusters.push(c);
  }
  for (let pass = 0; pass < 2; pass++) for (const r of p.rules) for (const c of clusters) {           // axes and frames of a drawing are thin rules
    if (!c.paths || (c.seen ||= new Set()).has(r)) continue;
    if (r[0] - 4 <= c.b[2] && r[2] + 4 >= c.b[0] && r[1] - 4 <= c.b[3] && r[3] + 4 >= c.b[1]) { c.b = union(c.b, r); c.paths++; c.seen.add(r); }
  }
  const caps = new Set(), byY = [...p.segs].sort((a, b) => a.y - b.y);
  byY.forEach((g, i) => { if (isCaption(g.text)) { caps.add(g); let last = g; for (let j = i + 1; j < byY.length && byY[j].y - last.y < 1.45 * g.z; j++) if (Math.abs(byY[j].z - g.z) < 0.3 && byY[j].x0 < g.x1 && byY[j].x1 > g.x0) { caps.add(byY[j]); last = byY[j]; } } });
  const figs = [];
  for (const c of clusters) {
    let b = c.b; const w = b[2] - b[0], h = b[3] - b[1];
    const pic = (c.images && w >= 22 && h >= 22) || ((c.paths >= 3 || c.busy) && w >= 36 && h >= 26 && area(b) > 1800) || (c.rects + c.paths >= 8 && w >= 60 && h >= 40);
    if (!pic) { small += c.images + c.paths; continue; }
    const within = p.segs.filter(g => !caps.has(g) && g.x0 < b[2] && g.x1 > b[0] && g.y - 0.3 * g.z > b[1] && g.y - 0.3 * g.z < b[3]);
    const chars = within.reduce((n, g) => n + g.n, 0), prose = within.filter(g => g.x1 - g.x0 > 0.55 * w && g.n > 24 && Math.abs(g.z - st.z) < 1.2).length;
    if (prose >= 5 && chars > 350 && !(c.busy > 3 && prose < 0.3 * within.length)) { small++; continue; }     // a tinted panel or a picture behind running text
    const take = new Set(within.filter(g => g.x0 > b[0] - 0.25 * (g.x1 - g.x0) && g.x1 < b[2] + 0.25 * (g.x1 - g.x0)));
    if (c.paths || c.rects) for (let pass = 0; pass < 3; pass++) for (const g of p.segs) {         // axis labels hang just outside the drawing
      if (take.has(g) || caps.has(g) || g.n > 34 || g.z > 1.02 * st.z) continue;
      const small = g.z < 0.95 * st.z, near = g.x0 < b[2] + (small ? 16 : 6) && g.x1 > b[0] - (small ? 16 : 6) && g.top < b[3] + (small ? 14 : 5) && g.bot > b[1] - (small ? 14 : 5);
      const beside = p.segs.some(o => o !== g && !take.has(o) && Math.abs(o.y - g.y) < 2 && (o.x0 - g.x1 < 1.2 * g.z && o.x0 >= g.x1 || g.x0 - o.x1 < 1.2 * g.z && o.x1 <= g.x0));
      if (near && !beside) { take.add(g); b = union(b, [g.x0, g.top, g.x1, g.bot]); }
    }
    for (const g of take) b = union(b, [g.x0, g.top, g.x1, g.bot]);
    figs.push({ fig: 'pic', b, segs: [...take], image: c.images > 0 && !c.paths });
  }
  for (let i = 0; i < figs.length; i++) for (let j = figs.length - 1; j > i; j--) if (overlap(figs[i].b, figs[j].b) > 0.25 * Math.min(area(figs[i].b), area(figs[j].b))) { figs[i] = { ...figs[i], b: union(figs[i].b, figs[j].b), segs: [...new Set([...figs[i].segs, ...figs[j].segs])], image: figs[i].image && figs[j].image }; figs.splice(j, 1); }
  return { figs, whole, small };
}

/** Lattices of ruled lines, and groups between a top and a bottom rule, whose rows have cells. */
function tables(p, st, taken) {
  const out = [], free = p.segs.filter(g => !taken.has(g));
  const hs = p.rules.filter(r => r[2] - r[0] > 40 && r[3] - r[1] < 2.3).sort((a, b) => a[1] - b[1]);
  const used = new Set();
  for (let i = 0; i < hs.length; i++) {
    if (used.has(i)) continue;
    let last = i; const grp = [i];
    for (let j = i + 1; j < hs.length; j++) {
      if (hs[j][1] - hs[last][1] > 260) break;
      const same = Math.min(hs[i][2], hs[j][2]) - Math.max(hs[i][0], hs[j][0]) > 0.6 * Math.min(hs[i][2] - hs[i][0], hs[j][2] - hs[j][0]);
      if (same && hs[j][0] >= hs[i][0] - 6 && hs[j][2] <= hs[i][2] + 6) { grp.push(j); last = j; }
    }
    if (grp.length < 2) continue;
    const b = [Math.min(...grp.map(k => hs[k][0])), hs[i][1], Math.max(...grp.map(k => hs[k][2])), hs[last][3]];
    const inT = free.filter(g => g.y - 0.3 * g.z > b[1] && g.y - 0.3 * g.z < b[3] && g.x0 > b[0] - 12 && g.x1 < b[2] + 12);
    const rows = rowGroups(inT), multi = rows.filter(r => r.length >= 2).length;
    if (rows.length >= 2 && multi >= 0.5 * rows.length && multi >= 2 && !proseLike(inT, b, st)) { grp.forEach(k => used.add(k)); out.push(grow({ fig: 'table', b, segs: inT }, p, st)); }
  }
  return out;
}
/** Rows of many short cells across the whole page (tables without rules that ignore the page's columns). */
function wideTables(p, st, taken) {
  const rows = rowGroups(p.segs.filter(g => !taken.has(g))), out = [];
  const cells = r => { const c = []; for (const g of r) { const q = c.at(-1); if (q && g.x0 - q.x1 < 1.0 * st.z) { q.x1 = g.x1; q.n += g.n; } else c.push({ x0: g.x0, x1: g.x1, n: g.n, text: g.text }); } return c; };
  const many = rows.map(r => { const c = cells(r); return c.length >= 5 && c.reduce((n, x) => n + x.n, 0) / c.length < 13 ? c : null; });
  for (let i = 0; i < rows.length; i++) {
    if (!many[i]) continue;
    let j = i; while (j + 1 < rows.length && many[j + 1] && rows[j + 1].y - rows[j].y < 2.4 * st.pitch) j++;
    if (j - i >= 2 && aligned(many.slice(i, j + 1), st)) {
      if (i > 0 && rows[i].y - rows[i - 1].y < 1.6 * st.pitch && rows[i - 1].length >= 3 && !isCaption(rows[i - 1][0].text)) i--;
      const segs = rows.slice(i, j + 1).flat(); let b = null; for (const g of segs) b = union(b, [g.x0, g.top, g.x1, g.bot]);
      out.push({ fig: 'table', b, segs });
    }
    i = j;
  }
  return out;
}
const grow = t => { for (const g of t.segs) t.b = union(t.b, [g.x0, g.top, g.x1, g.bot]); return t; };
const proseLike = (segs, b) => segs.filter(g => g.n > 45 && g.x1 - g.x0 > 0.7 * (b[2] - b[0])).length > 0.4 * segs.length;

export function rowGroups(segs) {
  const rows = [];
  for (const g of [...segs].sort((a, b) => a.y - b.y)) {
    const r = rows.at(-1);
    if (r && Math.abs(r.y - g.y) < 0.32 * Math.min(r.z, g.z)) { r.push(g); r.z = Math.max(r.z, g.z); } else { const n = [g]; n.y = g.y; n.z = g.z; rows.push(n); }
  }
  rows.forEach(r => r.sort((a, b) => a.x0 - b.x0));
  return rows;
}

/** Best vertical gutter through a set of pieces, judged by how many lines stand side by side around it. */
function gutter(items, st, hint) {
  const x0 = Math.min(...items.map(g => g.x0)), x1 = Math.max(...items.map(g => g.x1)), W = x1 - x0;
  if (W < 14 * st.z || items.length < 6) return null;
  const sorted = [...items].sort((a, b) => a.y - b.y);
  let best = null;
  const test = (x, right = x, left = x) => {
    let score = 0, bands = [], cur = { l: [], r: [] };
    const close = () => {
      const { l, r } = cur; cur = { l: [], r: [] };
      if (!l.length && !r.length) return;
      let ok = false, s = 0;
      if (l.length && r.length) {
        const top = Math.max(l[0].y, r[0].y) - st.pitch, bot = Math.min(l.at(-1).y, r.at(-1).y) + st.pitch;
        const nl = l.filter(g => g.y >= top && g.y <= bot).length, nr = r.filter(g => g.y >= top && g.y <= bot).length;
        const gap = Math.min(...r.map(g => g.x0)) - (right > x ? quantile(l.map(g => g.x1), 0.8) : Math.max(...l.map(g => g.x1)));
        s = Math.min(nl, nr);
        ok = gap > 0.85 * st.z && s >= (hint ? 1 : 3);
        if (ok && gap > 1.5 * st.z) s += 0.2;
      }
      bands.push({ l, r, ok, s }); if (ok) score += s;
    };
    for (const g of sorted) {
      if (g.x1 <= right + 0.5 && g.x0 < x) cur.l.push(g); else if (g.x0 >= left - 0.5) cur.r.push(g);
      else { close(); bands.push({ span: g }); }
    }
    close();
    return { x, score, bands };
  };
  if (hint) {
    let r = test(hint); const R = r.bands.flatMap(b => b.ok ? b.r.filter(g => !g.fig) : []);
    if (R.length > 3) { const e = quantile(R.map(g => g.x0), 0.1) - 2; if (e > hint + 2) r = test(hint, e); }
    return r.score >= 1 ? r : null;
  }
  for (let x = x0 + 0.1 * W; x < x0 + 0.9 * W; x += 2) { const r = test(x); if (!best || r.score > best.score) best = r; else if (best && r.score === best.score && Math.abs(x - best.xe - 2) < 0.1) { /* plateau */ } if (r.score === best.score) best.xe = x; }
  if (!best || best.score < 4) return null;
  // both sides must look like text columns, not like a table, an index of numbers or a cast list
  const L = [], R = []; best.bands.forEach(b => { if (b.ok) { L.push(...b.l); R.push(...b.r); } });
  const wide = l => median(l.filter(g => !g.fig).map(g => g.x1 - g.x0)), wl = wide(L), wr = wide(R), words = l => { const t = l.map(g => g.text || '').join(''); return t ? (t.match(/\p{L}/gu) || []).length / t.length : 1; };
  const min = Math.max(5.5 * st.z, 0.12 * W);
  if (wl < min || wr < min || words(L) < 0.55 || words(R) < 0.55) return null;
  const mono = l => { let m = 0, n = 0; for (const g of l) if (!g.fig) { n += g.n; if (g.mono) m += g.n; } return n ? m / n : 0; };
  if (mono(L) > 0.6 && mono(R) > 0.6) return null;
  const rag = l => { const m = mode(l.map(g => g.x0), null, 2); return m.weight / l.length; };
  if (rag(R) < 0.3 && R.length > 5) return null;
  // an overfull line may hang into the gutter without touching the next column
  const edge = quantile(R.filter(g => !g.fig).map(g => g.x0), 0.1) - 2;
  return edge > best.x + 2 ? test(best.x, edge) : best;
}

function order(items, st, rtl, hints, depth = 0) {
  if (!items.length) return [];
  let g = depth < 4 ? gutter(items, st) : null;
  if (depth < 4) for (const h of hints) {
    const t = gutter(items, st, h);
    if (t && t.score >= 1 && (g ? Math.abs(g.x - h) > 8 && t.score >= 0.5 * g.score : t.bands.filter(b => b.span).length < items.length * 0.5)) { g = t; break; }
  }
  if (!g) return [{ items: items.sort((a, b) => a.y - b.y || a.x0 - b.x0) }];
  const out = []; let span = [];
  const flush = () => { if (span.length) { out.push(...order(span, st, rtl, span.length < items.length ? hints : [], span.length < items.length ? depth + 1 : 9)); span = []; } };
  for (const b of g.bands) {
    if (b.span) span.push(b.span);
    else if (!b.ok) span.push(...b.l, ...b.r);
    else { flush(); const L = order(b.l, st, rtl, [], depth + 1), R = order(b.r, st, rtl, [], depth + 1); [...L, ...R].forEach(c => { c.col = true; }); out.push(...(rtl ? [...R, ...L] : [...L, ...R])); }
  }
  flush();
  out.gutter = g.x;
  return out;
}

/** Finds figures and tables on every page, then the reading order. Pages get p.flows = [{ items, col }], p.kind, p.gutters. */
export function layoutPages(pages, st, fonts) {
  if (pages.length >= 4) {
    const spots = new Map(), key = x => x.b.map(v => Math.round(v / 3)).join(',');
    pages.forEach(p => new Set(p.boxes.filter(x => x.kind !== 'rect' && area(x.b) < 0.8 * p.w * p.h).map(key)).forEach(k => spots.set(k, (spots.get(k) || 0) + 1)));
    for (const p of pages) { const n = p.boxes.length; p.boxes = p.boxes.filter(x => (spots.get(key(x)) || 0) < Math.max(4, 0.5 * pages.length)); p.stamps = n - p.boxes.length; }
  }
  for (const p of pages) for (const g of p.segs) { let m = 0; for (const q of g.parts) if ((fonts.get(q.it.f) || {}).mono) m += q.it.c; g.mono = m > 0.6 * g.n; }
  for (const p of pages) {
    const pic = pictures(p, st); p.small = pic.small; p.whole = pic.whole;
    p.kind = p.chars < 12 && (pic.whole || pic.figs.some(f => area(f.b) > 0.5 * p.w * p.h)) ? 'scan' : p.ocr ? 'ocr' : 'text';
    if (p.kind === 'scan') { p.figs = []; p.flows = []; continue; }
    if (p.ocr) pic.figs = pic.figs.filter(f => f.segs.length < 3 && area(f.b) < 0.5 * p.w * p.h);
    const taken = new Set(pic.figs.flatMap(f => f.segs));
    const tab = tables(p, st, taken); tab.forEach(t => t.segs.forEach(g => taken.add(g)));
    for (const t of wideTables(p, st, taken)) { tab.push(t); t.segs.forEach(g => taken.add(g)); }
    p.figs = [...pic.figs, ...tab]; p.taken = taken;
    p.figs.forEach(f => { f.x0 = f.b[0]; f.x1 = f.b[2]; f.y = (f.b[1] + f.b[3]) / 2; });
  }
  const rtl = pages.reduce((n, p) => n + p.segs.reduce((m, g) => m + (g.d ? g.n : -g.n), 0), 0) > 0;
  const run = (p, hints) => order([...p.segs.filter(g => !p.taken.has(g)), ...p.figs], st, rtl, hints);
  const xs = [];
  for (const p of pages) if (p.kind !== 'scan') { p.flows = run(p, []); if (p.flows.gutter) xs.push(p.flows.gutter); }
  const live = pages.filter(p => p.kind !== 'scan').length;
  if (xs.length >= 2 && xs.length >= 0.3 * live) {        // a two-column document: be generous on short last pages
    const m = median(xs);
    for (const p of pages) if (p.kind !== 'scan' && !(p.flows.gutter && Math.abs(p.flows.gutter - m) < 8)) p.flows = run(p, [m]);
  }
  for (const p of pages) {
    p.columns = Math.max(1, ...(p.flows || []).map(() => 0), p.flows && p.flows.gutter ? 2 : 1);
    for (const f of p.flows) f.lines = toLines(f.items);
  }
  return { rtl, columns: xs.length >= 0.3 * live && live > 0 && xs.length > 0 };
}

/** Rows of a flow. A row is a figure, or a line of one or more segments. */
function toLines(items) {
  const lines = [];
  for (const it of items.sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    if (it.fig) { lines.push({ fig: it, y: it.b[1], y1: it.b[3], x0: it.b[0], x1: it.b[2], z: 0, b: it.b, p: it.p }); continue; }
    const l = lines.at(-1);
    if (l && !l.fig && (Math.abs(l.y - it.y) < 0.3 * Math.min(l.z, it.z) + 0.2 || (it.n <= 3 && l.segs.some(g => g.x1 <= it.x0 + 1 && it.x0 - g.x1 < 0.6 * l.z) && Math.abs(l.y - it.y) < 0.45 * l.z)) && !l.segs.some(g => Math.min(g.x1, it.x1) - Math.max(g.x0, it.x0) > 0.5 * Math.min(it.z, g.z))) { l.segs.push(it); continue; }
    lines.push({ y: it.y, z: it.z, segs: [it] });
  }
  for (const l of lines) if (!l.fig) {
    l.segs.sort((a, b) => a.x0 - b.x0);
    l.x0 = Math.min(...l.segs.map(g => g.x0)); l.x1 = Math.max(...l.segs.map(g => g.x1)); l.z = lineSize(l.segs);
    l.n = l.segs.reduce((n, g) => n + g.n, 0); l.y = l.segs.reduce((a, g) => g.n > a.n ? g : a, l.segs[0]).y;
    l.b = [l.x0, l.y - 0.76 * l.z, l.x1, l.y + 0.24 * l.z];
  }
  return lines;
}

const mathShare = (l, fonts) => {
  let m = 0, n = 0;
  for (const g of l.segs) for (const p of g.parts) { const f = fonts.get(p.it.f) || {}; n += p.it.c; m += f.math ? p.it.c : (p.s.replace(/[\u0370-\u03ff\u1f00-\u1fff]{3,}/g, 'x').match(MATHCH) || []).length; }
  return n ? m / n : 0;
};

/** Display equations and unruled tables inside a flow: replaced by crops, with their characters kept as alternative text. */
export function findDisplays(flow, st, fonts, edges) {
  const L = edges.L, R = edges.R, W = R - L, lines = flow.lines, out = [];
  const eq = lines.map(l => {
    if (l.fig) return false;
    const share = mathShare(l, fonts), num = /\(\s*[\dA-Z]+(\.\d+)*[a-z]?\s*\)$/.test(l.segs.at(-1).text) && l.segs.length > 1;
    const inset = l.x0 > L + 1.2 * st.z && (l.x1 < R - 1.2 * st.z || num);
    return (share > 0.28 && inset && l.n < 90) || (num && inset && share > 0.12) || (share > 0.5 && l.n < 14 && l.x1 - l.x0 < 0.5 * W && l.n > 0 && !/^\p{L}{3,}/u.test(l.segs[0].text));
  });
  // fragments of the same formula (limits, numerators) hang close by
  for (let pass = 0; pass < 2; pass++) lines.forEach((l, i) => {
    if (eq[i] || l.fig || l.n > 26 || l.x0 < L + 1.2 * st.z || l.x1 > R - 0.6 * st.z && l.segs.length < 2) return;
    const near = j => eq[j] && Math.abs(lines[j].y - l.y) < 1.15 * st.pitch;
    if ((near(i - 1) || near(i + 1)) && (mathShare(l, fonts) > 0.1 || l.z < 0.85 * st.z || l.n < 8)) eq[i] = true;
  });
  const cells = l => { const c = []; for (const g of l.segs) { const p = c.at(-1); if (p && g.x0 - p.x1 < 1.15 * st.z) { p.x1 = g.x1; p.n += g.n; p.text += ' ' + g.text; } else c.push({ x0: g.x0, x1: g.x1, n: g.n, text: g.text }); } return c; };
  const tab = lines.map(l => {
    if (l.fig) return null; const c = cells(l);
    if (c.length < 3) return null;
    if (c.length === 3 && /^[.\s·…]+$/.test(c[1].text)) return null;
    return c;
  });
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (eq[i]) { let j = i; while (j + 1 < lines.length && eq[j + 1] && lines[j + 1].y - lines[j].y < 2.2 * st.pitch) j++; out.push(crop('eq', lines.slice(i, j + 1))); i = j; continue; }
    if (tab[i]) {
      let j = i, hits = 1;
      while (j + 1 < lines.length && lines[j + 1].y - lines[j].y < 2.4 * st.pitch && (tab[j + 1] || (!lines[j + 1].fig && tab[j + 2] && lines[j + 1].x1 - lines[j + 1].x0 < 0.8 * W))) { j++; if (tab[j]) hits++; }
      if (hits >= 3 && aligned(tab.slice(i, j + 1).filter(Boolean), st)) { out.push(crop('table', lines.slice(i, j + 1))); i = j; continue; }
    }
    out.push(l);
  }
  flow.lines = out;
}
function aligned(rows, st) {
  const xs = []; rows.forEach(r => r.forEach((c, k) => { if (k) xs.push(c.x0, c.x1, (c.x0 + c.x1) / 2 + 1e4); }));
  const m = new Map(); xs.forEach(x => { const k = Math.round(x / 3); m.set(k, (m.get(k) || 0) + 1); });
  const strong = [...m.values()].filter(v => v >= 0.6 * rows.length).length;
  const avg = rows.flat().reduce((n, c) => n + c.n, 0) / rows.flat().length;
  return strong >= 2 && avg < 34;
}
function crop(kind, lines) {
  let b = null; const segs = [];
  for (const l of lines) if (l.fig) { b = union(b, l.b); segs.push(...l.fig.segs); } else { for (const g of l.segs) { segs.push(g); b = union(b, [g.x0, g.top - 0.1 * g.z, g.x1, g.bot + 0.1 * g.z]); for (const p of g.parts) b = union(b, [p.x0, p.it.y - 0.95 * p.it.z, p.x1, p.it.y + 0.32 * p.it.z]); } }
  const fig = { fig: kind, b, segs };
  return { fig, y: b[1], y1: b[3], x0: b[0], x1: b[2], z: 0, b };
}

/** Left and right text edges of a flow. */
export function edgesOf(lines, st) {
  const l = lines.filter(x => !x.fig && x.n > 3);
  if (!l.length) return { L: 0, R: 0, just: 0 };
  const w = l.map(x => x.n), L0 = mode(l.map(x => x.x0), w, 1.5), R0 = mode(l.map(x => x.x1), w, 1.5);
  const minL = quantile(l.map(x => x.x0), 0.02), maxR = quantile(l.map(x => x.x1), 0.98);
  // hanging paragraphs and block quotations can outnumber plain lines; the true margin is the leftmost edge that recurs
  const lefts = new Map(); l.forEach(x => { const k = Math.round(x.x0 / 2); lefts.set(k, (lefts.get(k) || 0) + 1); });
  let L = L0.value; for (const [k, c] of lefts) if (k * 2 < L - 2 && c + (lefts.get(k - 1) || 0) + (lefts.get(k + 1) || 0) >= Math.max(2, 0.08 * l.length)) L = Math.min(L, k * 2);
  L = Math.min(...l.map(x => x.x0).filter(x => Math.abs(x - L) < 3).concat(L + 3));
  const right = l.filter(x => Math.abs(x.x1 - R0.value) < 2).length / l.length;
  const just = right;
  const R = just > 0.3 ? Math.max(R0.value, ...l.map(x => x.x1).filter(x => Math.abs(x - R0.value) < 2)) : maxR;
  return { L, R, just, minL, maxR };
}
