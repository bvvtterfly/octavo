/* Running heads, page numbers, printers' slugs, watermarks and line numbers.
 * They are lifted out of the text and listed in the book's `aside`; page numbers become page references. */
import { mode } from './geometry.js';
import { labelOf } from '../divisions.js';

const ROMAN = /^m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i;
const RV = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
export const romanValue = s => { let t = 0; s = s.toLowerCase(); for (let i = 0; i < s.length; i++) { const v = RV[s[i]], n = RV[s[i + 1]] || 0; t += v < n ? -v : v; } return t; };
export const toRoman = n => { let r = ''; for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { r += s; n -= v; } return r; };
const digits = s => s.replace(/[\u0660-\u0669]/g, c => c.charCodeAt(0) - 0x660).replace(/[\u06f0-\u06f9]/g, c => c.charCodeAt(0) - 0x6f0);
const keyOf = s => digits(s).toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();

function similar(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 0.35 * Math.max(a.length, b.length)) return false;
  const grams = s => { const m = new Set(); for (let i = 0; i < s.length - 1; i++) m.add(s.slice(i, i + 2)); return m; };
  const A = grams(a), B = grams(b); let n = 0; for (const g of A) if (B.has(g)) n++;
  return 2 * n / (A.size + B.size) > 0.82;
}

/** Numbers that could be a page number: a lone number, or one at either end of a running head. */
function folios(row) {
  const out = [];
  const push = (t, g, alone) => {
    t = digits(t.replace(/^[\s\-–—·•[(|]+|[\s\-–—·•\])|.]+$/g, ''));
    if (/^\d{1,4}$/.test(t)) out.push({ v: +t, r: false, g, alone, t });
    else if (/^[ivxlcdm]{1,8}$/i.test(t) && ROMAN.test(t) && (t === t.toLowerCase() || t === t.toUpperCase())) out.push({ v: romanValue(t), r: true, g, alone, t });
  };
  row.segs.forEach((g, i) => {
    const s = g.text.trim(), w = s.split(/\s+/);
    if (w.length === 1 || /^(page|p\.|seite|s\.|صفحه)?\s*[\divxlcdm]+(\s*(of|\/|von|از)\s*\d+)?$/i.test(s) || /^[\-–—\s·•|]*[\d\u0660-\u0669\u06f0-\u06f9]+[\-–—\s·•|]*$/.test(s)) push(s.replace(/^(page|p\.|seite|s\.|صفحه)\s*/i, '').replace(/\s*(of|\/|von|از)\s*\d+$/i, ''), g, true);
    else { if (i === 0) push(w[0], g, false); if (i === row.segs.length - 1) push(w.at(-1), g, false); }
  });
  return out;
}

const rowsOf = segs => {
  const rows = [];
  for (const g of [...segs].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const r = rows.at(-1);
    if (r && Math.abs(r.y - g.y) < 0.35 * Math.max(r.z, g.z)) { r.segs.push(g); r.z = Math.max(r.z, g.z); r.bot = Math.max(r.bot, g.bot); r.top = Math.min(r.top, g.top); }
    else rows.push({ y: g.y, z: g.z, top: g.top, bot: g.bot, segs: [g] });
  }
  rows.forEach(r => { r.segs.sort((a, b) => a.x0 - b.x0); r.text = r.segs.map(g => g.text).join('  '); r.key = keyOf(r.text); r.n = r.segs.reduce((n, g) => n + g.n, 0); });
  return rows;
};

/** Marks furniture segments with g.fur = reason and returns { labels[], aside[] }. */
export function findFurniture(pages, pdfLabels) {
  const N = pages.length, aside = [];
  const zoneRows = pages.map(p => {
    const rows = rowsOf(p.segs), top = [], bot = [];
    for (let i = 0; i < rows.length && i < 4 && rows[i].y < 0.2 * p.h; i++) top.push({ ...rows[i], e: 't', k: i, next: rows[i + 1], prev: rows[i - 1] });
    for (let i = rows.length - 1; i >= 0 && rows.length - i <= 4 && rows[i].y > 0.8 * p.h; i--) bot.push({ ...rows[i], e: 'b', k: rows.length - 1 - i, next: rows[i - 1], prev: rows[i + 1] });
    return { rows, top, bot, all: [...top, ...bot] };
  });

  // 1. text repeated at the same height on several pages
  const buckets = new Map();
  zoneRows.forEach((z, i) => z.all.forEach(r => { r.page = i; const b = r.e + Math.round((r.e === 't' ? r.y : pages[i].h - r.y) / 4); if (!buckets.has(b)) buckets.set(b, []); buckets.get(b).push(r); }));
  const near = r => { const k = Math.round((r.e === 't' ? r.y : pages[r.page].h - r.y) / 4); return [k - 1, k, k + 1].flatMap(j => buckets.get(r.e + j) || []); };
  // "Chapter Twenty", "Chapter Twenty-One" at the top of their first pages are titles; a running head says the same on page after page
  const opening = (r, twins) => { const l = labelOf(r.text); return !!l && !twins.some(o => labelOf(o.text) === l) && !zoneRows.slice(Math.max(0, r.page - 3), r.page).some(z => z.rows.some(o => labelOf(o.text) === l)); };
  const need = N >= 6 ? 3 : 2, heads = [];
  if (N > 1) for (const z of zoneRows) for (const r of z.all) {
    const hasWords = /\p{L}{2}/u.test(r.key);
    if (!hasWords) continue;
    const twins = near(r).filter(o => o.page !== r.page && Math.abs(o.page - r.page) <= 40 && Math.abs(o.z - r.z) < 0.6 && similar(o.key, r.key));
    if (opening(r, twins)) continue;
    const same = new Set(twins.map(o => o.page));
    if (same.size + 1 >= need && !(N < 6 && r.n > 60 && !/#/.test(r.key))) { r.head = true; heads.push(r); }
  }

  // 2. page numbers: many pages must agree on "number minus page index", printed at the same height
  const votes = new Map(), spotOf = (r, i) => r.e === 't' ? r.y : pages[i].h - r.y;
  zoneRows.forEach((z, i) => z.all.forEach(r => {
    r.fol = folios(r).filter(f => f.alone || r.head);
    for (const f of r.fol) { f.page = i; f.row = r; f.off = (f.r ? 'r' : 'd') + (f.v - i); if (!votes.has(f.off)) votes.set(f.off, []); votes.get(f.off).push({ i, e: r.e, y: spotOf(r, i) }); }
  }));
  const support = f => {
    const y = spotOf(f.row, f.page), l = (votes.get(f.off) || []).filter(v => v.e === f.row.e && Math.abs(v.y - y) < 4).map(v => v.i), all = new Set((votes.get(f.off) || []).map(v => v.i));
    const near = [...new Set(l)].filter(i => Math.abs(i - f.page) <= 12).length, span = Math.min(N, f.page + 13) - Math.max(0, f.page - 12);
    if (near >= 3 && (f.r || near >= 0.3 * span)) return all.size;
    if (f.r && all.size >= 3) return all.size;
    if (all.size >= 6 && all.size >= 0.5 * N) return all.size;               // same count, other spot: chapter openings
    if (N <= 6 && all.size >= 2 && all.size >= 0.5 * N) return all.size;
    return 0;
  };
  const labels = new Array(N).fill(null), found = new Array(N).fill(null);
  zoneRows.forEach((z, i) => {
    let best = null, bs = 0;
    for (const r of z.all) for (const f of r.fol) {
      let s = support(f); if (!s) continue;
      s += (f.alone ? 0.5 : 0) + (r.k === 0 ? 0.3 : 0) + (r.head ? 0.4 : 0);
      const isolated = !r.next || Math.abs(r.next.y - r.y) > 1.25 * Math.max(r.next.z, r.z);
      if (!isolated && !r.head) s -= 2;
      if (s > bs) { bs = s; best = f; }
    }
    if (!best && N <= 2) for (const r of z.all) for (const f of r.fol) if (f.alone && r.k === 0 && r.e === 'b' && (!r.next || r.y - r.next.y > 1.8 * r.z)) best = f;
    if (best) { found[i] = best; labels[i] = best.r ? best.t.toLowerCase() : best.t; }
  });
  // a lone number exactly where the others stand (the only roman numeral of a short preface)
  const spots = found.map((f, i) => f && f.alone ? [f.row.e, spotOf(f.row, i), f.row.z] : null).filter(Boolean);
  if (spots.length >= 3) zoneRows.forEach((z, i) => { if (!found[i]) for (const r of z.all) for (const f of folios(r)) if (f.alone && !found[i] && spots.filter(([e, y, sz]) => e === r.e && Math.abs(y - spotOf(r, i)) < 1.6 && Math.abs(sz - r.z) < 0.4).length >= 3) { found[i] = Object.assign(f, { page: i, row: r, lone: true }); labels[i] = f.r ? f.t.toLowerCase() : f.t; } });
  // a label that breaks an otherwise steady count is a misreading
  for (let i = 0; i < N; i++) if (found[i] && !found[i].lone) {
    const off = f => (f.r ? 'r' : 'd') + (f.v - f.page);
    let agree = 0, against = 0;
    for (let d = 1; d <= 3; d++) for (const j of [i - d, i + d]) if (found[j]) off(found[j]) === off(found[i]) ? agree++ : against++;
    if (!agree && against >= 3) { found[i] = null; labels[i] = null; }
  }
  // fill the gaps (chapter openings often carry no number)
  for (let i = 0; i < N; i++) if (!found[i]) {
    let a = i - 1, b = i + 1; while (a >= 0 && !found[a]) a--; while (b < N && !found[b]) b++;
    const A = found[a], B = found[b], ok = f => f && Math.abs(f.page - i) <= 12;
    let use = null;
    if (ok(A) && ok(B)) { if (A.r === B.r && A.v - A.page === B.v - B.page) use = A; else if (B.v - (B.page - i) >= 1) use = B; else use = A; }
    else if (ok(A)) use = A; else if (ok(B) && B.v - (B.page - i) >= 1) use = B;
    if (use) { const v = use.v + i - use.page; if (v >= 1) labels[i] = use.r ? toRoman(v) : String(v); }
  }

  // 3. mark
  const mark = (g, why) => { if (!g.fur) g.fur = why; };
  zoneRows.forEach((z, i) => {
    const f = found[i];
    if (f) { if (f.alone) { mark(f.g, 'folio'); if (f.row.segs.length > 1 && f.row.k === 0 && f.row.n < 110 && (!f.row.next || Math.abs(f.row.next.y - f.row.y) > 1.5 * f.row.z)) f.row.segs.forEach(g => mark(g, 'head')); } if (f.row.head || f.alone) { if (f.row.head) f.row.segs.forEach(g => mark(g, 'head')); } else f.row.maybe = true; }
    z.all.forEach(r => { if (r.head) r.segs.forEach(g => mark(g, 'head')); });
  });
  // a head seen once (a short chapter) still sits exactly where the others do
  const spot = new Map();
  heads.forEach(r => { const k = r.e + Math.round((r.e === 't' ? r.y : pages[r.page].h - r.y)); spot.set(k, (spot.get(k) || 0) + 1); });
  zoneRows.forEach((z, i) => z.all.forEach(r => {
    if (r.head) return;
    const y = Math.round(r.e === 't' ? r.y : pages[i].h - r.y), n = [y - 1, y, y + 1].reduce((s, k) => s + (spot.get(r.e + k) || 0), 0);
    const gap = r.next ? Math.abs(r.next.y - r.y) : 99, outer = r.k === 0 || (r.k === 1 && r.prev && r.prev.segs.every(g => g.fur));
    const kin = heads.find(h => h.e === r.e && Math.abs((h.e === 't' ? h.y : pages[h.page].h - h.y) - (r.e === 't' ? r.y : pages[i].h - r.y)) < 1.6 && Math.abs(h.z - r.z) < 0.4);
    if (outer && kin && n >= Math.max(2, 0.05 * N) && gap > 1.35 * Math.max(r.z, r.next ? r.next.z : r.z) && r.n < 110) r.segs.forEach(g => mark(g, 'head'));
    else if (r.maybe && outer && (gap > 1.3 * r.z || kin)) r.segs.forEach(g => mark(g, 'head'));
  }));

  // heads that run to a second line: a short block at the edge, set off from the text, that contains one
  zoneRows.forEach(z => { for (const l of [z.top, z.bot]) {
    let k = 0; while (k + 1 < l.length && Math.abs(l[k + 1].y - l[k].y) < 1.45 * Math.max(l[k].z, l[k + 1].z)) k++;
    if (k < 1 || k > 2 || !l[k].next || Math.abs(l[k].next.y - l[k].y) < 1.6 * l[k].z) continue;
    const block = l.slice(0, k + 1); if (block.some(r => r.segs.some(g => g.fur)) && block.reduce((n, r) => n + r.n, 0) < 140) block.forEach(r => r.segs.forEach(g => mark(g, 'head')));
  } });

  // 4. anything identical at the same spot on most pages (stamps, licences, watermarks)
  if (N >= 4) {
    const m = new Map();
    pages.forEach((p, i) => p.segs.forEach(g => { if (g.fur || g.n < 4) return; const k = keyOf(g.text) + '|' + Math.round(g.x0 / 6) + '|' + Math.round(g.y / 6); if (!m.has(k)) m.set(k, []); m.get(k).push(g); }));
    for (const l of m.values()) if (new Set(l.map(g => g.p)).size >= Math.max(4, 0.55 * N)) l.forEach(g => mark(g, 'stamp'));
  }
  // 5. line numbers of verse or legal texts: lone multiples of five beside the text
  pages.forEach(p => {
    const main = p.segs.filter(g => !g.fur && g.n > 12); if (main.length < 5) return;
    const L = mode(main.map(g => g.x0), null, 2).value, R = Math.max(...main.map(g => g.x1));
    const nums = p.segs.filter(g => !g.fur && /^\d{1,4}$/.test(g.text) && (g.x0 > R - 4 || g.x1 < L - 4 || !p.segs.some(o => o !== g && Math.abs(o.y - g.y) < 2 && o.x0 > g.x0)) && p.segs.some(o => o !== g && Math.abs(o.y - g.y) < 2 && o.n > 5));
    const vals = nums.sort((a, b) => a.y - b.y).map(g => +g.text);
    if (vals.length >= 2 && vals.every((v, i) => !i || v - vals[i - 1] === vals[1] - vals[0]) && vals[1] - vals[0] >= 1) nums.forEach(g => mark(g, 'line number'));
    else if (vals.length === 1 && vals[0] % 5 === 0 && nums[0].x0 > R - 4 && vals[0] > 0) mark(nums[0], 'line number');
  });

  pages.forEach((p, i) => {
    const heads = p.segs.filter(g => g.fur === 'head' || g.fur === 'folio');
    p.frame = heads.length ? [Math.min(...heads.map(g => g.x0)), Math.max(...heads.map(g => g.x1))] : null;
    for (const g of p.segs) if (g.fur) aside.push({ p: i, s: g.text, why: g.fur, n: g.n });
    for (const it of p.rotated) aside.push({ p: i, s: it.s.trim(), why: 'rotated', n: it.c });
    p.segs = p.segs.filter(g => !g.fur);
  });
  return { labels: labels.map((l, i) => l || (pdfLabels && pdfLabels[i]) || null), printed: labels, aside };
}
