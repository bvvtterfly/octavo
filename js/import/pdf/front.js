/* The first and last pages of a book: notices added by whoever made the file, the title page, the dedication. */
import { DIVISION, divisionOf } from '../divisions.js';
import { area } from './geometry.js';

/* ---------- what does not belong to the book ---------- */
const ADDRESS = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|info|ru|to|cc|me|io|co|biz|xyz|site|club)\b/i;
const MAKER = /\b(?:more|free) e-?books?\b|\b(?:this|the) (?:pdf|e-?book|file|document)(?: file| version)? (?:was|is|has been) (?:created|made|produced|scanned|converted|compiled|prepared|provided|uploaded|downloaded)|\bnot for (?:sale|resale)\b|\bno (?:money|profit)\b|\b(?:scanned|proofed|proofread|converted|digiti[sz]ed|ocr'?e?d|uploaded|ripped)(?: (?:and|&) \w+)? by\b|\bdownloaded from\b|\be-?book (?:created|made|converted|produced|by)\b/i;
const RIGHTS = /©|\bcopyright\b|\ball rights reserved\b|\bisbn\b|\bfirst published\b|\blibrary of congress\b|\bproject gutenberg\b|\bcreative commons\b|\blicen[cs]ed?\b/i;
const BARE = /^\W*(?:https?:\/\/|www\.)\S+\W*$/i;

/** Advertisements and notices of the file's maker on the outer pages are set aside and listed with everything else that was. */
export function makersNotes(pages, aside) {
  const N = pages.length; if (N < 3) return;
  pages.forEach((p, i) => {
    if ((i > 3 && i < N - 3) || !p.segs.length) return;
    const text = p.segs.map(g => g.text).join(' '), n = p.segs.reduce((a, g) => a + g.n, 0); if (RIGHTS.test(text)) return;
    const plate = p.boxes.some(b => b.kind !== 'rect' && area(b.b) > 0.8 * p.w * p.h), whole = n < 600 && ADDRESS.test(text) && (MAKER.test(text) || (plate && n < 60));
    const out = whole ? p.segs : p.segs.filter(g => g.n < 110 && (MAKER.test(g.text) && (ADDRESS.test(g.text) || /\bby\b/.test(g.text))) && !p.segs.some(o => o !== g && Math.abs(o.y - g.y) < 1.7 * g.z && !MAKER.test(o.text) && o.n > 20));
    if (!out.length) return;
    for (const g of [...out].sort((a, b) => a.y - b.y || a.x0 - b.x0)) { aside.push({ p: i, s: g.text, why: 'maker', n: g.n }); p.chars -= g.n; } p.segs = p.segs.filter(g => !out.includes(g)); if (plate && !p.segs.length) p.bare = true;
  });
}

/* ---------- the title page ---------- */
const words = s => (s || '').toLowerCase().normalize('NFKD').replace(/[\p{M}'’]/gu, '').match(/[\p{L}\p{N}]+/gu) || [];
const inside = (a, b) => a.length > 0 && b.some((_, i) => a.every((w, j) => b[i + j] === w));
const STAMP = /^\W*(?:not for (?:re)?sale|(?:uncorrected |bound |page )?(?:proofs?|galleys?)|advance(?:d)? (?:\w+ )?(?:copy|edition)|review copy|draft|confidential|preprint|accepted manuscript|untitled(?:[\s-]?\d+)?|microsoft word\b.*|.*\.(?:docx?|rtf|indd|qxd|pdf|tex|dvi|pmd?))\W*$/i;
/** A name that stands in the place of a title but is none. */
export const noTitle = t => !t || STAMP.test(t) || BARE.test(t) || (ADDRESS.test(t) && t.length < 60);

/** Names, places, dates and addresses rather than running prose. */
const nameish = t => { const w = t.match(/\p{L}{3,}/gu) || []; return /@|\b(universit|institut|department|faculty|college|school|press|by|von|par|por)\b/i.test(t) && t.length < 260 || (t.length < 260 && w.length < 40 && w.filter(x => /^\p{Lu}|^[\u0590-\u08ff]/u.test(x)).length >= 0.6 * w.length); };
const NUMBERED_HEAD = /^(\d+(\.\d+)*|[IVX]+)[.)]?\s+\p{Lu}/u;
const PERSON = /^(?:by\s+)?(?:\p{Lu}[\p{L}.'’-]*\s+){1,3}\p{Lu}[\p{L}'’-]+$/u;
const NO_NAME = /\b(?:the|of|and|in|to|how|for|with|from|at|on|or|is|are|was|my|our|your|his|her|its|this|that|all|new|novel|book|edition|press|volume|stories|tales|poems|essays|culture|university|college|publish\w*|an?\s)\b/i;
/** The name of a person, in capitals or not. */
const person = t => PERSON.test(t) && !NO_NAME.test(t.replace(/^by\s+/i, ''));
const BY = /^(?:an?\s[\w\s-]{3,30}\s)?by\s+/i, signature = t => person(t.trim().replace(BY, ''));
const GIVEN_TO = /^(?:to|for|in (?:loving )?memory|in memoriam|dedicated to|für|dem|der|den|pour|à|a|para|per|ai|alla?|aan|til|посвящается|به|تقدیم|إلى)(?![\p{L}])/iu;

const GENRE = /\bby\b|^an? (?:[\w-]+ )?(?:novel|novella|tale|story|romance|memoir|play|comedy|tragedy|farce|history|biography|study|life|poem|collection|book|guide|reader|introduction|companion|mystery|thriller|translation|report|survey|essay)\b/i;
const FORMAL = /\b(?:degrees?|faculty|universit\w*|submitted|requirements?|department|partial|information|orders?|use)\b/i;

/** Cuts a paragraph in two before line k. */
function cut(paras, p, k) {
  const at = paras.indexOf(p), part = ls => { const text = ls.map(l => l.text).join(' '); return { ...p, lines: ls, text, n: ls.reduce((a, l) => a + l.n, 0) }; }, a = part(p.lines.slice(0, k)), b = part(p.lines.slice(k));
  a.gapA = b.gapB = b.lines[0].gap; a.sA = b.sB = 1; paras.splice(at, 1, a, b); return [a, b];
}

/** Finds the title, by its size or because the file is named after it, and what stands around it. Returns the title's paragraph. */
export function titlePage(paras, st, info = {}) {
  const known = [words((info.name || '').replace(/\.\w{2,5}$/, '')), noTitle(info.title) ? [] : words(info.title)], author = words(info.author);
  const named = t => { const w = words(t); return (w.length > 1 ? w.join('').length > 5 : w.length && w[0].length > 4) && !/^\d+$/.test(w.join('')) && known.some(k => inside(w, k)); }, writer = t => { const w = words(t.replace(/^by\s+/i, '')); return w.length > 1 && w.length < 5 && ([...known[0].keys()].some(i => w.every(x => known[0].slice(i, i + w.length).includes(x))) || w.every(x => author.includes(x))); };
  const first = paras.findIndex(p => p.kind === 'h' && divisionOf(p.text)), end = first < 0 ? Infinity : paras[first].page, front = () => paras.slice(0, 60).filter(p => !p.fig && p.page <= Math.min(12, end) && (first < 0 || p.page < end || !DIVISION.test(p.text)));
  const again = (t, p) => { const w = words(t).join(' ') + ' '; return w.length > 3 && paras.slice(0, 60).some(q => !q.fig && q.page !== p.page && q.page <= 12 && q.n < 160 && (words(q.text).join(' ') + ' ').startsWith(w)); };
  for (const p of front()) if (p.lines.length > 1 && p.lines.length < 6 && p.n < 160) for (let k = 1; k < p.lines.length; k++) { const a = p.lines.slice(0, k).map(l => l.text).join(' '), b = p.lines.slice(k).map(l => l.text).join(' '); if ((named(a) && (writer(b) || /^by\b/i.test(b))) || (writer(a) && named(b) && !named(a)) || (signature(b) && again(a, p))) { cut(paras, p, k); break; } }

  const firsts = front(), p0 = firsts.length ? firsts[0].page : 0, load = pg => firsts.filter(p => p.page === pg).reduce((n, p) => n + p.n, 0); let best = null;
  for (const p of firsts) {
    if (p.page > p0 + 1) break;
    if (['p', 'quote'].includes(p.kind) && p.n > 260) break;
    if (/^\W*(contents|table of contents|abstract|فهرست( مطالب)?)\W*$/i.test(p.text) || noTitle(p.text)) continue;
    if ((p.kind === 'h' || p.ctr) && p.z >= 1.22 * st.z && p.n > 2 && !p.numeral && (!best || p.z > best.z * 1.05)) best = p;
  }
  // a title no larger than the text gives itself away by the name of the file
  const hits = firsts.filter(p => p.n < 140 && (p.kind === 'h' || p.ctr || p.kind === 'epi') && named(p.text) && !(author.length > 1 && writer(p.text) && words(p.text).every(w => author.includes(w))) && !(PERSON.test(p.text) && /\bby\W*$/i.test((firsts[firsts.indexOf(p) - 1] || {}).text || '')));
  if (hits.length) { const h = hits.sort((a, b) => (b.z - a.z > 0.05 * st.z ? 1 : a.z - b.z > 0.05 * st.z ? -1 : 0) || load(a.page) - load(b.page) || a.page - b.page || words(b.text).length - words(a.text).length)[0]; if (words(h.text).length > 1 || load(h.page) < 200) best = h; }
  // neither large nor known by name: the author stands next to it, on a page with little else, or both stand there a second time
  if (!best) {
    const near = (p, d) => { const q = paras[paras.indexOf(p) + d]; return q && !q.fig && q.page === p.page && q.n < 90 ? q.text.trim() : ''; }, letter = t => (t.match(/\p{L}/gu) || []).length;
    const l = firsts.filter(p => p.n > 2 && p.n < 120 && letter(p.text) > 0.7 * p.n && (p.kind === 'h' || p.ctr || p.kind === 'epi' || p.lines.length === 1) && !noTitle(p.text) && !divisionOf(p.text) && !/[.;:,]\W*$/.test(p.text) && ((BY.test(near(p, 1)) && signature(near(p, 1))) || (/\bby$/i.test(near(p, 1)) && person(near(p, 2))) || (!person(p.text) && (person(near(p, 1)) || (person(near(p, -1)) && load(p.page) < 120)))) && (load(p.page) < 220 || again(p.text, p)));
    if (paras.length && paras.at(-1).page > p0 + 2) best = l.sort((a, b) => load(a.page) - load(b.page) || a.page - b.page)[0] || null;
  }
  const sure = best && hits.includes(best);
  if (!best || (!sure && /^(contents|abstract|preface|introduction|chapter|فهرست)/i.test(best.text))) return null;
  if (!sure) {
    const twins = paras.filter(p => p.kind === 'h' && Math.abs(p.z - best.z) < 0.3 && p !== best && p.page > best.page).length;
    if (twins && best.f.lines.filter(l => !l.fig).length > 6 && best.page === p0 && !(best.z > 1.05 * Math.max(...paras.filter(p => p.kind === 'h' && p !== best).map(p => p.z)))) return null;
  }
  // a half-title comes first; where the same words stand again with the author's name below them is the title page
  const same = words(best.text).join(' '), signed = p => firsts.some(q => q !== p && q.page === p.page && (signature(q.text) || /^by\b/i.test(q.text)) && words(q.text).join(' ') !== same);
  const other = firsts.find(p => p.page > best.page && (p.kind === 'h' || p.ctr) && words(p.text).join(' ') === same && signed(p)); if (other && (!signed(best) || load(other.page) < 0.4 * load(best.page))) best = other;
  best.kind = 'title'; const bare = paras.some(p => p.page > best.page) && paras.every(p => p.page !== best.page || p === best || (!p.fig && (p.kind === 'h' || p.ctr || p.n < 120)));
  const i = paras.indexOf(best), look = p => [Math.round(p.z), p.bold > 0.85, p.sc > 0.85, p.caps > 0.9, p.ital > 0.9].join();
  const styles = new Set(sure ? [] : paras.filter(p => p.kind === 'h' && p.page > best.page).map(look));
  for (let j = i + 1; j < paras.length && j < i + 24; j++) {      // authors, affiliations, dates: whatever stands between the title and the text
    const p = paras[j]; if (p.fig) continue;
    if (p.page !== best.page || p.kind === 'title' || p.kind === 'hr' || p.kind === 'toc' || p.n > 700) break;
    if (/^\W*(abstract|contents|introduction|summary|keywords|zusammenfassung|résumé|resumen|چکیده|مقدمه|دیباچه|پیشگفتار)\b/i.test(p.text + ' ')) break;
    if (p.kind === 'h' && ((!bare && styles.has(look(p))) || NUMBERED_HEAD.test(p.text) || divisionOf(p.text))) break;
    if (['p', 'quote'].includes(p.kind) && !p.ctr && (p.lines.length > 3 || (p.f !== best.f && p.f.col))) break;
    if (!p.ctr && !nameish(p.text)) break;
    p.kind = 'by';
  }
  for (let j = i - 1; j >= 0; j--) if (paras[j].kind === 'h' && paras[j].page === best.page) paras[j].kind = 'by';
  // the title once more, on a half-title or above the blurb
  for (const p of firsts) if (p !== best && p.page !== best.page && words(p.text).join(' ') === same) { p.kind = 'by'; p.half = true; const n = paras[paras.indexOf(p) + 1]; if (n && !n.fig && n.page === p.page && n.n < 80 && (writer(n.text) || person(n.text))) n.kind = 'by'; }
  return best;
}

/** Who wrote it, as the title page says. */
export function author(list, title) {
  const by = list.filter(p => p.kind === 'by' && !p.half), after = by.find((p, i) => i && /\bby\W*$/i.test(by[i - 1].text) && PERSON.test(p.text)), p = after || by.find(q => signature(q.text) && !(title && words(q.text).join(' ') === words(title.text).join(' ')));
  const t = p && p.text.trim().replace(BY, ''); return t ? (/\p{Ll}/u.test(t) ? t : t.toLowerCase().replace(/(^|[\s.'’-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase())) : null;
}

/** A dedication, or the place and time of the story, stands by itself and looks that way. */
export function apart(paras, st) {
  const first = paras.findIndex(p => p.kind === 'h' && divisionOf(p.text)); const last = first < 0 ? 12 : paras[first].page; if (last > 30) return;
  paras.forEach((p, i) => {
    if (p.fig || p.page > last || (first >= 0 && i > first) || !['h', 'p', 'by', 'quote'].includes(p.kind) || p.numeral || p.outline || p.lines.length > 5 || p.n > 220 || p.bold > 0.6 || p.z > 1.25 * st.z) return;
    const load = paras.reduce((n, q) => n + (!q.fig && q.page === p.page ? q.n : 0), 0), alone = (p.sB ?? 9) > 1.8 && (p.sA ?? 9) > 1.8;
    const set = p.ital > 0.8 || p.ctr || p.right, given = GIVEN_TO.test(p.text) && !ADDRESS.test(p.text) && !FORMAL.test(p.text) && !GENRE.test(p.text) && p.n < (set ? 160 : 70) && (set || (load < 260 && !/[.;:]\s/.test(p.text))) && alone;
    const scene = first >= 0 && i === first - 1 && p.page === last && p.n < 80 && p.lines.length < 3 && (p.sA ?? 0) > 2 && (!paras[i - 1] || paras[i - 1].fig || paras[i - 1].page < p.page);
    if (given || scene) { p.kind = 'epi'; p.align = 'center'; p.far = true; }
  });
}
