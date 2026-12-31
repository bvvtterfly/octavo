/* Paras -> the book model: inline HTML, linked notes, heading levels, contents, page marks, source boxes. */
import { union } from './geometry.js';
import { F } from './lines.js';
import { hyphenJoin } from './words.js';
import { MARKER } from './compose.js';

export const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = s => esc(s).replace(/"/g, '&quot;');
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const REF = /^(\d{1,3}|[*∗†‡§¶‖#]{1,3}|[a-z])$/;

/** Text runs of a para. A run is { s, f, u } text, { ref } note mark, { pg } page start, or { ln } verse line start. */
function runsOf(p, ctx) {
  const runs = [], verse = p.kind === 'verse', pre = p.kind === 'pre', base = verse ? Math.min(...p.lines.map(l => l.in)) : 0;
  let page = p.startsPage ? -1 : p.lines[0].p, after = null;
  const lastText = () => { for (let i = runs.length - 1; i >= 0; i--) if (runs[i].s !== undefined) return runs[i]; return null; };
  const all = () => runs.map(r => r.s !== undefined ? (r.sp ? ' ' : '') + r.s : '').join('');
  p.lines.forEach((l, i) => {
    let glue = i === 0, tail = null;
    const newPage = l.p !== page && (page = l.p, true);
    if (i > 0 && (!verse || l.turn) && !pre) {
      const t = lastText(), s = t ? t.s : '', m = /([\p{L}\p{M}\p{N}'’\u200c-]*?)([-\u00ad\u2010])$/u.exec(s), next = l.text;
      if (m && m[1] && /^[\p{L}\p{N}]/u.test(next)) {
        const head = (/[\p{L}\p{M}\p{N}'’-]*$/u.exec(all().replace(/[-\u00ad\u2010]$/, '')) || [''])[0], w = (/^[\p{L}\p{M}\p{N}'’]+/u.exec(next) || [''])[0];
        const j = hyphenJoin(head, w, ctx.vocab, m[2] === '\u00ad');
        t.s = t.s.slice(0, -1) + j; if (!j) ctx.count.hyphens++;
        glue = true; tail = w;
      } else if (/[—―/]$/.test(s) && !/\s[—―]$/.test(s) || /\S–$/.test(s) || (CJK.test(s.slice(-1)) && CJK.test(next[0]))) glue = true;
      else if (t && t.u && l.toks[0] && l.toks[0].u === t.u && /^(https?:|www\.|\S+\.\w)/.test(s) && !/\s/.test(l.toks[0].s)) glue = true;
      else if (/(https?:\/\/|www\.)\S*[/._?=&~-]$/.test(s)) glue = true;
    }
    if (newPage) { if (tail) after = { pg: l.p, tail }; else runs.push({ pg: l.p, sp: !glue && i > 0 }); }
    if (verse && !(l.turn && i)) runs.push({ ln: Math.min(8, Math.round(Math.max(0, l.in - base) / (0.95 * l.z))), first: i === 0 });
    if (pre && i > 0) runs.push({ s: '\n', f: 0, raw: true });
    let first = true, toks = l.toks;
    if (pre) { runs.push({ s: monospaced(l, p), f: 0, raw: true, its: true }); return; }
    if (i === 0 && p.marker && toks[0]) { let cut = MARKER.exec(l.text); if (cut) { toks = dropChars(toks, cut[0].length); } }
    toks.forEach((t, k) => {
      let sp = first ? !glue && (!verse || !!l.turn) : t.sp, s = t.s;
      const prev = toks[k - 1];
      if (prev && prev.drop) { const w = (/^\p{L}+/u.exec(s) || [''])[0], c = prev.s.replace(/^\P{L}+/u, ''); sp = /^[AIOÀYEÓÉaio]$/.test(c) && ctx.vocab.n(w) > ctx.vocab.n(c + w); }
      first = false;
      if (ctx.stuck.size && t.f & F.SC) { const q = lastText(), joined = !sp && q && q === runs.at(-1) && /\p{L}$/u.test(q.s); s = [...s].map((c, x, a) => ctx.stuck.has(c) && (x ? /\p{L}/u.test(a[x - 1]) : joined) ? c.toLowerCase() : c).join(''); }
      if (t.f & F.SUP) {
        const bits = s.trim().split(/\s*[,\s]\s*/).filter(Boolean);
        if (bits.length && bits.every(b => REF.test(b)) && lastText()) { bits.forEach((b, x) => { const r = { ref: b, page: l.p, y: t.y, after: x ? null : undefined }; runs.push(r); ctx.refs.push({ n: b, v: /^\d+$/.test(b) ? +b : null, p: l.p, run: r, para: p }); }); if (toks[k + 1]) toks[k + 1].spAfterRef = toks[k + 1].sp; return; }
      }
      const f = (t.f & ~F.MATH) & ~(p.kind === 'h' || p.kind === 'title' ? F.B | (p.ital > 0.9 ? F.I : 0) | (p.sc > 0.85 ? F.SC | F.ASC : 0) : 0);
      const last = runs.at(-1);
      if (last && last.s !== undefined && last.f === f && last.u === t.u && !last.raw) last.s += (sp ? ' ' : '') + s;
      else runs.push({ s, f, u: t.u, sp });
      if (after) {     // the page began inside the word just completed
        const r = runs.at(-1), at = r.s.length - s.length + after.tail.length;
        if (s.startsWith(after.tail)) { const rest = r.s.slice(at); r.s = r.s.slice(0, at); runs.push({ pg: after.pg }); if (rest) runs.push({ s: rest.replace(/^ /, ''), f, u: t.u, sp: /^ /.test(rest) }); after = null; }
      }
    });
    if (after) { runs.push({ pg: after.pg }); after = null; }
  });
  return runs;
}

function dropChars(toks, n) {
  const out = [];
  for (const t of toks) { if (n > 0) { const cut = Math.min(n, t.s.length + (t.sp ? 1 : 0)), s = t.s.slice(Math.max(0, cut - (t.sp ? 1 : 0))).replace(/^\s+/, ''); n -= cut; if (s) out.push({ ...t, s, sp: false }); } else out.push(t); }
  return out;
}

/** Listings keep their columns: positions become spaces. */
function monospaced(l, p) {
  const parts = l.segs.flatMap(g => g.parts).sort((a, b) => a.x0 - b.x0), n = parts.reduce((s, q) => s + [...q.s].length, 0), w = parts.reduce((s, q) => s + q.x1 - q.x0, 0);
  const cw = n ? w / n : l.z * 0.6, left = Math.min(...p.lines.map(x => x.x0)); let s = '';
  for (const q of parts) { const col = Math.round((q.x0 - left) / cw), len = [...s].length; s += ' '.repeat(Math.max(q.sp && len ? 1 : 0, Math.min(80, col - len))) + q.s; }
  return s;
}

const TAGS = [[F.B, 'b'], [F.I, 'i'], [F.SC, 'span class="sc"'], [F.ASC, 'span class="asc"'], [F.MONO, 'code'], [F.SUP, 'sup'], [F.SUB, 'sub']];
export function render(runs, info) {
  let h = '', o = 0, open = false; const marks = [];
  const put = s => { h += esc(s); o += s.length; };
  for (const r of runs) {
    if (r.ln !== undefined) { if (open) h += '</span>'; if (!r.first) { h += '\n'; o++; } h += `<span class="ln${r.ln ? ' i' + r.ln : ''}">`; open = true; continue; }
    if (r.pg !== undefined) { if (r.sp && !/\s$/.test(h)) { put(' '); } marks.push({ i: r.pg, o }); h += `<i class="pg" data-p="${r.pg}"></i>`; continue; }
    if (r.ref !== undefined) { if (r.id) h += `<a class="nr" data-n="${escA(r.id)}">${''}</a>`; else { h += `<sup>${esc(r.ref)}</sup>`; o += r.ref.length; } continue; }
    if (r.sp && h && !/[\s>]$/.test(h)) put(' '); else if (r.sp && o && !/\s(<[^>]*>)*$/.test(h)) put(' ');
    if (!r.s) continue;
    const on = TAGS.filter(([f]) => r.f & f).map(([, t]) => t);
    let s = r.cites ? r.cites(r.s) : null;
    if (r.u) h += `<a href="${escA(r.u)}">`;
    for (const t of on) h += `<${t}>`;
    if (s) { h += s; o += r.s.length; } else put(r.s);
    for (const t of on.reverse()) h += `</${t.split(' ')[0]}>`;
    if (r.u) h += '</a>';
  }
  if (open) h += '</span>';
  return { h, len: o, marks };
}

/** Finds a note number that was printed at normal height, as scans often have it. */
function hideAndSeek(paras, page, n, from) {
  const re = new RegExp(`(?<=[\\p{L}.,;:!?”"’')\\]»])\\s?${n.replace(/[*]/g, '\\$&')}(?=$|[\\s—–,.;:)])`, 'u');
  for (const p of paras) {
    if (!p.runs || !['p', 'quote', 'verse', 'epi', 'li', 'h', 'title', 'by', 'cap', 'cite'].includes(p.kind)) continue;
    let cur = p.lines[0].p;
    for (let i = 0; i < p.runs.length; i++) {
      const r = p.runs[i]; if (r.pg !== undefined) { cur = r.pg; continue; }
      if (r.s === undefined || cur !== page) continue;
      const m = re.exec(r.s); if (!m) continue;
      if (/^\d+$/.test(n) && /(\bp+\.|\bvol\.|\bno\.|\bch\.|\d)\s?$/i.test(r.s.slice(0, m.index))) continue;
      const ref = { ref: n, page }, rest = r.s.slice(m.index + m[0].length);
      p.runs.splice(i, 1, { ...r, s: r.s.slice(0, m.index) }, ref, { ...r, s: rest.trimStart(), sp: /^\s/.test(rest) });
      return ref;
    }
  }
  return null;
}

function linkNotes(res, ctx) {
  const notes = {}, refs = ctx.refs, loose = [];
  const add = (x, extra) => { const id = 'n' + (Object.keys(notes).length + 1); notes[id] = { n: x.n || '', ...extra }; return id; };
  for (const x of res.notes) {
    const body = noteRuns(x, ctx), id = add(x, { h: body, p: x.p, s: boxes(x.lines) });
    x.id = id;
    let ref = x.n && (refs.find(r => !r.run.id && r.n === x.n && r.p === x.p) || refs.find(r => !r.run.id && r.n === x.n && r.p === x.p - 1 && x.v !== null));
    if (ref) ref.run.id = id;
    else { const r = x.n && hideAndSeek(res.paras.filter(p => p.lines && p.lines.some(l => l.p === x.p)), x.p, x.n); if (r) r.id = id; else loose.push(x); }
  }
  // endnotes: numbered entries under a "Notes" heading, matched to the numbers in the text run by run
  const ends = []; let on = false, depth = 0;
  for (const p of res.paras) {
    if (p.kind === 'h') { if (p.notesHead) { on = true; depth = p.level; } else if (on && (p.bibHead || (p.level <= depth && !p.numeral))) on = false; continue; }
    if (!on || !p.runs) continue;
    const r0 = p.runs.find(r => r.ref !== undefined || (r.s !== undefined && r.s)), t = p.marker || (r0 && r0.ref) || (r0 && /^\s*\[?(\d{1,3})\]?[.)]?\s/.exec(r0.s || '') || [])[1];
    const v = parseInt(String(t || '').replace(/\D/g, ''), 10); if (v) { ends.push({ v, p }); p.isNote = true; }
  }
  if (ends.length) {
    const split = l => { const s = []; let prev = 1e9; for (const x of l) { if (x.v <= prev && !(x.v === prev)) s.push([]); s.at(-1).push(x); prev = x.v; } return s; };
    const own = new Set(ends.map(e => e.p)), R = split(refs.filter(r => !r.run.id && r.v !== null && !own.has(r.para))), E = split(ends);
    let e = 0;
    for (const rs of R) {
      let best = -1, score = 0;
      for (let k = e; k < Math.min(E.length, e + (R.length === E.length ? 1 : 6)); k++) { const vs = new Set(E[k].map(x => x.v)), s = rs.filter(r => vs.has(r.v)).length / rs.length - (k - e) * 0.02; if (s > score) { score = s; best = k; } }
      if (best < 0 || score < 0.5) continue;
      const by = new Map(E[best].map(x => [x.v, x])); e = E.length > 1 ? best + 1 : best;
      for (const r of rs) { const x = by.get(r.v); if (x) { x.id ||= add({ n: String(x.v) }, { para: x.p }); r.run.id = x.id; } }
    }
  }
  // a note nobody points to is still reachable: its mark goes to the end of the page it stood on
  for (const x of loose) {
    let host = null; for (const p of res.paras) if (p.runs && ['p', 'quote', 'verse', 'title', 'by', 'h', 'li', 'epi'].includes(p.kind) && p.lines.some(l => l.p === x.p)) { host = p; if (!x.n && p.kind === 'title') break; }
    if (!host) for (const p of res.paras) if (p.runs && p.lines[0].p >= x.p) { host = p; break; }
    if (!host) continue;
    const mark = { ref: x.n || '•', id: x.id, page: x.p }; notes[x.id].loose = true; if (!x.n) notes[x.id].n = '•';
    let at = host.runs.length, cur = host.lines[0].p; host.runs.forEach((r, i) => { if (r.pg !== undefined) { if (cur === x.p && r.pg !== cur) at = Math.min(at, i); cur = r.pg; } }); host.runs.splice(at, 0, mark);
  }
  return notes;
}

function noteRuns(x, ctx) {
  const parts = []; let cur = [];
  x.lines.forEach((l, i) => { const a = x.lines[i - 1]; if (a && !(a.p !== l.p) && l.x0 - x.e.L > 0.7 * l.z && a.x0 - x.e.L < 0.4 * l.z && (x.e.R - a.x1) > 2 * l.z) { parts.push(cur); cur = []; } cur.push(l); });
  parts.push(cur);
  const sub = { ...ctx, refs: [] };
  return parts.map((lines, i) => {
    const p = { kind: 'note', lines: lines.map(l => ({ ...l, in: 0 })) };
    if (i === 0 && x.n) { const t = p.lines[0].toks; if (x.sup) p.lines[0].toks = t.slice(1); else { const m = /^\s*(?:\[\d{1,3}\]|\d{1,3}|[*∗†‡§¶‖]{1,4})[.)]?\s*/.exec(p.lines[0].text); if (m) p.lines[0].toks = dropChars(t, m[0].length); } if (p.lines[0].toks[0]) p.lines[0].toks = [{ ...p.lines[0].toks[0], sp: false }, ...p.lines[0].toks.slice(1)]; }
    p.lines[0].p = p.lines[0].p;
    const runs = runsOf({ ...p, startsPage: false }, sub).filter(r => r.pg === undefined);
    return render(runs).h.trim();
  }).filter(Boolean).join('<br>');
}

/** Source rectangles, one per page and column: flat [page, x0, y0, x1, y1, ...]. */
export function boxes(lines) {
  const out = []; let cur = null, key = null;
  for (const l of lines) {
    const k = l.p + ':' + (l.flow ?? ''), near = cur && k === key && l.b[1] >= cur.b[1] - 4;
    if (near) cur.b = union(cur.b, l.b); else { cur = { p: l.p, b: l.b.slice() }; out.push(cur); key = k; }
  }
  return out.flatMap(c => [c.p, ...c.b.map(v => Math.round(v))]);
}

function headingLevels(paras, st) {
  const hs = paras.filter(p => p.kind === 'h');
  const depth = t => { const m = /^(\d+(?:\.\d+)*)/.exec(t); return m ? m[1].split('.').length : 0; };
  const outlined = hs.filter(p => p.outline).length >= 0.5 * hs.length && hs.length > 1;
  const face = p => [Math.round(p.z * 2) / 2, p.bold > 0.85, p.ital > 0.9, !!p.numeral, p.lines[0].toks[0].its[0].f].join('|'), sc = new Set(hs.filter(p => p.sc > 0.85).map(face));
  hs.forEach(p => { if (sc.has(face(p))) p.sc = 1; });      // a small-capital heading without tell-tale letters
  const sig = p => [Math.round(p.z * 2) / 2, p.caps > 0.9 ? 2 : p.sc > 0.85 ? 1 : 0, p.bold > 0.85 ? 1 : 0, p.ital > 0.9 ? 1 : 0, p.numeral ? 1 : 0].join('|');
  const rank = s => { const [z, c, b, i, n] = s.split('|').map(Number); return z * 10 + b * 4 + c * 2.5 - i * 2 - n * 1.5; };
  const sigs = [...new Set(hs.map(sig))].sort((a, b) => rank(b) - rank(a));
  const lev = new Map(); let l = 0, prev = null;
  for (const s of sigs) { if (prev === null || Math.abs(rank(prev) - rank(s)) > 1.2) l++; lev.set(s, Math.min(5, l)); prev = s; }
  for (const p of hs) {
    const r = /^H([1-6])$/.exec(p.role || '');
    p.level = r ? +r[1] : p.outline && outlined ? p.outline.level + 1 : lev.get(sig(p));
  }
  // numbered sections know their own depth
  const num = hs.filter(p => depth(p.text) > 0 && !p.numeral && !/^H/.test(p.role || '') && !(p.outline && outlined));
  if (num.length >= 3) { const top = Math.min(...num.filter(p => depth(p.text) === 1).map(p => p.level).concat(9)); if (top < 9) for (const p of num) p.level = Math.min(5, top + depth(p.text) - 1); for (const p of hs) if (!num.includes(p) && p.numeral !== true && top < 9 && sig(p) === sig(num.find(q => depth(q.text) === 1) || num[0])) p.level = top; }
  // no gaps, and levels start at 1
  const used = [...new Set(hs.map(p => p.level))].sort((a, b) => a - b); hs.forEach(p => { p.level = used.indexOf(p.level) + 1; });
}

/** Names, places, dates and addresses rather than running prose. */
const nameish = t => { const w = t.match(/\p{L}{3,}/gu) || []; return /@|\b(universit|institut|department|faculty|college|school|press|by|von|par|por)\b/i.test(t) && t.length < 260 || (t.length < 260 && w.length < 40 && w.filter(x => /^\p{Lu}|^[\u0590-\u08ff]/u.test(x)).length >= 0.6 * w.length); };
const NUMBERED_HEAD = /^(\d+(\.\d+)*|[IVX]+)[.)]?\s+\p{Lu}/u;
function titlePage(paras, st, pages) {
  const firsts = paras.filter(p => !p.fig).slice(0, 30), p0 = firsts.length ? firsts[0].page : 0;
  let best = null;
  for (const p of firsts) {
    if (p.page > p0 + 1) break;
    if (['p', 'quote'].includes(p.kind) && p.n > 260) break;
    if (/^\W*(contents|table of contents|abstract|فهرست( مطالب)?)\W*$/i.test(p.text)) continue;
    if ((p.kind === 'h' || p.ctr) && p.z >= 1.22 * st.z && p.n > 2 && !p.numeral && (!best || p.z > best.z * 1.05)) best = p;
  }
  if (!best || /^(contents|abstract|preface|introduction|chapter|فهرست)/i.test(best.text)) return null;
  const twins = paras.filter(p => p.kind === 'h' && Math.abs(p.z - best.z) < 0.3 && p !== best && p.page > best.page).length;
  if (twins && best.f.lines.filter(l => !l.fig).length > 6 && best.page === p0 && twins >= 1 && !(best.z > 1.05 * Math.max(...paras.filter(p => p.kind === 'h' && p !== best).map(p => p.z)))) return null;
  best.kind = 'title';
  const i = paras.indexOf(best), look = p => [Math.round(p.z), p.bold > 0.85, p.sc > 0.85, p.caps > 0.9, p.ital > 0.9].join();
  const styles = new Set(paras.filter(p => p.kind === 'h' && p.page > best.page).map(look));
  for (let j = i + 1; j < paras.length && j < i + 24; j++) {      // authors, affiliations, dates: whatever stands between the title and the text
    const p = paras[j]; if (p.fig) continue;
    if (p.page !== best.page || p.kind === 'title' || p.kind === 'hr' || p.kind === 'toc' || p.n > 700) break;
    if (/^\W*(abstract|contents|introduction|summary|keywords|zusammenfassung|résumé|resumen|چکیده|مقدمه|دیباچه|پیشگفتار)\b/i.test(p.text + ' ')) break;
    if (p.kind === 'h' && (styles.has(look(p)) || NUMBERED_HEAD.test(p.text))) break;
    if (['p', 'quote'].includes(p.kind) && !p.ctr && (p.lines.length > 3 || (p.f !== best.f && p.f.col))) break;
    if (!p.ctr && !nameish(p.text)) break;
    p.kind = 'by';
  }
  for (let j = i - 1; j >= 0; j--) if (paras[j].kind === 'h' && paras[j].page === best.page) paras[j].kind = 'by';
  return best;
}

export function toBook(res, pages, st, vocab, info) {
  const ctx = { vocab, refs: [], count: { hyphens: 0 }, stuck: info.stuck || new Set() }, paras = res.paras.filter(p => p.fig || (p.lines && p.lines.length));
  paras.forEach(p => p.lines && p.lines.forEach(l => { l.flow = l.flow ?? (p.f.p.i + '.' + p.f.p.flows.indexOf(p.f)); }));
  for (let i = 0; i < paras.length; i++) {        // a run of large centred lines is a title page or a notice, not a run of headings
    let j = i; const like = p => p && p.kind === 'h' && p.hs < 8 && !p.numeral && p.page === paras[i].page && Math.abs(p.z - paras[i].z) < 0.3; if (!like(paras[i])) continue;
    while (like(paras[j + 1])) j++; if (j - i >= 2 && paras.slice(i, j + 1).reduce((n, p) => n + p.n, 0) > 110) for (let k = i; k <= j; k++) { paras[k].kind = 'p'; if (paras[k].ctr) paras[k].align = 'center'; } i = j;
  }
  const title = titlePage(paras, st, pages);
  headingLevels(paras, st);
  // every printed page starts at some para
  const seen = new Set();
  for (const p of paras) { const first = p.fig ? p.page : p.lines[0].p; if (!seen.has(first)) { p.startsPage = true; seen.add(first); } if (!p.fig) p.lines.forEach(l => seen.add(l.p)); }
  for (const p of paras) if (!p.fig) p.runs = runsOf(p, ctx);
  const notes = linkNotes({ paras, notes: res.notes }, ctx);

  // printed contents: depth from indentation
  for (let i = 0; i < paras.length; i++) if (paras[i].kind === 'toc') { let j = i; while (j + 1 < paras.length && paras[j + 1].kind === 'toc') j++; const ins = [...new Set(paras.slice(i, j + 1).map(p => Math.round(p.minIn / (0.8 * st.z))))].sort((a, b) => a - b); for (; i <= j; i++) paras[i].depth = Math.min(4, ins.indexOf(Math.round(paras[i].minIn / (0.8 * st.z)))); }

  // blank lines between paragraphs that mean a new section
  const list = []; const em = st.z;
  paras.forEach((p, i) => {
    const a = paras[i - 1];
    if (a && !a.fig && !p.fig && a.kind === 'p' && p.kind === 'p' && a.lastFlow === p.f && p.gapB && p.sB > Math.max(1.9, (res.doc.gap / st.pitch || 0) + 0.7) && !p.ctr && !a.ctr) list.push({ kind: 'hr', blank: true, page: p.page });
    list.push(p);
  });
  list.forEach((p, i) => { p.i = i; });
  const bibs = new Map(); for (const p of list) if (p.kind === 'bib') { const m = /^\[(\d{1,3})\]/.exec(p.text); if (m) bibs.set(m[1], p.i); }

  const blocks = [], book = { blocks, toc: [], notes, pages: pages.map(p => ({ n: info.labels[p.i], b: null, o: 0 })) };
  const markPage = (i, b, o) => { const g = book.pages[i]; if (g && g.b === null) { g.b = b; g.o = o; } };
  for (const p of list) {
    const b = { k: p.kind || p.fig, h: '' };
    if (p.fig) {
      b.k = 'fig'; b.t = p.fig.fig; b.c = [p.page, ...p.fig.b.map(v => Math.round(v * 10) / 10)]; b.s = [p.page, ...p.fig.b.map(v => Math.round(v))];
      const alt = figText(p.fig); if (alt) b.alt = alt; if (p.startsPage) { b.pg = p.page; markPage(p.page, p.i, 0); }
    } else if (p.blank) { b.k = 'hr'; }
    else {
      if (bibs.size && p.kind !== 'bib') p.runs.forEach(r => { if (r.s && /\[\d/.test(r.s)) r.cites = s => esc(s).replace(/\[(\d{1,3}(?:\s?[,;–-]\s?\d{1,3})*)\]/g, (m, l) => '[' + l.replace(/\d{1,3}/g, d => bibs.has(d) ? `<a class="cr" data-b="${bibs.get(d)}">${d}</a>` : d) + ']'); });
      const r = render(p.runs); b.h = r.h; for (const m of r.marks) markPage(m.i, p.i, m.o);
      if (p.kind === 'hr') { b.sym = p.sym; b.h = r.marks.map(m => `<i class="pg" data-p="${m.i}"></i>`).join(''); }
      if (p.kind === 'h') { b.l = p.level; if (p.numeral) b.num = 1; }
      if (p.kind === 'li') { b.m = p.marker; b.l = p.depth || 0; }
      if (p.kind === 'toc') { b.l = p.depth || 0; const t = /^(.*?)[\s.·…]*\s([\divxlc]+)$/i.exec(p.text); if (t) b.h = r.h.replace(/(?:\s?[.·…]){3,}\s*(?=[\divxlc]*(<[^>]*>)*$)/i, ' ').replace(/\s+([\divxlc]+)((?:<[^>]*>)*)$/i, ' <span class="tp">$1</span>$2'); }
      if (p.epi && p.kind === 'verse') b.epi = 1;
      if (p.align) b.a = p.align; if (p.kind === 'verse' && p.ctr) b.a = 'center';
      const rt = p.lines.reduce((n, l) => n + (l.rtl ? 1 : -1), 0) > 0; if (rt !== info.rtl) b.d = rt ? 'rtl' : 'ltr';
      b.s = boxes(p.lines);
    }
    blocks.push(b);
  }
  // pages without text of their own begin where the next one does
  for (let i = book.pages.length - 1; i >= 0; i--) { const g = book.pages[i]; if (g.b === null) { const n = book.pages[i + 1]; g.b = n ? n.b : Math.max(0, blocks.length - 1); g.o = n ? n.o : 0; g.empty = 1; } }
  for (const id in notes) { const n = notes[id]; if (n.para) { n.b = n.para.i; n.h = blocks[n.para.i].h.replace(/<i class="pg"[^>]*><\/i>/g, '').replace(/^(\s*<[^>]+>)*\s*\[?\d{1,3}\]?[.)]?\s*/, (m, t) => t || ''); delete n.para; } }
  book.toc = contents(list, info, book);
  book.title = title ? blocks[title.i].h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim() : null;
  const by = list.find(p => p.kind === 'by' && /^(by\s+)?(\p{Lu}[\p{L}.'’-]+\s+){1,3}\p{Lu}[\p{L}'’-]+$/u.test(p.text)); book.byline = by ? by.text.replace(/^by\s+/i, '') : null;
  return { book, ctx, list };
}

const figText = f => {
  const rows = []; for (const g of [...f.segs].sort((a, b) => a.y - b.y || a.x0 - b.x0)) { const r = rows.at(-1); if (r && Math.abs(r.y - g.y) < 0.35 * g.z) r.t.push(g); else rows.push({ y: g.y, t: [g] }); }
  return rows.map(r => r.t.sort((a, b) => a.x0 - b.x0).map(g => g.text).join('\t')).join('\n').slice(0, 6000);
};

function contents(list, info, book) {
  const plain = i => book.blocks[i].h.replace(/<sup>.*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const o = (info.outline || []).filter(x => x.page !== undefined);
  if (o.length >= 2) return o.map(x => {
    let p = list.find(q => q.outline === x); if (!p) { const c = list.filter(q => !q.blank && q.page === x.page && q.kind !== 'by'); p = c.find(q => x.y !== undefined && q.lines && q.lines.length && q.lines[0].y >= x.y - 6) || null; }
    if (p) return { t: x.title, l: x.level + 1, b: p.i, o: 0 };
    const g = book.pages[x.page]; return { t: x.title, l: x.level + 1, b: g ? g.b : 0, o: g ? g.o : 0 };
  });
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i]; if (p.kind !== 'h') continue;
    let t = plain(i), n = list[i + 1];
    if ((p.numeral || /^(chapter|book|part|section|act|canto|letter|lecture|essay|appendix|kapitel|chapitre|فصل|باب|بخش)\b/i.test(t)) && t.length < 24 && n && n.kind === 'h' && !n.numeral && n.page === p.page) { t += (/[.:]$/.test(t) ? ' ' : '. ') + plain(i + 1); book.blocks[i + 1].sub = 1; out.push({ t, l: Math.min(p.level, n.level), b: i, o: 0 }); i++; continue; }
    out.push({ t, l: p.level, b: i, o: 0 });
  }
  return out;
}
