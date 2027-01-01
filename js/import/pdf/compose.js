/* Lines -> paragraphs, headings, verse, quotations, lists, bibliography and notes.
 * Works on "paras": { lines, kind, z, page, ... }. html.js turns them into the book model. */
import { median, mode, union } from './geometry.js';
import { F, tokensOf } from './lines.js';
import { edgesOf, findDisplays, isCaption } from './layout.js';
import { resplit } from './words.js';
import { DIVISION, divisionOf } from '../divisions.js';

const TERMINAL = /[.?!:;…؟۔。][)\]"'”’»“‘]*\s*[\d*†‡]*$/;
const STOP = /[.?!…؟۔。][)\]"'”’»“‘]*$/;
const NOTE_MARK = /^(\d{1,3}|[*∗†‡§¶‖#]{1,4}|[a-z])$/;
const NOTE_START = /^\s*(?:\[(\d{1,3})\]|(\d{1,3})(?=[.)\s]|\p{Lu}|["“‘])|([*∗†‡§¶‖]{1,4}))[.)]?\s*/u;
export const MARKER = /^([•◦▪‣·∙○●■□▸►✓–—*]|\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|\(?(?:x{0,3}(?:ix|iv|v?i{1,3}|v|x))[.)]|\[\d{1,3}\])\s+(?=\S)/;
const BIB_HEAD = /^(\W*\d*[.\s]*)(works cited|references( cited)?|bibliography|select(ed)? bibliography|literature( cited)?|sources|literatur(verzeichnis)?|bibliographie|références( bibliographiques)?|bibliografía|обзор литературы|литература|منابع( و مآخذ)?|مراجع|المراجع|کتابنامه|فهرست منابع)\W*$/i;
const NOTES_HEAD = /^\W*(notes|end ?notes|notes and references|anmerkungen|notes de fin|notas|примечания|یادداشت‌?ها|پی‌?نوشت‌?ها|هوامش|الهوامش)\W*$/i;
const NUMBERED = /^((\d{1,2}|[A-Z])(\.\d{1,2}){0,4}|[IVX]{1,5}|§+\s*\d+)[.):]?\s+(?=[\p{Lu}\d“"‘])/u;

const letters = s => (s.match(/\p{L}/gu) || []).length;
const wordsIn = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length;

/** Fills in what every later step asks of a line. */
function describe(l, fonts, links, st) {
  const { toks, rtl } = tokensOf(l.segs, fonts, links);
  l.toks = toks; l.rtl = rtl;
  if (l.segs[0].mono && l.segs.every(g => g.mono)) l.mono = true;
  let n = 0, b = 0, i = 0, sc = 0, up = 0, lt = 0;
  for (const t of toks) {
    if (st.bold) t.f &= ~F.B;
    const c = t.its.reduce((a, it) => a + it.c, 0); n += c;
    if (t.f & F.B) b += c; if (t.f & F.I) i += c; if (t.f & (F.SC | F.ASC)) sc += c;
    if (!(t.f & (F.SUP | F.SUB))) { lt += letters(t.s); up += (t.s.match(/\p{Lu}/gu) || []).length; }
  }
  l.n = n; l.bold = n ? b / n : 0; l.ital = n ? i / n : 0; l.sc = n ? sc / n : 0; l.caps = lt ? up / lt : 0; l.letters = lt;
  l.text = lineText(toks); l.roles = new Set(l.segs.flatMap(g => g.parts.map(p => p.it.r)).filter(Boolean));
  return l;
}
export const lineText = toks => toks.reduce((s, t) => s + (t.sp && s ? ' ' : '') + t.s, '');

function spaced(l, vocab) {                      // C H A P T E R   O N E
  const w = l.text.split(' ');
  if (w.length < 4 || w.filter(x => [...x].length === 1).length < 0.8 * w.length || !/\p{L}/u.test(l.text) || l.mono) return;
  const parts = l.segs.flatMap(g => g.parts); let words;
  if (parts.length >= w.length * 0.8) {
    const gaps = parts.slice(1).map((p, i) => p.x0 - parts[i].x1).filter(g => g > 0), m = median(gaps); words = ''; parts.forEach((p, i) => { words += (i && p.x0 - parts[i - 1].x1 > 1.75 * m + 0.5 ? ' ' : '') + p.s.replace(/ /g, ''); });
  } else words = l.text.replace(/ {2,}/g, '\u0001').replace(/ /g, '').replace(/\u0001/g, ' ');
  if (!/ /.test(words)) words = resplit(words, vocab);
  const t = l.toks[0]; l.toks = [{ ...t, s: words, its: l.toks.flatMap(x => x.its), x1: l.x1 }]; l.text = words; l.tracked = true;
}

/** Splits the foot of a flow off as notes. Returns index of the first note line, or -1. */
function noteZone(flow, p, st, state) {
  const L = flow.lines, n = L.length; if (n < 1) return -1;
  const { L: x0, R: x1 } = flow.e, small = z => z <= 0.945 * st.z;
  let best = -1;
  const ruleOver = i => p.rules.some(r => r[3] - r[1] < 2.2 && r[2] - r[0] > 18 && r[2] - r[0] < 0.75 * (x1 - x0) + 30 && r[0] < x0 + 14 + (L[i].rtl ? 400 : 0) && r[1] < L[i].y - 0.45 * L[i].z && r[1] > (i ? L[i - 1].y1 || L[i - 1].y : L[i].y - 40) - 2 && r[0] > x0 - 20 && r[0] < x1);
  let i = n - 1;
  while (i >= 0 && !L[i].fig && (small(L[i].z) || L[i].n < 3 || (i < n - 1 && L[i].z < L[i + 1].z * 1.12 && small(L[i + 1].z)))) i--;
  const from = i + 1;
  const marked = l => { const t = l.toks[0]; const m = NOTE_START.exec(l.text); return (t && t.f & F.SUP && NOTE_MARK.test(t.s.trim())) || !!m; };
  for (let k = from; k < n; k++) {
    if (L[k].fig) continue;
    const gap = k ? L[k].y - L[k - 1].y : 99;
    if (ruleOver(k)) { best = k; break; }
    if (marked(L[k]) && !isCaption(L[k].text) && (k === 0 || gap > 1.12 * st.pitch * L[k].z / st.z || L[k - 1].z > L[k].z * 1.06) && L[k].y > 0.35 * p.h) {
      const run = L.slice(k); if (run.filter(l => l.x1 - l.x0 > 0.2 * (x1 - x0)).length) { best = k; break; }
    }
    if (k === from && k > 0 && !L[k - 1].fig && gap > 1.25 * st.pitch && L[k].y > 0.55 * p.h && small(L[k].z) && !STOP.test(L[k - 1].text) && n - k >= 2 && L[k - 1].x1 > x1 - 2 * st.z) { best = k; break; }
    if (state.open && k === from && gap > 1.2 * st.pitch && L[k].y > 0.5 * p.h && small(L[k].z)) { best = k; break; }
  }
  if (best < 0) for (let k = 1; k < n; k++) if (!L[k].fig && ruleOver(k) && marked(L[k]) && L[k].y > 0.4 * p.h && L.slice(k).every(l => !l.fig && l.z < 1.03 * st.z)) { best = k; break; }   // notes as large as the text, but ruled off
  if (best >= 0 && st.noteSize && Math.abs(L[best].z - st.noteSize) > 0.12 * st.z && !ruleOver(best)) return -1;
  return best;
}

export function compose(pages, st, fonts, vocab, info) {
  const flows = [];
  // describe every line; displays need edges, edges need lines
  for (const p of pages) for (const f of p.flows || []) {
    f.p = p; f.lines.forEach(l => { l.p = p.i; if (!l.fig) describe(l, fonts, p.links, st); });
    f.e = edgesOf(f.lines, st); flows.push(f);
  }
  steadyEdges(flows, st);
  let broken = false;
  for (const f of flows) for (const l of f.lines) if (!l.fig) { spaced(l, vocab); }
  for (const f of flows) for (const l of f.lines) if (!l.fig) broken = vocab.learn(l.text, broken);
  for (const f of flows) { findDisplays(f, st, fonts, f.e); f.lines.forEach(l => { l.p = f.p.i; if (l.fig) l.fig.p = f.p.i; }); }

  // notes at the foot of columns
  const sizes = [], state = { open: false };
  for (const pass of [0, 1]) {
    for (const f of flows) {
      const k = noteZone(f, f.p, st, state); f.note = k;
      if (k >= 0) sizes.push(f.lines[k].z);
      const last = k >= 0 ? f.lines.at(-1) : null; state.open = !!last && !last.fig && !STOP.test(last.text);
    }
    if (!pass) { if (sizes.length < 3) break; st.noteSize = median(sizes); state.open = false; }
  }
  const noteLines = [];
  for (const f of flows) if (f.note >= 0) { noteLines.push({ p: f.p.i, lines: f.lines.splice(f.note), e: f.e }); f.e = f.lines.length ? edgesOf(f.lines, st) : f.e; }
  steadyEdges(flows, st);

  const pitchOf = pitchTable(flows, st), doc = habits(flows, st); doc.trace = info.trace;
  const ends = flows.filter(f => f.lines.length).map(f => f.lines.at(-1).y1 || f.lines.at(-1).y); doc.foot = ends.length ? ends.sort((a, b) => a - b)[Math.floor(ends.length * 0.9)] : 0;
  markContents(flows);
  const paras = [];
  for (const f of flows) paras.push(...parasOf(f, st, doc, pitchOf, info));
  verseContext(paras, st);
  classify(paras, st, doc, info);
  const joined = joinAcross(paras, st, doc, vocab);
  const notes = readNotes(noteLines, st);
  return { paras: joined, notes, doc };
}

/** Short flows borrow their edges from full pages set to the same measure. */
function steadyEdges(flows, st) {
  const single = flows.filter(f => !f.col && f.p.frame && f.lines.some(l => !l.fig));
  for (const f of single) if (f.e.just < 0.3 && f.e.R > f.e.L) { const [a, b] = f.p.frame; if (b > f.e.R && b - f.e.R < 0.5 * (f.e.R - f.e.L) + 30) f.e = { ...f.e, R: b }; if (a < f.e.L && f.e.L - a < 60 && f.lines.length > 2) f.e = { ...f.e, L: a }; }
  const good = flows.filter(f => f.lines.filter(l => !l.fig).length >= 10 && f.e.R - f.e.L > 8 * st.z);
  for (const f of flows) {
    const n = f.lines.filter(l => !l.fig).length; if (!n || (n >= 10 && f.e.just > 0.3)) continue;
    let best = null, bd = 1e9;
    for (const g of good) {
      if (g === f || g.e.just < 0.25 && n > 3) continue;
      const d = Math.abs(g.p.i - f.p.i) + ((g.p.i - f.p.i) % 2 ? 1.5 : 0), minx = Math.min(...f.lines.filter(l => !l.fig).map(l => l.x0)), maxx = Math.max(...f.lines.filter(l => !l.fig).map(l => l.x1));
      if (minx > g.e.L - 3 && maxx < g.e.R + 3 && Math.abs(g.p.w - f.p.w) < 2 && d < bd && (f.col ? g.col : !g.col)) { bd = d; best = g; }
    }
    if (best && bd < 60) f.e = { ...f.e, L: best.e.L, R: best.e.R, just: Math.max(f.e.just, best.e.just), borrowed: true };
  }
}

function pitchTable(flows, st) {
  const by = new Map();
  for (const f of flows) for (let i = 1; i < f.lines.length; i++) {
    const a = f.lines[i - 1], b = f.lines[i]; if (a.fig || b.fig || Math.abs(a.z - b.z) > 0.3) continue;
    const d = b.y - a.y; if (d < 0.85 * b.z || d > 2.6 * b.z) continue;
    const k = Math.round(b.z * 2) / 2; if (!by.has(k)) by.set(k, []); by.get(k).push(d);
  }
  const t = new Map(); for (const [k, v] of by) if (v.length >= 4) { const m = mode(v, null, 0.25).value, q = v.filter(d => d < m * 1.12).sort((a, b) => a - b); t.set(k, median(q) || m); }
  return z => { const k = Math.round(z * 2) / 2; return t.get(k) || t.get(k + 0.5) || t.get(k - 0.5) || (Math.abs(z - st.z) < 1 ? st.pitch : Math.max(1.12 * z, Math.min(st.pitch * z / st.z, 1.35 * z))); };
}

const inOf = (l, e) => l.rtl ? e.R - l.x1 : l.x0 - e.L;
const outOf = (l, e) => l.rtl ? l.x0 - e.L : e.R - l.x1;
const firstWord = l => { const m = /^\S+/.exec(l.text); return m ? m[0].length / Math.max(1, l.text.length) * (l.x1 - l.x0) : 0; };
/** Did the typesetter end line a on purpose, although the next word would have fitted? */
/** A nearly full line without a stop, and a small letter after it: one sentence, even if the next word would have fitted. Where blank
 * lines part the paragraphs, a capital may follow as well. */
const runsOn = (a, b, W, spaced) => !a.ctr && a.x1 - a.x0 > 0.6 * W && Math.abs(a.in - b.in) < 0.42 * a.z && Math.abs(a.bold - b.bold) < 0.5 && (!TERMINAL.test(a.text) || /;$|\b(?:Mr|Mrs|Ms|Dr|St|Prof|Rev|Capt|Col|Gen|Mme|Mlle|cf|vs)\.$/.test(a.text)) && (spaced ? /^[^\p{L}\p{N}]*\p{L}/u : /^[^\p{L}\p{N}]*\p{Ll}/u).test(b.text) && !MARKER.test(b.text);
const chosen = (a, b, out, z, just) => just > 0.55 && !a.ctr ? out > 1.1 * z || out - firstWord(b) * 1.1 > 0.45 * z : out - 1.18 * firstWord(b) > 0.62 * z;

/** Does the document mark paragraphs by indentation or by space? */
function habits(flows, st) {
  const ind = [], gaps = []; let plain = 0, full = 0, all = 0; for (const f of flows) for (const l of f.lines) if (!l.fig && Math.abs(l.z - st.z) < 0.6) { all++; if (outOf(l, f.e) < 0.12 * (f.e.R - f.e.L)) full++; }
  for (const f of flows) for (let i = 1; i + 1 < f.lines.length; i++) {
    const a = f.lines[i - 1], b = f.lines[i], c = f.lines[i + 1];
    if (a.fig || b.fig || c.fig || Math.abs(b.z - st.z) > 0.6 || Math.abs(c.z - st.z) > 0.6 || Math.abs(a.z - st.z) > 0.6) continue;
    const d = b.y - a.y, x = inOf(b, f.e);
    if (Math.abs(inOf(c, f.e)) < 0.35 * st.z && x > 0.7 * st.z && x < 5 * st.z && d < 1.6 * st.pitch) ind.push(x);
    if (Math.abs(x) < 0.35 * st.z && d > 1.25 * st.pitch && d < 3.2 * st.pitch && b.bold < 0.8) gaps.push(d);
    if (d < 1.15 * st.pitch && Math.abs(x) < 0.35 * st.z) plain++;
  }
  const byIndent = ind.length >= 2 && ind.length >= 0.5 * gaps.length;
  return { byIndent, indent: ind.length ? mode(ind, null, 1).value : 0, gap: gaps.length ? median(gaps) : 0, nInd: ind.length, nGap: gaps.length, plain, prose: full > 0.4 * all, spaced: !byIndent && gaps.length > 11 && gaps.length > 6 * ind.length };
}

function parasOf(f, st, doc, pitchOf, info) {
  const out = [], e = f.e, W = Math.max(1, e.R - e.L), ocr = f.p.ocr, em = st.z;
  const lines = f.lines, tolz = ocr ? 0.22 : 0.07;
  for (const l of lines) if (!l.fig) {
    l.in = inOf(l, e); l.out = outOf(l, e);
    l.ctr = l.in > 0.9 * em && (Math.abs(l.in - l.out) < Math.max(3, 0.05 * W) || (!f.col && l.in > 2 * em && l.out > 2 * em && Math.abs(l.x0 + l.x1 - f.p.w) < 5)) && l.x1 - l.x0 < 0.92 * W;       // in the column or on the sheet
  }
  lines.forEach((l, i) => {
    const n = lines[i + 1], a = lines[i - 1];
    if (l.fig) return;
    l.gap = a ? l.y - (a.fig ? a.y1 : a.y) : null; l.pitch = pitchOf(l.z);
    l.gapN = n ? (n.fig ? n.b[1] - l.y : n.y - l.y) : null;
    l.brk = n && !n.fig ? chosen(l, n, l.out, l.z, e.just) : l.out > 0.18 * W;
  });
  const roleBreak = (a, b) => { const h = s => [...s].find(r => /^H[1-6]?$|^Title$|^Caption$|^FENote$|^Note$|^BlockQuote$/.test(r)); return (h(a.roles) || '') !== (h(b.roles) || ''); };

  lines.forEach((l, i) => {     // the tail of a verse too long for the measure
    const a = lines[i - 1]; if (!a || a.fig || l.fig || l.gap > 1.3 * l.pitch) return;
    const low = /^[^\p{L}]*\p{Ll}/u.test(l.text);
    if (/[-\u00ad\u2010]$/.test(a.text) && low && l.in > a.in + 0.8 * em) l.turn = true;
    else if (low && !a.brk && l.in > a.in + 1.3 * em && l.x1 - l.x0 < 0.6 * W) l.turn = true;
  });

  // 1. zones: lines of one size without extra space between them
  const zones = []; let z = null;
  lines.forEach((l, i) => {
    if (l.fig) { zones.push({ fig: l }); z = null; return; }
    const a = lines[i - 1];
    const big = !a || a.fig || l.gap > (ocr ? 1.5 : 1.32) * Math.max(l.pitch, z && z.p2 ? Math.min(z.p2, l.pitch * 1.5) : 0) || l.gap < 0;
    const size = a && !a.fig && Math.abs(a.z - l.z) > tolz * Math.max(a.z, l.z) && Math.min(a.n, l.n) > 1;
    if (z && !big && !size && !!a.mono === !!l.mono && !roleBreak(a, l)) { if (z.lines.length === 1) z.p2 = l.gap; z.lines.push(l); } else { z = { lines: [l], before: l.gap, size }; zones.push(z); }
  });

  for (const zn of zones) if (zn.lines) localMeasure(zn.lines, e, em, W);
  doc.trace?.(f, zones, e, W, doc);

  // 2. paragraphs inside each zone
  const push = (ls, extra) => { const p = { lines: ls, f, e, z: ls[0].z, gapB: ls[0].gap, gapA: ls.at(-1).gapN, page: f.p.i, W, ...extra }; out.push(p); return p; };
  for (const zn of zones) {
    if (zn.fig) { out.push({ fig: zn.fig.fig, page: f.p.i, f, e, W, lines: [] }); continue; }
    const Z = zn.lines;
    if (Z[0].mono) { push(Z, { kind: 'pre' }); continue; }
    if (verseZone(Z, st, doc, W, em)) { push(Z, { kind: 'verse' }); continue; }
    const hang = hanging(Z, em), base = Math.min(...Z.map(l => l.in));
    let cur = [Z[0]], left = null, hung = false;
    const close = l => { push(cur, { left, hang: hung }); cur = [l]; left = null; hung = false; };
    for (let i = 1; i < Z.length; i++) {
      const a = Z[i - 1], l = Z[i], d = l.in - a.in, t = 0.42 * em;
      const centred = a.ctr && l.ctr && Math.abs(a.bold - l.bold) < 0.5 && Math.abs(a.caps - l.caps) < 0.5 && Math.abs(a.ital - l.ital) < 0.5;
      if (centred && cur.every(x => x.ctr) && cur.length < 6) { cur.push(l); left = null; continue; }
      if (a.toc || l.toc || leader(a) || leader(l)) { if (a.toc === 'part' && l.toc && cur.length < 4) cur.push(l); else close(l); continue; }
      if (nextItem(cur[0], l)) { close(l); continue; }
      if ((a.bold > 0.85) !== (l.bold > 0.85) && a.brk && Math.abs(a.bold - l.bold) > 0.6) { close(l); continue; }
      if (a.brk && !runsOn(a, l, W, doc.spaced)) { close(l); continue; }
      if (hang && l.in - base <= t && (cur.length > 1 || a.in - base <= t)) { close(l); continue; }
      if (cur.length === 1) {
        if (d < -t) { cur.push(l); left = l.in; continue; }
        if (d > t) { if (hang || (MARKER.test(a.text) && d < 4 * em)) { cur.push(l); left = l.in; hung = true; continue; } close(l); continue; }
        cur.push(l); left = l.in; continue;
      }
      if (Math.abs(l.in - left) <= t) { cur.push(l); continue; }
      close(l);
    }
    push(cur, { left, hang: hung });
  }
  return mergeVerse(out, st, doc, em);
}

const opensHigh = l => l.turn || /^[^\p{L}]*\p{Lu}/u.test(l.text);
/** Block quotations have a right margin of their own; line ends must be judged against that. */
function localMeasure(Z, e, em, W) {
  const n = Z.length, ins = Z.map(l => l.in), m = mode(ins, null, 1);
  if (n >= 3 && m.weight >= 0.6 * n || n === 2 && Math.abs(ins[0] - ins[1]) < 1.2 && Z[0].x1 - Z[0].x0 > 0.55 * W) Z.forEach(l => { l.ctr = false; });
  const outs = Z.slice(0, -1).map(l => l.out), floor = Math.min(...Z.map(l => l.out)), typical = outs.length ? mode(outs, null, 1).value : 0;
  Z.forEach((l, i) => { l.free = Z[i + 1] ? chosen(l, Z[i + 1], l.out - floor, l.z) : false; });
  Z.high = Z.filter(opensHigh).length / n; Z.even = outs.length ? outs.filter(o => Math.abs(o - typical) < 1.2).length / outs.length : 1;
  let loc = 0;
  if (n >= 3 && typical > 0.6 * em && outs.filter(o => Math.abs(o - typical) < 1.2).length >= Math.max(2, 0.4 * (n - 1))) loc = typical;
  else if (n === 2 && Math.min(...ins) > 0.8 * em && Math.abs(outs[0] - Math.min(...ins)) < 2.5) loc = outs[0];
  else if (n >= 3 && Z.high < 0.9 && Math.min(...ins) > 0.9 * em && floor > 0.6 * em && Z.filter(l => l.free).length < 0.34 * (n - 1)) loc = floor;
  Z.loc = loc;
  if (loc) Z.forEach((l, i) => { if (Z[i + 1]) l.brk = chosen(l, Z[i + 1], l.out - loc, l.z, Z.even); });
}

/** "2. …" after "1. …", or the same bullet again. */
function nextItem(first, l) {
  const a = MARKER.exec(first.text), b = MARKER.exec(l.text); if (!a || !b) return false;
  const x = parseInt(a[1].replace(/\D/g, ''), 10), y = parseInt(b[1].replace(/\D/g, ''), 10);
  return x && y ? y === x + 1 && Math.abs(first.in - l.in) < 9 : a[1] === b[1] && /[•◦▪‣∙○●■□▸►✓–—]/.test(a[1]) && Math.abs(first.in - l.in) < 3;
}

const CONTENTS = /^\W*((table of )?contents|inhalt(sverzeichnis)?|table des matières|sommaire|índice|contenido|indice|sommario|содержание|оглавление|فهرست( مطالب)?|المحتويات|محتويات)\W*$/i;
const NUM_END = /(^|[^\d.,–-])[\s.·…]+(\d{1,4}|[ivxlc]{1,7}|[\u06f0-\u06f9\u0660-\u0669]{1,4})$/;
/** Lines of a printed table of contents. */
function markContents(flows) {
  let on = false, page = 0;
  for (const f of flows) {
    let from = 0; const i = f.lines.findIndex(l => !l.fig && CONTENTS.test(l.text)); if (i >= 0) { on = true; from = i + 1; page = f.p.i; }
    if (!on) continue;
    const ls = f.lines.slice(from).filter(l => !l.fig); if (!ls.length) continue;
    if (f.p.i - page > 1 || ls.filter(l => NUM_END.test(l.text)).length < 0.45 * ls.length) { on = false; continue; }
    page = f.p.i; const last = ls.findLastIndex(l => NUM_END.test(l.text)); ls.forEach((l, k) => { if (k <= last) l.toc = NUM_END.test(l.text) ? 'end' : 'part'; });
  }
}

const leader = l => l.ldr ??= (l.segs.length >= 2 && /^[\divxlc]{1,5}$/i.test(l.segs.at(-1).text) && l.out < 0.6 * l.z && l.segs.at(-1).x0 - l.segs.at(-2).x1 > 2.2 * l.z && /\p{L}{2}/u.test(l.segs[0].text)) || /(\s?[.·…]\s?){5,}\s*[\divxlc]+\s*$/i.test(l.text) || /(\s?[.·…]\s?){9,}/.test(l.text);

/** In hanging paragraphs a full line at the margin runs on into an indented one; in ordinary prose it is the reverse. */
function hanging(Z, em) {
  let ab = 0, ba = 0; const t = 0.42 * em, base = Math.min(...Z.map(l => l.in));
  for (let i = 1; i < Z.length; i++) { const a = Z[i - 1], b = Z[i]; if (a.brk) continue; const A = a.in - base > t, B = b.in - base > t; if (!A && B) ab++; if (A && !B) ba++; }
  return ab >= 1 && ab > 2 * ba && (ab >= 2 || Z.length <= 4 || Z.slice(1).every(l => l.in - base > t));
}

const dialogue = l => /^["“‘«„—–-]/.test(l.text);
function verseZone(Z, st, doc, W, em) {
  const n = Z.length; if (n < 2 || Z.some(l => l.toc || leader(l))) return false;
  const inner = Z.slice(0, -1), brk = inner.filter(l => l.brk).length / inner.length;
  if (n >= 2 && Z.every(l => l.ctr && l.rtl && l.n > 14 && l.bold < 0.5) && Math.min(...Z.map(l => l.x1 - l.x0)) > 0.6 * Math.max(...Z.map(l => l.x1 - l.x0)) && Z.filter(l => STOP.test(l.text)).length <= 0.5 * n) return true;       // couplets
  const lines = n >= 3 && Z.high >= 0.9 && Z.even < 0.6 && Z.filter(l => STOP.test(l.text)).length < 0.75 * n;   // every line opens with a capital
  if (lines ? brk < 0.3 && n < 4 : brk < 0.6 || (n === 2 && brk < 1)) return false;
  if (Z.filter(l => /\d/.test(l.text)).length > 0.25 * n && (hanging(Z, em) || !lines)) return false;
  if (!lines && n >= 4 && inner.filter(l => l.free).length < 0.3 * inner.length) return false;      // even line ends: prose set to a narrower measure
  if (Z.every(l => l.bold > 0.8) || Z.every(l => l.caps > 0.85)) return false;
  if (doc.prose && inner.every((l, i) => runsOn(l, Z[i + 1], W))) return false;          // sentences whose lines end early
  if (Z.filter(l => MARKER.test(l.text)).length > 0.5 * n) return false;
  if (Z.filter(l => l.letters < 0.55 * l.n).length > 0.4 * n) return false;
  const wide = median(Z.map(l => (l.x1 - l.x0) / W)); if (wide > 0.93 && !lines) return false;
  const term = Z.filter(l => STOP.test(l.text)).length / n, talk = Z.filter(dialogue).length / n;
  const atIndent = Z.filter(l => Math.abs(l.in - doc.indent) < 0.5 * em).length / n;
  if (doc.byIndent && atIndent > 0.55 && (talk > 0.4 || term > 0.75)) return false;
  if (doc.byIndent && Z.filter(l => l.in < 0.4 * em).length > 0.5 * n && wide > 0.6 && term > 0.6) return false;
  if (n <= 3 && term > 0.6 && Z.every(l => l.in < 0.5 * em) && wide > 0.45) return false;
  if (Z.every(l => l.ctr) && n <= 4 && Z.every(l => l.n < 45) && term < 0.3 && Z.filter(l => /[,;:]$/.test(l.text)).length === 0) return false;   // a centred title or address
  if (n === 2 && Z[1].n < 6) return false;
  const words = median(Z.map(l => wordsIn(l.text))); if (words < 2.5) return false;
  return true;
}

/** Runs of one-line paragraphs that prose would not produce are verse set flush in the text. */
function mergeVerse(ps, st, doc, em) {
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.fig || p.kind || p.lines.length > 2) { out.push(p); continue; }
    let j = i; while (j + 1 < ps.length && !ps[j + 1].fig && !ps[j + 1].kind && ps[j + 1].lines.length <= 2 && Math.abs(ps[j + 1].z - p.z) < 0.4 && ps[j + 1].gapB !== null && ps[j + 1].gapB < 1.3 * ps[j + 1].lines[0].pitch) j++;
    const Z = ps.slice(i, j + 1).flatMap(q => q.lines); localMeasure(Z, p.e, em, p.W);
    const inset = Z.filter(l => l.in > Math.max(1.35 * doc.indent, 1.3 * em)).length / Z.length;
    if (j > i && Z.length >= 3 && inset > 0.7 && verseZone(Z, st, doc, p.W, em)) { out.push({ ...p, lines: Z, kind: 'verse', gapA: ps[j].gapA }); i = j; } else out.push(p);
  }
  return out;
}

/** Couplets and stanza ends that are too short to judge alone follow the verse around them. */
function verseContext(ps, st) {
  const text = ps.filter(p => !p.fig); let v = 0, all = 0; for (const p of text) { const n = p.lines.length; all += n; if (p.kind === 'verse') v += n; }
  const poems = v > 0.45 * all;
  text.forEach((p, i) => {
    if (p.kind || divisionOf(p.lines[0].text) || p.lines.some(l => l.toc) || p.lines.length > (poems ? 6 : 2) || !p.lines.every(opensHigh) || p.lines.some(l => l.bold > 0.6 || (l.caps > 0.8 && l.n > 3) || leader(l) || Math.abs(l.z - st.z) > 0.05 * st.z)) return;
    const a = text[i - 1]; if (p.lines.length === 1 && ((a && a.lines[0].z > 1.1 * st.z) || /\d/.test(p.lines[0].text))) return;
    const kin = [text[i - 1], text[i + 1], ...(poems ? [text[i - 2], text[i + 2]] : [])].some(q => q && q.kind === 'verse' && Math.abs(q.lines[0].z - p.lines[0].z) < 0.3 && (q.f !== p.f || Math.abs(Math.min(...q.lines.map(l => l.in)) - Math.min(...p.lines.map(l => l.in))) < 2.4 * st.z));
    const short = p.lines.every(l => l.x1 - l.x0 < 0.9 * p.W || l.brk);
    if (kin && short && (poems || (p.gapB ?? 0) < 2.4 * p.lines[0].pitch) && !(p.lines.length === 1 && p.lines[0].ctr && p.lines[0].n < 12)) p.kind = 'verse';
  });
}

const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function classify(ps, st, doc, info) {
  const em = st.z;
  const outline = new Map(); (info.outline || []).forEach(o => { const k = norm(o.title); if (k) { if (!outline.has(k)) outline.set(k, []); outline.get(k).push(o); } });
  let bib = false, firstBody = false, afterHead = false;
  ps.forEach((p, i) => {
    if (p.fig) return;
    const ls = p.lines, text = p.text = ls.map(l => l.text).join(' '), n = ls.reduce((a, l) => a + l.n, 0); p.n = n;
    const share = k => ls.reduce((a, l) => a + l[k] * l.n, 0) / Math.max(1, n);
    p.bold = share('bold'); p.ital = share('ital'); p.sc = share('sc'); p.caps = share('caps'); p.ctr = ls.every(l => l.ctr);
    const pitch = ls[0].pitch, gapB = p.gapB === null ? 9 : p.gapB / pitch, gapA = p.gapA === null ? 9 : p.gapA / pitch; p.sB = gapB; p.sA = gapA;
    const role = [...ls[0].roles].find(r => /^H[1-6]?$|^Title$|^Caption$|^Note$|^FENote$|^BlockQuote$|^TOCI$|^LI$|^LBody$|^Code$|^BibEntry$/.test(r));
    p.minIn = Math.min(...ls.map(l => l.in)); p.right = ls.every(l => l.out < 1.2 * em && l.in > 0.25 * p.W && l.x1 - l.x0 < 0.75 * p.W);
    if (p.kind === 'pre') return;
    const big = p.z / st.z, short = n <= 200 && ls.length <= 4, lt = letters(text), prev = ps[i - 1];
    if (isCaption(text) && (big < 0.985 || nearFig(ps, i) || /^\S+\s*\S+\s*[.:–—]/.test(text)) && (nearFig(ps, i) || big < 0.985 || /^\S+\s*[\dIVX.\-]+\s*[.:]/.test(text) && p.bold + p.ital > 0.03)) { p.kind = 'cap'; return; }
    if (ls.some(l => l.toc === 'end' || leader(l))) { p.kind = 'toc'; return; }
    const o = outline.get(norm(text)) || (NUMBERED.test(text) && outline.get(norm(text.replace(NUMBERED, ''))));
    const outHit = o && o.some(x => x.page === undefined || Math.abs(x.page - p.page) <= 1) && ls.length <= 5;
    const symbolRule = /^[\s*∗⁂⁎✻✽❦❧•·~—–_=+#◦●◆◇■□♦⸙☙-]{1,40}$/.test(text) && !/^\d/.test(text);
    if (symbolRule && p.kind !== 'verse') { p.kind = 'hr'; p.sym = text; return; }
    const numeral = /^[\s\-–—.[(]*(\d{1,3}|[IVXLC]{1,7}|[\u06f0-\u06f9]{1,3})[\s\-–—.\])]*$/.test(text);
    const endsOpen = !/[.,;]$/.test(text) || NUMBERED.test(text) || p.caps > 0.9 || /\b(Mr|Mrs|Dr|St|etc|vs|ed|eds|vol|no)\.$/i.test(text);
    let h = 0;
    if (p.kind !== 'verse' || role) {
      if (/^H[1-6]?$|^Title$/.test(role || '')) h = 9;
      else if (outHit) h = 8;
      else if (short && lt + (numeral ? 5 : 0) >= 1) {
        const isolated = gapB > 1.15 && gapA > 0.98, both = gapB > 1.25 && gapA > 1.15;
        const lone = ls.length <= 3 && (p.ctr || ls.at(-1).out > 0.12 * p.W || ls.length > 1);
        if (big >= 1.13 && (lone || ls.length === 1 || big >= 1.3)) h = 7;
        else if (numeral && (both || (p.ctr && isolated)) && big > 0.9) h = 3;
        else if (DIVISION.test(text) && n < 90 && isolated && lone && !/[,;]$/.test(text)) h = 6;
        else if (p.bold > 0.85 && lone && isolated && (endsOpen || p.ctr) && big > 0.93) h = 6;
        else if (p.bold > 0.85 && lone && NUMBERED.test(text)) h = 5;
        else if (lt >= 3 && (p.caps > 0.92 || p.sc > 0.85) && lone && isolated && (p.ctr || gapB > 1.4) && n < 140 && big > 0.85) h = 5;
        else if (big >= 1.045 && isolated && lone && endsOpen && wordsIn(text) < 16) h = 5;
        else if (p.ital > 0.9 && lone && both && endsOpen && n < 100 && big > 0.96 && ls[0].in < 0.4 * em + (p.ctr ? 999 : 0) && ls.length <= 2) h = 4;
        else if (p.ctr && both && endsOpen && n < 80 && big > (p.f.p.ocr ? 0.7 : 0.96) && wordsIn(text) <= 12 && !/^["“]/.test(text) && gapB > 1.5) h = 3;
        else if (NUMBERED.test(text) && both && lone && n < 90 && /^\d+(\.\d+)+/.test(text)) h = 4;
      }
    }
    if (h && p.kind === 'verse') p.kind = null;
    if (h && !(h < 7 && bib && p.hang)) {
      p.kind = 'h'; p.hs = h; p.numeral = numeral; p.outline = outHit ? o.find(x => Math.abs((x.page ?? p.page) - p.page) <= 1) : null; p.role = role;
      bib = BIB_HEAD.test(text) ? true : (p.numeral ? bib : false); afterHead = true; p.bibHead = BIB_HEAD.test(text); p.notesHead = NOTES_HEAD.test(text); return;
    }
    const wasHead = afterHead; if (!p.kind) afterHead = false;
    if (p.kind === 'verse') { if (wasHead && !firstBody && ls[0].in > 0.15 * p.W) p.epi = true; return; }
    if (p.right && ls.length <= 3 && n < 220 && prev && !prev.fig && (['verse', 'quote', 'epi', 'cite'].includes(prev.kind) || /^[—–―-]/.test(text) || p.z < 0.97 * st.z)) { p.kind = 'cite'; afterHead = wasHead; return; }
    const m = MARKER.exec(text);
    if (bib && n > 12) { p.kind = 'bib'; return; }
    if (role === 'BibEntry') { p.kind = 'bib'; return; }
    if (m && /^\[\d/.test(m[1]) && p.hang) { p.kind = 'bib'; return; }
    const listy = m && (p.hang || /^[•◦▪‣∙○●■□▸►✓]/.test(m[1]) || (ls.length === 1 && [ps[i - 1], ps[i + 1]].some(q => q && !q.fig && q.lines.length && MARKER.test(q.lines[0].text) && Math.abs(q.lines[0].in - ls[0].in) < 3)));
    if (listy && !/^[–—*]/.test(m[1]) || (m && /^[–—*]/.test(m[1]) && p.hang)) { p.kind = 'li'; p.marker = m[1]; p.depth = 0; return; }
    const inset = p.minIn > 0.95 * em && !(p.ctr && ls.length < 3), narrow = Math.min(...ls.slice(0, -1).map(l => l.out).concat(ls.length > 1 ? [] : [9])) > 0.6 * em;
    if (wasHead && !p.hang && (p.minIn > 0.22 * p.W || (p.ital > 0.8 && p.minIn > 0.9 * em && n < 400)) && n < 700) { p.kind = 'epi'; afterHead = true; return; }
    if (p.right && n < 160) { p.align = 'right'; p.kind = 'p'; return; }
    if (inset && (ls.length >= 2 ? (Math.abs(p.minIn - doc.indent) > 0.4 * em || narrow || gapB > 1.18 || big < 0.96) : (p.minIn > 1.5 * Math.max(doc.indent, em) || (gapB > 1.18 && gapA > 1.18 && Math.abs(p.minIn - doc.indent) > 0.5 * em)))) { p.kind = 'quote'; firstBody = true; return; }
    if (big < 0.955 && p.f.lines.some(l => !l.fig && Math.abs(l.z - st.z) < 0.4) && n > 60 && ls.length <= 24) { p.kind = 'quote'; return; }
    if (p.ctr && n < 300) p.align = 'center';
    p.kind = 'p'; if (n > 60) firstBody = true;
  });
  // neighbours of a quotation at the same inset belong to it
  ps.forEach((p, i) => { const a = ps[i - 1]; if (p.kind === 'p' && a && a.kind === 'quote' && p.minIn > 0.95 * em && Math.abs(p.minIn - a.minIn) < 0.5 * em && p.gapB && p.sB < 1.3) p.kind = 'quote'; });
}
const nearFig = (ps, i) => [ps[i - 1], ps[i + 1], ps[i - 2], ps[i + 2]].some(q => q && q.fig);

/** Paragraphs, verses and entries that run over a column or page end are made whole again. */
function joinAcross(ps, st, doc, vocab) {
  const out = []; let held = [];
  ps.forEach((p, i) => { if (p.kind === 'pre' && [ps[i - 1], ps[i + 1]].some(q => q && q.kind === 'cap')) p.float = true; });       // a listing with a caption floats like a figure
  const text = ps.filter(p => !p.fig && p.kind !== 'cap');
  const stanza = stanzaLength(text);
  for (const p of ps) {
    if (p.fig || p.kind === 'cap' || p.float) { held.push(p); continue; }
    let a = null; for (let i = out.length - 1; i >= 0; i--) if (!out[i].fig && out[i].kind !== 'cap' && !out[i].float) { a = out[i]; break; }
    const newFlow = a && a.lastFlow !== p.f;
    let join = false;
    if (a && (newFlow || held.length)) {
      const x = a.lines.at(-1), y = p.lines[0], same = Math.abs(a.z - p.z) < (p.f.p.ocr ? 1.2 : 0.35), soft = /[-\u00ad\u2010]$/.test(x.text);
      const low = /^[\p{Ll}\d,;:)\]—–]/u.test(y.text) || (y.rtl && !STOP.test(x.text)), full = !(x.out > 0.18 * p.W && x.out > 3 * st.z && !soft), open = !TERMINAL.test(x.text);
      const flows = ['p', 'quote', 'li', 'bib', 'epi'];
      if (newFlow && same) {
        if (a.kind === 'verse' && p.kind === 'verse') { const m = stanza(a), n = a.lines.filter(l => !l.turn).length; join = m ? n % m !== 0 : !STOP.test(x.text) || x.y > doc.foot - 1.6 * x.pitch; }
        else if (a.kind === 'pre' && p.kind === 'pre') join = true;
        else if (a.kind === 'verse' && p.kind === 'p' && p.lines.length === 1 && p.minIn > 0.9 * st.z) { join = !STOP.test(x.text); if (join) p.kind = 'verse'; }
        else if (flows.includes(a.kind) && flows.includes(p.kind)) {
          const flush = y.in < (doc.byIndent ? 0.5 * doc.indent || 0.5 * st.z : 1e3) || p.hang && a.hang || Math.abs(y.in - (a.left ?? a.minIn)) < 0.5 * st.z;
          const marker = MARKER.test(y.text) && p.kind !== 'p';
          if (a.kind === p.kind || (soft || (low && open)) || (a.kind === 'bib' || a.kind === 'li') && !marker && y.in > 0.4 * st.z) {
            if (soft && /^\p{L}/u.test(y.text)) join = true;
            else if (marker) join = false;
            else if (a.kind === 'bib') join = (a.hang || p.hang || y.in > 0.4 * st.z) ? y.in > 0.4 * st.z && (a.hang || a.lines.length === 1) : open && !/^\[?\d+/.test(y.text);
            else if (low && (open || full)) join = true;
            else if (open && (full || !flush) && flush) join = true;
            else if (doc.byIndent && full && flush && p.lines.length + a.lines.length > 2) join = true;
            else if (!doc.byIndent && full && !open && x.out < 0.06 * p.W && a.lines.length > 1) join = true;
          }
        }
      } else if (!newFlow && held.length && same && a.kind === p.kind && a.kind === 'p' && open && (low || full) && y.in < 0.5 * st.z) join = true;       // interrupted by a figure set into the text
    }
    if (join) { (a.parts ||= [a.lines]).push(p.lines); a.lines = [...a.lines, ...p.lines]; a.lastFlow = p.f; a.gapA = p.gapA; a.sA = p.sA; a.hang ||= p.hang; if (a.left === null) a.left = p.left; continue; }
    out.push(...held); held = [];
    p.lastFlow = p.f; out.push(p);
  }
  out.push(...held);
  return out;
}

/** The usual stanza length around a stanza, if there is one. */
function stanzaLength(ps) {
  const v = ps.filter(p => p.kind === 'verse');
  return p => {
    const i = v.indexOf(p); if (i < 0) return 0;
    const near = v.slice(Math.max(0, i - 8), i + 9).filter(q => q !== p && q.lines.length > 2 && q.f === q.f).map(q => q.lines.filter(l => !l.turn).length); if (near.length < 3) return 0;
    const m = mode(near, null, 1); return near.filter(n => n === m.value).length >= 0.5 * near.length ? m.value : 0;
  };
}

/** Notes: a marker starts one, anything else continues the one before (also over the page). */
function readNotes(zones, st) {
  const notes = []; let last = null;
  for (const z of zones) {
    const base = Math.min(...z.lines.filter(l => !l.fig).map(l => l.x0));
    let prevNum = null, prev = null;
    for (const l of z.lines) {
      if (l.fig) { if (last) (last.figs ||= []).push(l.fig); continue; }
      const t = l.toks[0], sup = t && t.f & F.SUP && NOTE_MARK.test(t.s.trim()); let n = null;
      if (sup) n = t.s.trim();
      else { const m = NOTE_START.exec(l.text); if (m) { n = m[1] || m[2] || m[3]; if (/^\d+$/.test(n)) { const v = +n, ok = prevNum === null ? !last || last.p !== z.p || v === last.v + 1 || v === 1 || l.x0 > base + 0.6 * st.z || !!m[1] : v === prevNum + 1; if (!ok) n = null; } } }
      if (n) {
        last = { n, v: /^\d+$/.test(n) ? +n : null, p: z.p, lines: [l], sup: !!sup, e: z.e }; notes.push(last); prevNum = last.v ?? prevNum;
      } else if (last && (prev || last.p === z.p - 1 || last.p === z.p)) last.lines.push(l);
      else { last = { n: null, v: null, p: z.p, lines: [l], e: z.e }; notes.push(last); }
      prev = l;
    }
  }
  return notes;
}
