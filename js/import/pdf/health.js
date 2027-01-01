/* Fonts whose text codes are missing or wrong. Their words must not be passed off as text. */
const LATIN = /[A-Za-z\u00c0-\u024f]/, VOWEL = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüœ]/i;

function profile(s) {
  let n = 0, let_ = 0, dig = 0, bad = 0, lat = 0, vow = 0, quiet = 0;
  for (const c of s) {
    const u = c.codePointAt(0);
    if (/\s/.test(c) && u > 31) continue;
    if (/[.\-–—_·•…=|*]/.test(c)) { quiet++; continue; }
    n++;
    if (u < 32 || u === 0xfffd || (u >= 0xe000 && u <= 0xf8ff) || (u >= 0x7f && u < 0xa0)) bad++;
    else if (/\p{L}/u.test(c)) { let_++; if (LATIN.test(c)) { lat++; if (VOWEL.test(c)) vow++; } } else if (/\p{N}/u.test(c)) dig++;
  }
  return { n, letters: n ? let_ / n : 0, digits: n ? dig / n : 0, bad: n ? bad / n : 0, latin: lat, vowels: lat ? vow / lat : 0, quiet };
}
const SIGNS = /^[\s.,;:!?'"()[\]“”‘’‚„«»‹›…–—―\-·•*†‡§/&]+$/;
const COMMON = /\b(the|and|of|to|in|is|that|der|die|und|les|des|que|del|los|van|het)\b/gi;

/** Returns Map(font id -> 'bad' | function that repairs its strings). */
export function fontHealth(raws, fonts) {
  const text = new Map();
  for (const r of raws) for (const it of r.items) { const t = text.get(it.f) || ''; if (t.length < 6000) text.set(it.f, t + it.s + ' '); }
  const out = new Map();
  for (const [f, s] of text) {
    const st = fonts.get(f) || {}; if (st.math || /symbol|dingbat|wingding|webding|ornament/i.test(st.name || '')) continue;
    const p = profile(s); const mixed = motley(s); if (p.n < 24 || (!sick(p) && !mixed)) continue;
    if (SIGNS.test(s) && new Set(s.replace(/\s/g, '')).size <= 6) continue;      // some files keep the quotation marks or the exclamation mark in a font of their own
    // Some writers give the space a control code and everything else its proper one.
    const plain = x => x.replace(/[\u0001-\u001f]/g, ' ');
    if (!mixed && /[\u0001-\u001f]/.test(s) && !sick(profile(plain(s)))) { out.set(f, plain); continue; }
    // Glyph numbers passed off as characters: in most TrueType fonts they are simply 29 below ASCII.
    const shift = x => x.replace(/[\u0003-\u0061]/g, c => String.fromCharCode(c.charCodeAt(0) + 29)).replace(/[\u0000-\u0002]/g, '');
    const t = shift(s), q = profile(t), hits = (t.match(COMMON) || []).length, spaces = (s.match(/\u0003/g) || []).length;
    if (q.letters > 0.7 && q.vowels > 0.25 && q.vowels < 0.52 && (hits >= Math.max(2, q.n / 400) || spaces > 0.04 * q.n)) out.set(f, shift); else out.set(f, 'bad');
  }
  return out;
}
/** Words whose letters come from unrelated alphabets are glyph numbers wearing borrowed code points. */
const SCRIPTS = ['Latin', 'Greek', 'Cyrillic', 'Arabic', 'Hebrew', 'Armenian', 'Syriac', 'Thaana', 'Nko', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Tibetan', 'Georgian', 'Ethiopic', 'Cherokee'].map(n => new RegExp(`\\p{Script=${n}}`, 'u'));
function motley(s) {
  let n = 0, odd = 0;
  for (const w of s.match(/\p{L}{3,}/gu) || []) { n++; let k = 0; for (const r of SCRIPTS) if (r.test(w) && ++k > 1) { odd++; break; } if (n > 1500) break; }
  return n > 12 && odd > 0.2 * n;
}

const sick = p => p.bad > 0.12 || (p.letters < 0.42 && p.digits < 0.45 && p.n > 40) || (p.latin > 120 && p.latin > 0.7 * p.n * p.letters && (p.vowels < 0.24 || p.vowels > 0.68));

/** Small-capital fonts in which a letter is recorded only as a capital, so that "Sayer" would read "SayeR". Returns those capitals. */
export function stuckCapitals(raws, fonts) {
  const low = new Set(), mid = new Map();
  for (const r of raws) for (const it of r.items) if ((fonts.get(it.f) || {}).sc) { for (const c of it.s) if (/\p{Ll}/u.test(c)) low.add(c); for (const m of it.s.matchAll(/(?<=\p{L})\p{Lu}(?=\p{Ll}|\P{L}|$)/gu)) mid.set(m[0], (mid.get(m[0]) || 0) + 1); }
  return low.size < 6 ? new Set() : new Set([...mid.keys()].filter(c => !low.has(c.toLowerCase())));
}
