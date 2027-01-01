/* Glyph runs -> line fragments ("segments"): one baseline, one unbroken stretch of text.
 * Segments are cut at every gap that might be a column gutter; layout.js decides which gaps really are,
 * and joins the rest again. */
import { median } from './geometry.js';

export const F = { B: 1, I: 2, SC: 4, ASC: 8, SUP: 16, SUB: 32, MONO: 64, MATH: 128 };

const LIG = { '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'ſt', '\ufb06': 'st' };
const ACCENT = { '\u00b4': '\u0301', '\u02c6': '\u0302', '\u02dc': '\u0303', '\u00a8': '\u0308', '\u02c7': '\u030c', '\u02d8': '\u0306', '\u02da': '\u030a', '\u00af': '\u0304', '\u00b8': '\u0327', '\u02dd': '\u030b', '\u02db': '\u0328' };
const ACC_END = /([\u00b4\u02c6\u02dc\u00a8\u02c7\u02d8\u02da\u00af\u00b8\u02dd\u02db])$/;
const TEX = /^(CM|SF|LM|EC|TC|EU|CS|PL|VN)/;
const RTL_CH = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const LTR_CH = /[A-Za-z\u00c0-\u024f\u0370-\u052f0-9\u0660-\u0669\u06f0-\u06f9]/;
export const COMBINING = /^\p{M}+$/u;

/** Characters as an author would have typed them: ligatures opened, look-alike spaces made plain. */
export function clean(s, font) {
  s = s.replace(/[\u0000\ufffe\uffff]/g, '\ufffd');
  if (s.includes('\ufffd')) s = s.replace(/(?<=\p{L})\ufffd(?=(s|t|d|m|re|ve|ll)(?!\p{L}))/gu, '’').replace(/(?<=(?:^|[\s“‘(])(?:[ldnmtsjc]|qu))\ufffd(?=\p{L})/giu, '’');   // an apostrophe without a code is recognisable by its company
  s = s.replace(/[\ufb00-\ufb06]/g, c => LIG[c])
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000\t]/g, ' ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
  if (/[\ufb50-\ufdff\ufe70-\ufefc]/.test(s)) s = s.replace(/[\ufb50-\ufdff\ufe70-\ufefc]+/g, c => c.normalize('NFKC'));
  if (/[\u00b4\u02c6\u02dc\u00a8\u02c7\u02d8\u02da\u00af\u00b8\u02dd\u02db]/.test(s)) s = s.replace(/([\u00b4\u02c6\u02dc\u00a8\u02c7\u02d8\u02da\u00af\u00b8\u02dd\u02db]) ?(\p{L})/gu, (m, a, l) => {
    const c = ((l === 'ı' ? 'i' : l === 'ȷ' ? 'j' : l) + ACCENT[a]).normalize('NFC');
    return [...c].length === 1 ? c : m;
  });
  if (font && TEX.test(font.name)) s = s.replace(/`(\p{L})/gu, (m, l) => { const c = (l + '\u0300').normalize('NFC'); return c.length === 1 ? c : m; });
  return s.normalize('NFC');
}

/** Turns a page whose text runs sideways the right way up; reports runs that disagree with the page. */
function straighten(raw) {
  const turns = [0, 0, 0, 0], skew = [];
  const turnOf = a => ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4;
  for (const it of raw.items) { const t = turnOf(it.a); turns[t] += it.c; if (Math.abs(it.a - Math.round(it.a / (Math.PI / 2)) * Math.PI / 2) > 0.12) skew.push(it); }
  const total = turns.reduce((a, b) => a + b, 0), top = turns.indexOf(Math.max(...turns));
  const turn = total && top !== 0 && turns[top] > 0.7 * total ? top : 0;
  const { w, h } = raw;
  const T = [p => p, ([x, y]) => [y, w - x], ([x, y]) => [w - x, h - y], ([x, y]) => [h - y, x]][turn];
  const box = b => { const p = T([b[0], b[1]]), q = T([b[2], b[3]]); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
  const straight = [], rotated = [];
  for (const it of raw.items) {
    if (it.c && (turnOf(it.a) !== turn || skew.includes(it))) { rotated.push(it); continue; }
    if (turn) [it.x, it.y] = T([it.x, it.y]);
    straight.push(it);
  }
  return {
    turn, straight, rotated, w: turn % 2 ? h : w, h: turn % 2 ? w : h,
    rules: turn ? raw.rules.map(box) : raw.rules, boxes: turn ? raw.boxes.map(b => ({ ...b, b: box(b.b) })) : raw.boxes,
    links: turn ? raw.links.map(l => ({ ...l, b: box(l.b) })) : raw.links,
  };
}

/**
 * Page record used from here on:
 * { i, w, h, turn, segs[], rotated[], rules[], boxes[], links[], chars, dup, ocr }
 * Segment: { p, x0, x1, y, z, top, bot, parts[], n, d } with parts { it, s, k: 0 base | 1 sup | 2 sub, sp, x0, x1 }
 */
export function segmentPage(raw, fonts) {
  const P = straighten(raw), ocr = raw.hidden > 20 && raw.hidden > raw.shown * 3;
  const tol = ocr ? 0.38 : 0.16;
  const seen = new Map(); let dup = 0;
  const rtlPage = P.straight.reduce((n, it) => n + (it.d ? it.c : -it.c), 0) > 0;
  const items = [];
  for (const it of P.straight) {
    it.s = clean(it.s, fonts.get(it.f));
    if (it.c) {   // text printed twice to look bold
      const key = it.s + '|' + Math.round(it.z), twin = (seen.get(key) || []).find(o => Math.abs(o.x - it.x) < 0.16 * it.z && Math.abs(o.y - it.y) < 0.16 * it.z);
      if (twin) { dup += it.c; it.dup = true; continue; }
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(it);
    }
    items.push(it);
  }
  const caps = takeDropCaps(items);
  items.sort((a, b) => a.x - b.x || a.n - b.n);
  const segs = [], active = [], marks = [];
  for (const it of items) {
    const blank = !it.c, x1 = it.x + it.w;
    if (!blank && COMBINING.test(it.s.trim())) { it.s = it.s.trim(); marks.push(it); continue; }
    if (blank && it.w < 0.05 * it.z && rtlPage) continue;            // bookkeeping of the PDF writer, not a space
    let best = null, kind = 0, score = 1e9;
    for (let k = active.length - 1; k >= 0; k--) {
      const g = active[k];
      if (it.x - g.x1 > 3 * Math.max(g.z, it.z) + 20) { active.splice(k, 1); continue; }
      const z = Math.max(g.z, it.z), gap = it.x - g.x1, dy = it.y - g.y;
      if (gap > (blank ? 0.6 : 0.9) * z || (gap < -0.7 * z && it.x < g.x1 - 0.5 * it.w - 0.7 * z)) continue;
      const small = it.z / g.z;
      let kd = -1;
      if (!blank && !ocr && small <= 0.8 && Math.abs(dy) > 0.07 * g.z && Math.abs(dy) < 0.3 * g.z && gap < 0.2 * g.z && g.parts.length) kd = dy < 0 ? 1 : 2;
      else if (Math.abs(dy) <= tol * Math.min(g.z, it.z) + 0.05 || (blank && Math.abs(dy) < 0.4 * z)) kd = 0;
      else if (!blank && small <= 0.88 && dy < 0 && dy > -0.72 * g.z && gap < 0.45 * g.z) kd = 1;
      else if (!blank && small <= 0.88 && dy > 0 && dy < 0.42 * g.z && gap < 0.3 * g.z) kd = 2;
      else if (!blank && small >= 1.13 && dy > 0 && dy < 0.72 * it.z && g.n <= 4 && gap < 0.5 * it.z && g.parts.every(p => p.k === 0)) kd = 3;   // the run so far was a raised note number
      if (kd < 0) continue;
      const sc = Math.abs(gap) / z + Math.abs(dy) / z * 2 + (kd ? 0.3 : 0);
      if (sc < score) { score = sc; best = g; kind = kd; }
    }
    if (blank) { if (best) { best.sp = true; best.spw = it.w; } continue; }
    if (!best) {
      best = { p: raw.i, x0: it.x, x1, y: it.y, z: it.z, parts: [], n: 0, sp: false };
      segs.push(best); active.push(best);
    } else if (kind === 3) { best.parts.forEach(p => { p.k = 1; }); best.y = it.y; best.z = it.z; kind = 0; }
    const lead = /^\s/.test(it.s), gap = it.x - best.x1, z = Math.max(best.z, it.z);
    best.parts.push({ it, s: it.s.trim(), k: kind, x0: it.x, x1, sp: best.parts.length > 0 && !it.glue && (best.sp || lead || gap > (kind || best.parts.at(-1).k ? 0.3 : 0.2) * z), gap });
    best.sp = /\s$/.test(it.s); best.n += it.c;
    best.x1 = Math.max(best.x1, x1); best.x0 = Math.min(best.x0, it.x);
    if (kind === 0) { best.y = it.y; if (it.z > best.z && it.c > 1) best.z = Math.max(best.z, it.z); }
  }
  for (const it of marks) attachMark(it, segs);
  for (const g of segs) { joinAccents(g); finish(g, fonts); }
  for (const cap of caps) seatDropCap(cap, segs, fonts);
  return { i: raw.i, w: P.w, h: P.h, turn: P.turn, segs, rotated: P.rotated, rules: P.rules, boxes: P.boxes, links: P.links, chars: raw.chars, dup, ocr, hidden: raw.hidden, shown: raw.shown, lang: raw.lang, opsFailed: raw.opsFailed };
}

/** A combining mark set as its own run belongs to the letter whose left edge it sits on. */
function attachMark(it, segs) {
  let best = null, score = 1e9, at = null;
  for (const g of segs) {
    if (Math.abs(it.y - g.y) > 1.1 * g.z || it.x < g.x0 - g.z || it.x > g.x1 + g.z) continue;
    for (const p of g.parts) {
      const edge = p.it.d ? p.x0 : p.x1, s = Math.abs(edge - it.x) + Math.abs(it.y - g.y) * 0.6;
      if (s < score) { score = s; best = g; at = p; }
    }
  }
  if (!best) { segs.push({ p: segs[0] ? segs[0].p : 0, x0: it.x, x1: it.x + it.w, y: it.y, z: it.z, parts: [{ it, s: it.s, k: 0, x0: it.x, x1: it.x + it.w, sp: false }], n: it.c, sp: false }); return; }
  at.s = (at.s + it.s).normalize('NFC'); (at.more ||= []).push(it); best.n += it.c;
}

/** TeX's older fonts print accents as separate glyphs: ¨ + ı is ï. */
function joinAccents(g) {
  for (let i = 1; i < g.parts.length; i++) {
    const a = g.parts[i - 1], b = g.parts[i], m = ACC_END.exec(a.s);
    if (!m || !/^\p{L}/u.test(b.s)) continue;
    const l = b.s[0], c = ((l === 'ı' ? 'i' : l === 'ȷ' ? 'j' : l) + ACCENT[m[1]]).normalize('NFC');
    if ([...c].length !== 1) continue;
    b.s = c + b.s.slice(1); a.s = a.s.slice(0, -1).trimEnd(); b.sp = false; if (/\s$/.test(a.s)) b.sp = true;
  }
}

/** Large initials that stand beside several lines. */
function takeDropCaps(items) {
  const zs = new Map(); for (const it of items) if (it.c) { const k = Math.round(it.z * 2) / 2; zs.set(k, (zs.get(k) || 0) + it.c); }
  let body = 0, top = 0; for (const [k, c] of zs) if (c > top) { top = c; body = k; }
  const caps = [];
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (!it.c || it.c > 2 || it.z < 1.7 * body || !/^["'“‘«„]?\p{Lu}$/u.test(it.s.trim())) continue;
    const x1 = it.x + it.w, beside = new Set();
    for (const o of items) if (o !== it && o.c && o.z < 0.62 * it.z && o.x + o.w > x1 && o.x - x1 < 0.7 * it.z && o.x > it.x && o.y > it.y - 0.85 * it.z && o.y <= it.y + 0.15 * it.z) beside.add(Math.round(o.y / 2));
    if (beside.size >= 2) { caps.push(it); items.splice(i, 1); }
  }
  return caps;
}
function seatDropCap(it, segs, fonts) {
  const x1 = it.x + it.w;
  const near = segs.filter(g => g.x0 - x1 < 0.7 * it.z && g.x0 > it.x && g.x1 > x1 && g.y > it.y - 0.85 * it.z && g.y <= it.y + 0.15 * it.z).sort((a, b) => a.y - b.y);
  if (!near.length) { const g = { p: segs[0] ? segs[0].p : 0, x0: it.x, x1, y: it.y, z: it.z, parts: [{ it, s: it.s.trim(), k: 0, x0: it.x, x1, sp: false }], n: it.c, sp: false }; finish(g, fonts); segs.push(g); return; }
  const first = near[0];
  first.parts.unshift({ it, s: it.s.trim(), k: 0, drop: true, x0: it.x, x1, sp: false });
  first.cap = it.s.trim(); first.n += it.c;
  for (const g of near) { g.x0 = it.x; g.besideCap = true; }
  first.text = first.cap + first.text;
}

function finish(g, fonts) {
  const by = new Map(); let rtl = 0, ltr = 0;
  for (const p of g.parts) {
    if (!p.k) by.set(Math.round(p.it.z * 10) / 10, (by.get(Math.round(p.it.z * 10) / 10) || 0) + p.it.c);
    if (RTL_CH.test(p.s)) rtl += p.it.c; else if (/[A-Za-z\u00c0-\u024f\u0370-\u052f]/.test(p.s)) ltr += p.it.c;
  }
  let top = -1; for (const [z, c] of by) if (c > top) { top = c; g.z = z; }
  g.d = rtl > ltr ? 1 : 0; g.rtl = rtl; g.ltr = ltr;
  const base = g.parts.filter(p => !p.k && p.it.c);
  if (base.length) g.y = median(base.map(p => p.it.y));
  g.top = g.y - 0.74 * g.z; g.bot = g.y + 0.22 * g.z;
  g.text = segText(g, fonts);
}

/** Order of parts as read. Right-to-left lines run from the right, with embedded left-to-right stretches kept whole. */
export function readingOrder(parts, rtl) {
  const a = [...parts].sort((p, q) => p.x0 - q.x0 || p.it.n - q.it.n);
  if (!rtl) return a;
  const out = []; let run = [];
  a.sort((p, q) => (q.x1 - p.x1) || (p.it.n - q.it.n));
  const flush = () => { if (run.length) { run.sort((p, q) => p.x0 - q.x0); out.push(...run); run = []; } };
  for (const p of a) {
    const isLtr = !RTL_CH.test(p.s) && LTR_CH.test(p.s);
    if (isLtr) run.push(p); else if (run.length && /^[\s.,:\-–/()]+$/.test(p.s) && p.it.d === 0) run.push(p); else { flush(); out.push(p); }
  }
  flush();
  return out;
}

function segText(g) {
  let s = '', prev = null;
  for (const p of readingOrder(g.parts, g.d)) { if (prev && spaceBetween(prev, p, g)) s += ' '; s += p.s; prev = p; }
  return s;
}

/** Was there a word space between two neighbouring parts? */
export function spaceBetween(a, b, g) {
  if (!g.d) return b.x0 >= a.x0 ? b.sp : a.sp;
  if (b.x0 >= a.x0) return b.sp;            // inside a left-to-right stretch
  return a.sp || a.x0 - b.x1 > 0.2 * g.z;   // `sp` was recorded left to right, so it belongs to the right-hand part
}

/** Styled tokens of a line made of one or more segments (left to right as printed). */
export function tokensOf(segs, fonts, links) {
  const toks = [], rtl = segs.reduce((n, g) => n + (g.d ? g.n : -g.n), 0) > 0;
  const order = [...segs].sort((a, b) => rtl ? b.x0 - a.x0 : a.x0 - b.x0);
  const z = lineSize(segs);
  let prev = null, prevSeg = null;
  for (const g of order) {
    for (const p of readingOrder(g.parts, rtl)) {
      if (!p.s) continue;
      const f = fonts.get(p.it.f) || {};

      let fl = (f.b ? F.B : 0) | (f.i ? F.I : 0) | (f.sc ? F.SC : 0) | (f.mono ? F.MONO : 0) | (f.math ? F.MATH : 0);
      if (/^Lin(Lib|Bio|ux)|^Libertinus/.test(f.name || '') && /\p{L}[RK](?=\p{Ll}|\b)/u.test(p.s) && /\p{Ll}/u.test(p.s)) fl |= F.SC;   // Libertine's small capitals betray themselves
      if (p.k === 1) fl |= F.SUP; else if (p.k === 2) fl |= F.SUB;
      else if (p.it.z < 0.88 * z && p.it.z > 0.62 * z && /^[^\p{Ll}]*\p{Lu}[^\p{Ll}]*$/u.test(p.s) && order.length < 4) fl |= F.ASC;   // small capitals imitated by shrinking
      const sp = prev ? (g !== prevSeg ? true : spaceBetween(prev, p, g)) : false;
      const u = links && links.length ? linkAt(links, p) : null;
      const last = toks.at(-1);
      if (last && last.f === fl && last.u === u && !p.k && !last.drop) { last.s += (sp ? ' ' : '') + p.s; last.x1 = Math.max(last.x1, p.x1); last.x0 = Math.min(last.x0, p.x0); last.its.push(p.it); }
      else toks.push({ s: p.s, f: fl, sp, x0: p.x0, x1: p.x1, z: p.it.z, y: p.it.y, u, drop: p.drop || false, its: [p.it] });
      prev = p; prevSeg = g;
    }
  }
  // some small-capital fonts report capitals for a few of their small letters: "ModeRn"
  for (const t of toks) if (t.f & F.SC) t.s = t.s.replace(/\p{L}[\p{L}\p{M}]+/gu, w => /\p{Ll}/u.test(w) && /.\p{Lu}/u.test(w) && !/^(Mc|Mac|O|D)\p{Lu}\p{Ll}+$/u.test(w) ? w[0] + w.slice(1).toLowerCase() : w);
  return { toks, rtl };
}

const linkAt = (links, p) => {
  const cx = (p.x0 + p.x1) / 2, cy = p.it.y - 0.3 * p.it.z;
  for (const l of links) if (cx >= l.b[0] - 1 && cx <= l.b[2] + 1 && cy >= l.b[1] - 2 && cy <= l.b[3] + 2) return l.u;
  return null;
};

export function lineSize(segs) {
  const m = new Map();
  for (const g of segs) for (const p of g.parts) if (!p.k) { const k = Math.round(p.it.z * 10) / 10; m.set(k, (m.get(k) || 0) + p.it.c); }
  let best = 0, n = -1; for (const [k, c] of m) if (c > n || (c === n && k > best)) { best = k; n = c; }
  return best || segs[0].z;
}
