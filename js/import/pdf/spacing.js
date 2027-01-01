/* Word spaces in PDFs that place every letter by hand and state wrong letter widths. There the gaps inside words look like
 * spaces ("t h ey w a n t") and real spaces get lost ("PartOne"). The gaps themselves still tell the two apart, once each is
 * compared with what is usual around its two letters. Fonts that read properly are never touched. */
import { quantile } from './geometry.js';

const SPACE = /[\s\u00a0\u2000-\u200a\u202f\u3000]/, LETTER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u, SMALL = /\p{Ll}/u, UP = /\p{Lu}/u, ALONE = /^[aàeioyuAÀEIOYUОАИВКСУЯоаивксуя]$/u;
const LOW = { test: c => (c >= 'a' && c <= 'z') || (c > '\x7f' && SMALL.test(c)) };
const FAR = 0.75;          // em; no gap inside a word is as wide
const near = (a, b) => Math.abs(a.y - b.y) < 0.2 * Math.max(a.z, b.z) && b.x > a.x - 0.5 * a.z;

/** Every letter of a page in the order of the file, as lines of { c, it, at, gap, told, sp }. sp: taken for a space until now. */
function linesOf(raw) {
  const lines = []; let line = null, prev = null, blank = false;
  for (const it of raw.items) {
    if (!it.c) { if (/\s/.test(it.s)) blank = true; continue; }
    if (!it.g || it.d) { line = prev = null; blank = false; continue; }
    if (!prev || !near(prev, it)) { lines.push(line = []); blank = false; }
    let at = 0, sp = blank || (line.length > 0 && it.g[0] > 400); for (const c of it.s) {
      if (SPACE.test(c)) { sp = true; continue; }
      const v = it.g[at]; line.push({ c, it, at, gap: (v >> 1) / 1000, told: !!(v & 1), sp: sp && line.length > 0 }); at += c.length; sp = false;
    }
    blank = sp; prev = it;
  }
  return lines;
}

/** Some files draw one typeface from several fonts at once, with the "f" and the commas in a font of their own. Fonts that meet inside
 * words belong together: returns font -> the name of its group. */
function families(lines) {
  const all = new Map(), meet = new Map(), to = new Map(), top = f => { while (to.get(f) !== f) f = to.get(f); return f; };
  for (const l of lines) l.forEach((g, i) => { const f = g.it.f, a = l[i - 1], low = LOW.test(g.c); if (!all.has(f)) { all.set(f, { n: 0, low: 0 }); to.set(f, f); } const t = all.get(f); t.n++; if (low) t.low++;
    if (a && a.it.f !== f && !g.told && g.gap < 0.24) for (const [x, y] of [[f, a.it.f], [a.it.f, f]]) { const k = x + ' ' + y, m = meet.get(k) || { x, y, n: 0, low: 0 }; m.n++; if (low && LOW.test(a.c)) m.low++; meet.set(k, m); } });
  for (const { x, y, n, low } of [...meet.values()].sort((a, b) => b.n - a.n)) { const t = all.get(x); if (t.low >= 0.25 * t.n ? low > 0.3 * t.low : t.low < 0.5 * all.get(y).low && n > 0.4 * t.n) { const a = top(x), b = top(y); if (a !== b) to.set(a, b); } }
  return new Map([...all.keys()].map(f => [f, top(f)]));
}

/** How words look if `cut` says where they part: their number, mean length, and the share of single letters. */
function shape(lines, f, cut) {
  let n = 0, letters = 0, single = 0, w = '', mine = true;
  const end = () => { if (w && mine) { n++; letters += w.length; if (w.length === 1 && !ALONE.test(w)) single++; } w = ''; mine = true; };
  for (const l of lines) { for (const g of l) { if (cut(g)) end(); if (!LETTER.test(g.c)) { end(); continue; } w += g.c; if (g.k !== f) mine = false; } end(); }
  return { n, mean: n ? letters / n : 0, single: n ? single / n : 0 };
}

/** Parts a list of numbers in two where the groups lie farthest from each other. */
function valley(v) {
  const s = [...v].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0); let left = 0, best = 0, at = 0;
  for (let i = 1; i < n; i++) { left += s[i - 1]; const a = left / i, b = (sum - left) / (n - i), q = i * (n - i) * (b - a) ** 2; if (q > best && s[i] > s[i - 1]) { best = q; at = i; } }
  if (!at) return null; const lo = s.slice(0, at), hi = s.slice(at);
  return { cut: (quantile(lo, 0.98) + quantile(hi, 0.05)) / 2, apart: quantile(hi, 0.5) - quantile(lo, 0.5), share: hi.length / n };
}

/** Gives every gap of a font its excess over the usual one (g.r, in em) and finds where words part. Starts from the narrowest
 * gaps around each letter, for some letters mostly open words; then learns from the gaps that have proved to lie inside words. */
function weigh(lines, f) {
  const all = [], rows = []; for (const l of lines) { const row = []; l.forEach((g, i) => { if (i && g.k === f && l[i - 1].k === f) { all.push([l[i - 1], g]); row.push(g); } }); if (row.length >= 15) rows.push(row); }
  const inner = all.filter(([a, b]) => LOW.test(b.c) && (LOW.test(a.c) || (UP.test(a.c) && !ALONE.test(a.c)))); if (inner.length < 100) return null;
  const L = new Map(), R = new Map(), clip = x => Math.max(-0.2, Math.min(0.6, x)); let base = 0, v = null;
  const fit = (pairs, q, side, out, other) => { const by = new Map(); for (const [a, b] of pairs) { const k = side ? b.c : a.c; if (!by.has(k)) by.set(k, []); by.get(k).push(b.gap - base - (other.get(side ? a.c : b.c) || 0)); } out.clear(); for (const [k, x] of by) if (x.length >= (UP.test(k) ? 4 : 6)) out.set(k, quantile(x, UP.test(k) ? 0.5 : q)); };      // a capital opens a word, so what follows it is inside
  const some = l => { const k = Math.ceil(l.length / 24000); return k > 1 ? l.filter((x, i) => i % k === 0) : l; }, few = some(inner);               // enough to learn from
  for (let turn = 0; turn < 5; turn++) {
    const pairs = v ? few.filter(([, b]) => b.r <= v.cut) : few, q = v ? 0.5 : 0.07; base = quantile(pairs.map(([, b]) => b.gap), q);
    for (let i = 0; i < 3; i++) { fit(pairs, q, 0, L, R); fit(pairs, q, 1, R, L); }
    for (const [a, b] of all) b.r = b.gap - base - (L.get(a.c) || 0) - (R.get(b.c) || 0);
    for (const r of rows) { const m = quantile(r.map(g => g.r), 0.4); r.forEach(g => { g.r -= m; }); }                                            // a line stretched or squeezed as a whole
    v = valley(few.map(([, b]) => clip(b.r))); if (!v) return null;
  }
  return { all, v, off: (a, b) => (L.get(a) || 0) + (R.get(b) || 0) };
}

/** raws: pages from readPage(), whose items carry their gaps in `g`. Corrects the strings in place; returns the number of letters concerned. */
export function respace(raws, fonts) {
  const lines = raws.flatMap(linesOf), kin = families(lines), size = new Map(); let done = 0;
  for (const l of lines) for (const g of l) { g.k = kin.get(g.it.f); if (LETTER.test(g.c)) size.set(g.k, (size.get(g.k) || 0) + 1); }
  const cured = new Set(); let main = null;
  for (const [f, n] of size) {
    const st = fonts.get(f) || {}; if (n < 120 || st.math || st.mono) continue;
    const was = shape(lines, f, g => g.sp); if (was.single < 0.12 || was.n < 40) continue;
    const good = s => s.mean > 2.8 && s.mean < 9 && s.single < 0.06 && s.single < 0.35 * was.single;
    let cut = g => g.told || g.gap > FAR;                                    // the file names its spaces: nothing else counts
    if (!good(shape(lines, f, g => (g.k === f ? cut(g) : g.sp)))) {
      const w = weigh(lines, f); if (!w || w.v.apart < 0.08) continue; const { all, v } = w;
      cut = g => g.r === undefined ? g.sp : g.r > v.cut || g.gap > FAR;
      if (!good(shape(lines, f, g => (g.k === f ? cut(g) : g.sp)))) continue;
      for (const [a, b] of all) if (LOW.test(a.c) && UP.test(b.c) && b.r > 0.3 * v.cut) b.r = FAR;      // headings are often set tighter: "PartOne"
    }
    for (const l of lines) for (const g of l) if (g.k === f) g.sp = cut(g);
    cured.add(f); done += n; if (!main || n > main.n) main = { n, f };
  }
  let like;
  if (cured.size) for (const [f, n] of size) {          // a dedication or a heading in a face of its own is too short to learn from: its widest gaps are its spaces
    const st = fonts.get(f) || {}; if (cured.has(f) || n < 8 || n > 400 || st.math || st.mono) continue;
    const was = shape(lines, f, g => g.sp); if (was.single < 0.2) continue;
    if (like === undefined) like = weigh(lines.filter(l => l.length > 30 && l[0].k === main.f).slice(0, 900), main.f);
    const gaps = [], due = new Map(); for (const l of lines) l.forEach((g, i) => { if (i && g.k === f && l[i - 1].k === f) { const q = Math.max(-0.2, Math.min(0.6, g.gap - (like ? like.off(l[i - 1].c, g.c) : 0))); due.set(g, q); gaps.push(q); } }); const v = gaps.length > 5 && valley(gaps), better = s => s.mean > 2 && s.mean < 10 && s.single < 0.5 * was.single;
    const cut = [g => g.told || g.gap > FAR, g => v && v.apart > 0.08 && due.get(g) > v.cut].find(c => better(shape(lines, f, g => (g.k === f ? c(g) : g.sp)))); if (!cut) continue;
    for (const l of lines) for (const g of l) if (g.k === f) g.sp = cut(g); cured.add(f); done += n;
  }
  for (const l of lines) l.forEach((g, i) => { const a = l[i - 1], b = l[i + 1]; if (a && g.sp && cured.has(g.k) && /[,.;:!?)\]]/.test(g.c) && /[\p{L}\p{N}]/u.test(a.c) && g.gap < 0.5 && (!b || (b.c !== '.' && (b.sp || !/[\p{L}\p{N}]/u.test(b.c))))) g.sp = false;      // "enough ,": the sign belongs to the word, the space after it
    if (a && !g.sp && cured.has(g.k) && i > 1 && (/[,;]/.test(a.c) ? LETTER.test(g.c) && LETTER.test(l[i - 2].c) : /[.:!?]/.test(a.c) && UP.test(g.c) && LOW.test(l[i - 2].c))) g.sp = true; });
  if (cured.size) {
    for (const l of lines) l.forEach((g, i) => { if (i && cured.has(g.k)) { if (g.at === 0) { g.it.glue = !g.sp; g.it.s = (g.sp ? ' ' : '') + g.c; } else g.it.s += (g.sp ? ' ' : '') + g.c; } else if (cured.has(g.k)) g.it.s = g.c; });
    for (const r of raws) { let a = null; r.items = r.items.filter((it, i) => { if (it.c) { a = it; return true; } const b = r.items.slice(i + 1, i + 4).find(x => x.c); return !(a && b && b.glue && cured.has(kin.get(b.f)) && near(a, b)); }); }
  }
  for (const r of raws) for (const it of r.items) delete it.g;
  return done;
}
