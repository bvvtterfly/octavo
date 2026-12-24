/* Plain text: finds the encoding, undoes hard line breaks without touching verse, and recognises headings, quotations,
 * lists, notes and the conventions of Project Gutenberg files. */
import { I, B, render, textOf } from './inline.js';
import { finish } from './finish.js';
import { hyphenJoin, Vocabulary } from './pdf/words.js';
import { isRtl } from './markup.js';
import { solid } from './walk.js';
import { tally } from './epub.js';

const COMMON = {
  'windows-1252': /[éèêëàâäáãåçñóòôöõíìîïúùûüßæøœÉÈÀÁÄÅÇÑÓÖÜØÆŒ’‘“”–—…«»]/g, 'windows-1250': /[ąćęłńśźżĄĆĘŁŃŚŹŻščřžýěůťďňáéíóúőűăâîșțŠČŘŽ’„”–—]/g, 'windows-1251': /[оеаинтсрвлкмдпуяыьгзбчйОЕАИНТСРВ—«»]/g,
  'windows-1253': /[αοιετσνηυρπκλςάόίέήύώΑΟΙΕΤ’«»]/g, 'windows-1255': /[יוהלאמרתבשנכםחדקעןטגזפץסצ–”]/g, 'windows-1256': /[اليمونرتبهدسفقعكگپچژحجخشزضصطظذثئءآةًٌٍَُِّْ،؛؟\u200c]/g,
  'shift_jis': /[\u3040-\u30ff\u4e00-\u9fff、。「」]/g, 'gb18030': /[\u4e00-\u9fff，。“”、]/g, 'euc-kr': /[\uac00-\ud7a3]/g, 'big5': /[\u4e00-\u9fff，。「」]/g,
};
/** Returns { text, encoding, guessed }. */
export function decodeText(b) {
  const dec = (e, x = b, o) => new TextDecoder(e, o).decode(x);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: dec('utf-8'), encoding: 'UTF-8' }; if (b[0] === 0xff && b[1] === 0xfe) return { text: dec('utf-16le'), encoding: 'UTF-16' }; if (b[0] === 0xfe && b[1] === 0xff) return { text: dec('utf-16be'), encoding: 'UTF-16' };
  const s = b.subarray(0, 40000); let z0 = 0, z1 = 0; for (let i = 0; i < s.length; i++) if (s[i] === 0) { if (i % 2) z1++; else z0++; } if (z1 > 0.15 * s.length) return { text: dec('utf-16le'), encoding: 'UTF-16' }; if (z0 > 0.15 * s.length) return { text: dec('utf-16be'), encoding: 'UTF-16' };
  try { return { text: dec('utf-8', b, { fatal: true }), encoding: 'UTF-8' }; } catch { /* an older encoding */ }
  let best = 'windows-1252', top = -1; const high = []; for (const c of s) if (c > 127) high.push(c); const dense = high.length / s.length;
  for (const e in COMMON) {
    if (/jis|gb|kr|big5/.test(e) && dense < 0.3) continue; if (/125[13456]/.test(e) && dense < 0.12 && e !== 'windows-1256') continue; let t; try { t = dec(e, s); } catch { continue; }
    const odd = [...t].filter(c => c.charCodeAt(0) > 127), hit = (t.match(COMMON[e]) || []).length, bad = (t.match(/[\ufffd\u0080-\u009f]/g) || []).length; if (!odd.length) continue;
    const mixed = /125[0-6]/.test(e) ? (t.match(/[a-z][ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞ][a-z]/g) || []).length : 0, score = (hit - 4 * bad - 2 * mixed) / odd.length + (e === 'windows-1252' ? 0.03 : 0); if (score > top) { top = score; best = e; }
  }
  return { text: dec(best), encoding: best, guessed: true };
}

const HEADISH = /^(chapter|book|part|section|act|scene|canto|letter|lecture|essay|appendix|volume|vol\.|stave|preface|foreword|introduction|prologue|epilogue|conclusion|contents|notes|index|bibliography|kapitel|buch|teil|vorwort|einleitung|chapitre|livre|partie|préface|capítulo|capitolo|глава|часть|книга|فصل|باب|بخش|دیباچه|مقدمه)(?![\p{L}])/iu;
const NUM = /^\W{0,2}([IVXLCDM]{1,8}|\d{1,3})\W{0,2}$/, LIST = /^(\s*)((?:\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|[-*•–])\s+)(?=\S)/, RULE = /^[\s*_=~#\-–—.·•+]{3,}$/;
const caps = t => { const l = t.match(/\p{L}/gu) || []; return l.length >= 3 && t === t.toLocaleUpperCase() && t !== t.toLocaleLowerCase(); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

export async function readTxt(bytes, { name = '', progress = () => {} } = {}) {
  const enc = decodeText(bytes), md = /\.(md|markdown)$/i.test(name), aside = [];
  let lines = enc.text.replace(/^\ufeff/, '').replace(/\r\n?|\u2028/g, '\n').replace(/\u2029/g, '\n\n').replace(/\f/g, '\n\n').split('\n').map(l => l.replace(/\t/g, '    ').replace(/[\s\u00a0]+$/, ''));
  const read = solid(lines.join('')), meta = { title: '', author: '', lang: '' };

  // Project Gutenberg: the licence around the book is set aside, its header read
  const st = lines.findIndex(l => /^\*{3}\s*START OF TH(E|IS) PROJECT GUTENBERG/i.test(l)), en = lines.findIndex(l => /^(\*{3}\s*END OF TH(E|IS) PROJECT GUTENBERG|End of (the )?Project Gutenberg)/i.test(l));
  const head = lines.slice(0, st >= 0 ? st : 60).join('\n'); for (const [k, re] of [['title', /^Title:\s*(.+(?:\n {2,}.+)*)/m], ['author', /^Authors?:\s*(.+)/m], ['lang', /^Language:\s*(.+)/m]]) { const m = re.exec(head); if (m) meta[k] = m[1].replace(/\s+/g, ' ').trim(); }
  if (en > 0) { const t = lines.slice(en).join('\n').trim(); aside.push({ s: t.slice(0, 2000), why: 'licence', n: solid(t) }); lines = lines.slice(0, en); }
  if (st >= 0) { const t = lines.slice(0, st + 1).join('\n').trim(); aside.push({ s: t.slice(0, 2000), why: 'licence', n: solid(t) }); lines = lines.slice(st + 1); }

  // the small label some files carry above the text
  const lab = lines.findIndex(l => /^(Title|Author|Language|Release Date|Credits|Character set encoding):\s/i.test(l)); if (lab >= 0 && lab < 30 && (meta.title || meta.author)) { let a = lab, z = lab; while (z + 1 < lines.length && (lines[z + 1].trim() ? /^([A-Z][\w ]{2,30}:\s|\s{2,}\S)/.test(lines[z + 1]) : /^([A-Z][\w ]{2,30}:\s)/.test(lines[z + 2] || ''))) z++; if (lines.slice(0, a).filter(l => l.trim()).length <= 2 && lines.slice(0, a).some(l => /e-?book|gutenberg/i.test(l))) a = 0; const t = lines.slice(a, z + 1).join('\n').trim(); aside.push({ s: t, why: 'file header', n: solid(t) }); lines.splice(a, z - a + 1); }

  const full = lines.filter(l => l.trim()), lens = full.map(l => l.length).sort((a, b) => a - b), W = lens[Math.floor(lens.length * 0.95)] || 0;
  let long = 0, pairs = 0; for (let i = 0; i + 1 < lines.length; i++) if (lines[i].trim() && lines[i + 1].trim()) { pairs++; if (lines[i].length > 0.72 * W) long++; }
  const wrapped = W >= 40 && W <= 110 && pairs > 0.25 * full.length && long > 0.3 * pairs;
  const vocab = new Vocabulary(); let broken = false; for (const l of full) broken = vocab.learn(l.trim(), broken);
  const marked = ((enc.text.match(/(^|[\s(“"'—])_[^_\n]{1,200}_(?=[\s.,;:!?)”"'—]|$)/gm) || []).length >= 2) || md;

  let marks = 0;

  // groups of lines between blank lines
  const groups = []; let g = null, blank = 9; for (const l of lines) { if (!l.trim()) { blank++; g = null; continue; } if (!g) groups.push(g = { ls: [], before: blank }); g.ls.push(l); blank = 0; }
  groups.forEach((x, i) => { x.after = groups[i + 1] ? groups[i + 1].before : 9; });
  const inline = s => { if (!marked) return [{ s, f: 0 }]; const out = []; let at = 0; for (const m of s.matchAll(md ? /(\*\*|__)(?=\S)(.+?)\1|([*_])(?=\S)([^*_]+?)\3/g : /(?<![\p{L}\p{N}_])_([^_]+?)_(?![\p{L}\p{N}_])/gu)) { if (m.index > at) out.push({ s: s.slice(at, m.index), f: 0 }); out.push(md ? { s: m[2] || m[4], f: m[2] ? B : I } : { s: m[1], f: I }); marks += m[0].length - (md ? (m[2] || m[4]) : m[1]).length; at = m.index + m[0].length; } if (at < s.length) out.push({ s: s.slice(at), f: 0 }); return out; };
  const join = ls => { let s = ''; for (const l of ls) { const t = l.trim(); if (!s) { s = t; continue; } const m = /([\p{L}\p{M}]+)[-\u2010]$/u.exec(s), w = /^[\p{L}\p{M}]+/u.exec(t); if (m && w && !/--$/.test(s)) { const j = hyphenJoin(m[1], w[0], vocab, false); if (!j) marks++; s = s.slice(0, -1) + j + t; } else s += (/(--|[—\u200b])$/.test(s) ? '' : ' ') + t; } return s.replace(/ {2,}/g, ' '); };
  const blocks = [], put = (k, s, more) => blocks.push({ k, runs: inline(s), ...more }), verse = (ls, more) => { const low = Math.min(...ls.map(l => l.length - l.trimStart().length)), runs = []; ls.forEach((l, i) => { if (i) runs.push({ br: 1 }); const r = inline(l.trim()); r[0].em = (l.length - l.trimStart().length - low) / 2; runs.push(...r); }); blocks.push({ k: 'verse', runs, par: {}, ...more }); };
  let inNotes = false;

  const headLevel = (t, x, one) => {
    if (md) return 0; if (!one && x.ls.length > 3) return 0; const n = t.length; if (n > 90 || /[,;]$/.test(t) || /^["“‘]/.test(t) && !caps(t)) return 0;
    if (NUM.test(t)) return x.before >= 1 && x.after >= 1 ? (/\d/.test(t) ? 2.7 : 2.5) : 0; if (/^(part|book|volume|teil|buch|livre|partie|часть|книга|دفتر)\b/i.test(t) && n < 70) return 1; if (HEADISH.test(t) && n < 70 && !/[.!?]$/.test(t.replace(/^(\S+\s+[IVXLC\d]+)\.$/, '$1')) && !/\s(is|was|are|of the)\s.*\s/i.test(t)) return 2;
    if (caps(t) && n < 80) return x.before >= 3 ? 1.5 : 2; const w = t.match(/\p{L}{4,}/gu) || []; if (x.before >= 2 && x.before > 1 && !/[.!?:]$/.test(t) && n < 60 && w.length && w.filter(y => /^\p{Lu}/u.test(y)).length >= 0.7 * w.length && one) return 3;
    return 0;
  };
  const flowPara = ls => {        // inside a group, an indented line may open a new paragraph
    const ind = ls.map(l => l.length - l.trimStart().length), low = Math.min(...ind); let cur = []; const out = [];
    ls.forEach((l, i) => { if (i && ind[i] >= low + 2 && ind[i - 1] === low && cur.length) { out.push(cur); cur = []; } cur.push(l); }); if (cur.length) out.push(cur); return out;
  };

  groups.forEach((x, i) => {
    let ls = x.ls; const t = join(ls), ind = ls.map(l => l.length - l.trimStart().length), low = Math.min(...ind), one = ls.length === 1;
    if (md) { const m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(ls[0]); if (m) { put('h', m[2], { l: m[1].length }); ls = ls.slice(1); if (!ls.length) return; } if (ls.every(l => /^\s*>/.test(l))) { put('quote', join(ls.map(l => l.replace(/^\s*>\s?/, '')))); return; } if (/^\s*```/.test(ls[0])) { blocks.push({ k: 'pre', runs: [{ s: ls.filter(l => !/^\s*```/.test(l)).join('\n'), f: 0 }] }); return; } }
    if (one && RULE.test(t) && !/^\.{3}$/.test(t)) { blocks.push({ k: 'hr', sym: /[*•#~+·]/.test(t) ? '* * *' : undefined, runs: [], blank: /[*•#~+·]/.test(t) ? undefined : 1 }); return; }
    const ill = /^\[Illustration:?\s*([\s\S]*?)\]$/i.exec(t); if (ill) { if (ill[1]) put('cap', ill[1]); else blocks.push({ k: 'fig', t: 'gone', alt: 'Illustration', runs: [] }); return; }
    const l = headLevel(t, x, one); if (l) { if (ls.length === 2 && HEADISH.test(ls[0].trim()) && ls[0].trim().length < 30) { put('h', ls[0].trim(), { l }); put('h', ls[1].trim(), { l, sub: 1 }); } else put('h', t, { l }); inNotes = /^(foot|end)?notes\b/i.test(t); return; }
    if (!wrapped) { for (const s of ls) { const b = LIST.exec(s); if (b) put('li', s.slice(b[0].length).trim(), { m: b[2].trim().replace(/^[-*–]$/, '•'), l: Math.min(3, Math.floor(b[1].length / 2)) }); else put('p', s.trim()); } const few = ls.length > 2 && ls.every(s => s.trim().length < 66 && !LIST.test(s)) && ls.filter(s => /^[^\p{L}]*\p{Ll}/u.test(s)).length < 0.4 * ls.length; if (few) { blocks.splice(blocks.length - ls.length); verse(ls); } return; }
    const items = ls.filter(s => LIST.test(s)).length; if (items && LIST.test(ls[0]) && (items > 1 || LIST.test((groups[i + 1] || { ls: [''] }).ls[0]) || LIST.test((groups[i - 1] || { ls: [''] }).ls[0]))) { let cur = null; const list = []; for (const s of ls) { const b = LIST.exec(s); if (b) list.push(cur = { m: b[2].trim().replace(/^[-*–]$/, '•'), l: Math.min(3, Math.floor(b[1].length / 3)), ls: [s.slice(b[0].length)] }); else cur.ls.push(s); } for (const c of list) put('li', join(c.ls), { m: c.m, l: c.l }); return; }
    const body = ls.slice(0, -1).map(s => s.length), short = body.length ? median(body) < 0.74 * W && Math.max(...body) < 0.93 * W : false, up = ls.filter(s => !/^[^\p{L}]*\p{Ll}/u.test(s)).length / ls.length;
    if (ls.length >= 2 && (short && (up >= 0.6 || new Set(ind).size > 2) || (low >= 3 && up > 0.85 && median(ls.map(s => s.trim().length)) < 0.72 * W && ls.length > 2))) { verse(ls, i && /^\W*\S/.test(t) && false ? {} : {}); return; }
    if (one && low >= 6 && t.length < 0.7 * W && Math.abs(low - (W - t.length) / 2) < 0.18 * W) { put('p', t, { a: 'center' }); return; }
    if (low >= 2 && low <= 16) { put('quote', t); return; }
    for (const p of flowPara(ls)) put('p', join(p));
  });

  // numbered notes: "[1] text" or "[Footnote 1: text]" answering "[1]" in the text
  const notes = new Map(), at = new Map();
  blocks.forEach((b, i) => { const s = b.runs && b.runs[0] && b.runs[0].s, m = s && (b.k === 'p' || b.k === 'quote') && /^\[(?:footnote\s+)?(\d{1,3}|[A-Z*])(?::\s*|\]\s*)/i.exec(s); if (m) { if (!at.has(m[1])) at.set(m[1], []); at.get(m[1]).push({ i, len: m[0].length, foot: /^\[footnote/i.test(m[0]) }); } });
  if (at.size) { const used = new Map(), own = new Set([...at.values()].flat().map(a => a.i)); blocks.forEach((b, i) => {
    if (!b.runs || own.has(i)) return; b.runs = b.runs.flatMap(r => { if (!r.s || !/\[(\d{1,3}|[A-Z*])\]/.test(r.s)) return [r]; const out = []; let p = 0; for (const m of r.s.matchAll(/\s?\[(\d{1,3}|[A-Z*])\]/g)) { const c = (at.get(m[1]) || []).find(a => a.i > i && !used.has(a.i)) || (at.get(m[1]) || []).find(a => used.get(a.i) === undefined); if (!c) continue; const id = 'n' + (notes.size + 1); used.set(c.i, id); out.push({ ...r, s: r.s.slice(p, m.index) }, { ref: id }); p = m.index + m[0].length; notes.set(id, { n: m[1], at: c }); } out.push({ ...r, s: r.s.slice(p) }); return out; });
  }); for (const [id, n] of notes) { const b = blocks[n.at.i], rs = b.runs.map(r => ({ ...r })); rs[0].s = rs[0].s.slice(n.at.len); if (n.at.foot) rs.at(-1).s = rs.at(-1).s.replace(/\]$/, ''); n.html = render(rs).h; n.key = id; n.inflow = true; b.runs.unshift({ id }); } }

  // levels in order of rank, then the shared finishing pass
  const ranks = [...new Set(blocks.filter(b => b.k === 'h' && !md).map(b => b.l))].sort((a, b) => a - b); if (!md) for (const b of blocks) if (b.k === 'h') b.l = ranks.indexOf(b.l) + 1;
  const h0 = blocks.find(b => b.k !== 'hr'), text0 = h0 && h0.runs ? h0.runs.map(r => r.s || '').join('').trim() : '';
  if (!meta.title && h0 && blocks.indexOf(h0) < 2 && text0.length < 90 && !NUM.test(text0) && !HEADISH.test(text0) && blocks.length > 3 && (h0.k === 'h' || !/[.,;:]$/.test(text0))) { meta.title = text0; h0.k = 'title'; const by = blocks[blocks.indexOf(h0) + 1], bt = by && by.runs ? by.runs.map(r => r.s || '').join('').trim() : ''; if (/^(by|von|par|por|نوشته|اثر)\s+\S/i.test(bt) && bt.length < 80) { by.k = 'by'; meta.author = bt.replace(/^\S+\s+/, ''); } }
  else if (meta.title) { const k = blocks.findIndex(b => b.k === 'h' && b.runs.map(r => r.s).join('').toLowerCase().replace(/\W/g, '') === meta.title.toLowerCase().replace(/\W/g, '')); if (k >= 0 && k < 12) { blocks[k].k = 'title'; const by = blocks[k + 1], bt = by && by.runs ? by.runs.map(r => r.s || '').join('') : ''; if (/^by\b/i.test(bt) && bt.length < 80) by.k = 'by'; } }
  progress(0.9);
  const done = finish(blocks, { notes, pages: [], title: meta.title }), sample = done.blocks.slice(0, 200).map(b => textOf(b.h)).join(' ').slice(0, 20000), rtl = isRtl(meta.lang, sample);
  const lang = /[\u0600-\u06ff]/.test(sample) ? (/[گچپژی]/.test(sample) ? 'fa' : 'ar') : /[\u0590-\u05ff]/.test(sample) ? 'he' : { english: 'en', french: 'fr', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', dutch: 'nl', latin: 'la' }[meta.lang.toLowerCase()] || guessLang(sample);
  const count = tally({ read, marks, hidden: 0 }, done); count.aside = aside.reduce((n, a) => n + a.n, 0); count.missing -= count.aside; progress(1);
  return { meta: { ...meta, title: meta.title || name.replace(/\.\w+$/, '').replace(/_+/g, ' '), lang }, ...done, assets: new Map(), cover: null, rtl, lang, aside, report: { count, encoding: enc.encoding, guessed: !!enc.guessed, wrapped } };
}
const WORDS = { en: /\b(the|and|of|that|with)\b/gi, fr: /\b(les|des|est|une|dans|que)\b/gi, de: /\b(der|die|und|nicht|ist|ein)\b/gi, es: /\b(los|una|que|del|por|las)\b/gi, it: /\b(che|della|gli|sono|per|una)\b/gi, nl: /\b(het|een|van|niet|zijn)\b/gi, pt: /\b(não|uma|dos|que|com|para)\b/gi };
export function guessLang(s) { let best = '', top = 4; for (const k in WORDS) { const n = (s.match(WORDS[k]) || []).length; if (n > top) { top = n; best = k; } } return best; }
