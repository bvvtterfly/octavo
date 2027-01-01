/* The document's own vocabulary, used to repair words that were broken at line ends. */
const WORD = /[\p{L}\p{M}'’\u200c-]+/gu;

export class Vocabulary {
  constructor() { this.m = new Map(); this.soft = 0; this.hard = 0; }
  add(w) { w = w.toLowerCase().replace(/’/g, "'"); if (w.length) this.m.set(w, (this.m.get(w) || 0) + 1); }
  n(w) { return this.m.get(w.toLowerCase().replace(/’/g, "'")) || 0; }
  /** Feed text line by line; words cut at line ends are left out. */
  learn(line, prevBroken) {
    const w = line.match(WORD) || []; if (!w.length) return false;
    const broken = /[-\u00ad\u2010]$/.test(line);
    w.forEach((x, i) => { if ((i === 0 && prevBroken) || (i === w.length - 1 && broken)) return; x = x.replace(/^['’-]+|['’-]+$/g, ''); this.add(x); });
    return broken;
  }
}

const KEEP_AFTER = new Set('self,well,ill,half,quasi,ex,all,semi,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety,non,so,vice,mid,high,low,long,short,old,new,one,two,three,four,five,six,seven,eight,nine,ten,first,second,third,double,single,cross,far,above,post,pre,neo,anti,pseudo,proto,life,world,time,death'.split(','));
const SUFFIX = /^(able|ably|ible|age|al|ally|ance|ant|ary|ate|ated|ating|ation|cal|cally|cate|cism|dom|ed|ence|ent|ently|er|ers|ery|est|ful|fully|fy|hood|ial|ic|ical|ing|ings|ion|ions|ious|ish|ism|ist|ists|ity|ive|ize|ized|less|like|ling|ly|ment|ments|mental|ness|or|ous|ously|ship|sion|sions|some|standing|stood|tain|tained|teen|ted|ten|ter|tered|ters|th|tic|tical|tially|ties|ting|tion|tional|tions|tive|tively|tude|ture|tures|ty|ward|wards|wise|self|selves|thing|where|body|ever|upon|out|over|come|coming|came|man|men|most|more|time|times|day|days|ground|work|works|way|ways|side|land|lands|lion|lions|with|kind|hold|house|son|sons|form|forms|port|press|tent|age|pet|paper|person|part|pose|posed|act|sent|sure|est|line|mate|let|cause|fore|got|told|pass|tract|serve|served|vent|spect|prise|low|lowed|lows|allow|here|there|all|on|in|at|an|as|is|to|be)$/i;
const PREFIX = /^(grand|god|step|air|sea|sun|new|news|un|under|over|with|out|in|up|fore|after|inter|counter|never|more|how|what|when|where|who|any|some|every|no|my|your|our|him|her|it|them|there|here|be|for|to|re|de|dis|mis|con|com|per|pro|ex|sub|sur|super|trans|en|em|im|ab|ad|under)$/i;

/** How "head-" + "tail" should be written: '' joins the halves, '-' keeps the hyphen. */
export function hyphenJoin(head, tail, vocab, softHyphen) {
  if (softHyphen) return '';
  if (/^\p{Lu}/u.test(tail) && !/^\p{Lu}+$/u.test(head)) return '-';
  if (/\d$/.test(head) || /^\d/.test(tail)) return '-';
  if (/^(and|or|und|oder|et|ou|y|e|o|bzw)$/.test(tail) && vocab.n(head) && !vocab.n(head + tail)) return '- ';      // "subject- and object-…"
  const joined = vocab.n(head + tail), kept = vocab.n(head + '-' + tail);
  if (joined > kept) return '';
  if (kept) return '-';
  if (head.includes('-')) { const last = head.split('-').pop(); if (vocab.n(last + tail)) return ''; }
  const h = head.toLowerCase(), a = vocab.n(head), b = vocab.n(tail);
  if (/^(self|quasi|vice|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(h) && !/^(ish|ishly|ishness|less|lessly|lessness|ness)$/i.test(tail)) return '-';
  if (/^(life|world|death|time|double|third|second|first|three|four|five|seven|eight|never|ever|over-?all)$/.test(h) && tail.length >= 6 && !SUFFIX.test(tail)) return '-';
  if (/^(all|half|well|ill|cross)$/.test(h) && tail.length > 3 && !/^(ness|nesses|ing|ings|age|ery)$/i.test(tail)) return '-';     // no typesetter divides a word there
  if (SUFFIX.test(tail) || PREFIX.test(h)) return '';
  if (KEEP_AFTER.has(h) && a > 3 && b >= 1) return '-';
  if (head.length >= 4 && tail.length >= 4 && a >= 1 && b >= 1) return '-';                 // two words of this very book
  return '';
}

const DIVIDED = /(?<![\p{L}\p{N}'’-])(\p{L}{2,})-(\p{Ll}{2,})(?![\p{L}\p{N}-])/gu, FORE = /^(?:re|co|pre|non|anti|ex|semi|sub|un|de|bi|tri|pro|neo|mid|self|multi|inter|over|under|up)$/i;
/** Hyphens from the line ends of an earlier edition that stand in the middle of a line now ("earl-ier"). A file gives itself away by
 * several words that the book itself writes without the hyphen and of which one half is no word at all. Only there do hyphens go,
 * from these and from whatever else the book usually writes in one word. Returns how many were taken out. */
export function mendHyphens(runs, vocab) {
  const more = (a, b) => { const j = vocab.n(a + b); return j > 1 && j > vocab.n(a + '-' + b); }, sure = (a, b) => more(a, b) && !FORE.test(a) && !(vocab.n(a) && vocab.n(b)), all = f => { let n = 0; for (const r of runs) for (const [, a, b] of r.s.matchAll(DIVIDED)) if (f(a, b)) n++; return n; };
  if (all(sure) < 3) return 0; let n = 0; const goes = (a, b) => sure(a, b) || (more(a, b) && !(/^(?:re|co|pre|un)$/i.test(a) && vocab.n(b)));
  for (const r of runs) r.s = r.s.replace(DIVIDED, (w, a, b) => goes(a, b) ? (n++, a + b) : w); return n;
}

const ELIDED = /^(?:em|cause|cos|coz|til|till|tis|twas|twere|twill|twould|n|nuff|bout|round|kay|er|ere|neath|gainst|spect|scuse|im|ave|alf|s|d|ll|re|ve|t)(?!\p{L})/iu, EASTERN = /[\u0590-\u08ff]/;
/** Where a file has curved quotation marks and yet straight apostrophes, the latter were lost on its way; they are set to match, and a
 * narrow space keeps two closing marks together. Each sign stays one sign, so that places in the text keep their numbers. */
export function mendQuotes(paras, code) {
  const texts = paras.map(p => p.runs.filter(r => r.s && !r.raw && !(r.f & code))), count = re => texts.reduce((n, l) => n + l.reduce((m, r) => m + (r.s.match(re) || []).length, 0), 0), curved = count(/[“”„]/g);
  if (curved < 12 || count(/"/g) * 10 > curved || !count(/'/g)) return 0;
  let n = 0;
  const turn = (s, i) => {
    const a = s[i - 1] || ' ', z = s[i + 1] || ' ', opens = /[\s(\[“„‘—–-]/.test(a); if (EASTERN.test(a + z)) return "'";
    if (/\p{L}/u.test(z)) return opens ? (ELIDED.test(s.slice(i + 1, i + 10)) ? '’' : '‘') : /[\p{L}\p{N}.)\]]/u.test(a) ? '’' : "'";
    if (/\d/.test(z)) return opens ? '’' : "'"; if (/\d/.test(a) || (/(?<!\p{L})\p{L}$/u.test(s.slice(Math.max(0, i - 2), i)) && !/[ons]/i.test(a))) return "'";       // feet, minutes, primes
    return /[\p{L}.,;:!?…)\]—–-]/u.test(a) ? '’' : "'";
  };
  for (const l of texts) {
    let s = ''; const at = l.map(r => { s += r.sp ? ' ' : ''; const o = s.length; s += r.s; return o; }); if (!s.includes("'")) continue;
    const t = s.replace(/'/g, (c, i) => { const q = turn(s, i); if (q !== c) n++; return q; }).replace(/(?<=[’‘]) (?=”)|(?<=“) (?=‘)/g, '\u202f'); l.forEach((r, k) => { r.s = t.substr(at[k], r.s.length); });
  }
  return n;
}

/** Restores word breaks in letter-spaced capitals whose spaces were lost ("CHAPTERONE"). */
export function resplit(s, vocab) {
  const low = s.toLowerCase(), n = low.length; if (n < 6 || vocab.n(s)) return s;
  const best = Array(n + 1).fill(null); best[0] = { c: 0, w: [] };
  for (let i = 0; i < n; i++) if (best[i]) for (let j = i + 1; j <= Math.min(n, i + 18); j++) {
    const w = low.slice(i, j), f = vocab.n(w); if (!f || (w.length === 1 && !/[ai]/.test(w))) continue;
    const c = best[i].c + 1 + (w.length < 3 ? 0.6 : 0) + (f < 2 ? 0.5 : 0);
    if (!best[j] || c < best[j].c) best[j] = { c, w: [...best[i].w, s.slice(i, j)] };
  }
  return best[n] && best[n].w.length <= n / 3 + 1 ? best[n].w.join(' ') : s;
}
