/* Word spaces in PDFs that place every letter by hand and state wrong letter widths. There the gaps inside words look like
 * spaces ("t h ey w a n t") and real spaces get lost ("PartOne"). The gaps themselves still tell the two apart, once each is
 * compared with what is usual around its two letters. Fonts that read properly are never touched. */
import { quantile } from './geometry.js';

const SPACE = /[\s\u00a0\u2000-\u200a\u202f\u3000]/, LETTER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u, LOW = /\p{Ll}/u, UP = /\p{Lu}/u, ALONE = /^[aàeioyuAÀEIOYUОАИВКСУЯоаивксуя]$/u;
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

/** How words look if `cut` says where they part: their number, mean length, and the share of single letters. */
function shape(lines, f, cut) {
  let n = 0, letters = 0, single = 0, w = '', mine = true;
  const end = () => { if (w && mine) { n++; letters += w.length; if (w.length === 1 && !ALONE.test(w)) single++; } w = ''; mine = true; };
  for (const l of lines) { for (const g of l) { if (cut(g)) end(); if (!LETTER.test(g.c)) { end(); continue; } w += g.c; if (g.it.f !== f) mine = false; } end(); }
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
  const all = [], rows = []; for (const l of lines) { const row = []; l.forEach((g, i) => { if (i && g.it.f === f && l[i - 1].it.f === f) { all.push([l[i - 1], g]); row.push(g); } }); if (row.length >= 15) rows.push(row); }
  const inner = all.filter(([a, b]) => LOW.test(b.c) && (LOW.test(a.c) || (UP.test(a.c) && !ALONE.test(a.c)))); if (inner.length < 100) return null;
  const L = new Map(), R = new Map(), clip = x => Math.max(-0.2, Math.min(0.6, x)); let base = 0, v = null;
  const fit = (pairs, q, side, out, other) => { const by = new Map(); for (const [a, b] of pairs) { const k = side ? b.c : a.c; if (!by.has(k)) by.set(k, []); by.get(k).push(b.gap - base - (other.get(side ? a.c : b.c) || 0)); } out.clear(); for (const [k, x] of by) if (x.length >= (UP.test(k) ? 4 : 12)) out.set(k, quantile(x, UP.test(k) ? 0.5 : q)); };      // a capital opens a word, so what follows it is inside
  for (let turn = 0; turn < 5; turn++) {
    const pairs = v ? inner.filter(([, b]) => b.r <= v.cut) : inner, q = v ? 0.5 : 0.07; base = quantile(pairs.map(([, b]) => b.gap), q);
    for (let i = 0; i < 3; i++) { fit(pairs, q, 0, L, R); fit(pairs, q, 1, R, L); }
    for (const [a, b] of all) b.r = b.gap - base - (L.get(a.c) || 0) - (R.get(b.c) || 0);
    for (const r of rows) { const m = quantile(r.map(g => g.r), 0.4); r.forEach(g => { g.r -= m; }); }                                            // a line stretched or squeezed as a whole
    v = valley(inner.map(([, b]) => clip(b.r))); if (!v) return null;
  }
  return { all, v };
}

/** raws: pages from readPage(), whose items carry their gaps in `g`. Corrects the strings in place; returns the number of letters concerned. */
export function respace(raws, fonts) {
  const lines = raws.flatMap(linesOf), size = new Map(); let done = 0;
  for (const l of lines) for (const g of l) if (LETTER.test(g.c)) size.set(g.it.f, (size.get(g.it.f) || 0) + 1);
  const cured = new Set();
  for (const [f, n] of size) {
    const st = fonts.get(f) || {}; if (n < 120 || st.math || st.mono) continue;
    const was = shape(lines, f, g => g.sp); if (was.single < 0.12 || was.n < 40) continue;
    const good = s => s.mean > 2.8 && s.mean < 9 && s.single < 0.06 && s.single < 0.35 * was.single;
    let cut = g => g.told || g.gap > FAR;                                    // the file names its spaces: nothing else counts
    if (!good(shape(lines, f, g => (g.it.f === f ? cut(g) : g.sp)))) {
      const w = weigh(lines, f); if (!w || w.v.apart < 0.08) continue; const { all, v } = w;
      cut = g => g.r === undefined ? g.sp : g.r > v.cut || g.gap > FAR;
      if (!good(shape(lines, f, g => (g.it.f === f ? cut(g) : g.sp)))) continue;
      for (const [a, b] of all) if (LOW.test(a.c) && UP.test(b.c) && b.r > 0.3 * v.cut) b.r = FAR;      // headings are often set tighter: "PartOne"
    }
    for (const l of lines) for (const g of l) if (g.it.f === f) g.sp = cut(g);
    cured.add(f); done += n;
  }
  if (cured.size) {
    for (const l of lines) l.forEach((g, i) => { if (i && cured.has(g.it.f)) { if (g.at === 0) { g.it.glue = !g.sp; g.it.s = (g.sp ? ' ' : '') + g.c; } else g.it.s += (g.sp ? ' ' : '') + g.c; } else if (cured.has(g.it.f)) g.it.s = g.c; });
    for (const r of raws) { let a = null; r.items = r.items.filter((it, i) => { if (it.c) { a = it; return true; } const b = r.items.slice(i + 1, i + 4).find(x => x.c); return !(a && b && b.glue && cured.has(b.f) && near(a, b)); }); }
  }
  for (const r of raws) for (const it of r.items) delete it.g;
  return done;
}
