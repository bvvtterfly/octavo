/* Text runs -> the small, fixed set of inline markup every importer produces. */
export const B = 1, I = 2, SC = 4, ASC = 8, CODE = 16, SUP = 32, SUB = 64, U = 128, S = 256;
const TAGS = [[B, 'b'], [I, 'i'], [SC, 'span class="sc"'], [ASC, 'span class="asc"'], [CODE, 'code'], [U, 'u'], [S, 's'], [SUP, 'sup'], [SUB, 'sub']];

export const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escA = s => esc(s).replace(/"/g, '&quot;');
export const plain = h => h.replace(/<sup>.*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const textOf = h => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** How many pictures are missing from the file, standing alone or in a line. */
export const lost = blocks => blocks.reduce((n, b) => n + (b.t === 'gone' ? 1 : 0) + (b.h ? b.h.split('<i class="lost"').length - 1 : 0), 0);

/**
 * Runs: { s, f, u, to, lang } text · { br } line break · { pg } start of a printed page · { ref, mark } note reference
 *       { img, alt, w, h } · { gone, alt } a picture the file does not contain · { raw, t } finished markup with its text · { id } an anchor somebody links to
 * verse: lines become <span class="ln iN">. Returns { h, len, ids: [{ id, o }], pages: [{ i, o }] }.
 */
export function render(runs, { verse = false } = {}) {
  let h = '', o = 0, open = false; const ids = [], pages = [];
  const line = n => { if (open) h += '</span>'; h += `<span class="ln${n ? ' i' + Math.min(8, n) : ''}">`; open = true; };
  if (verse) line((runs.find(r => r.s !== undefined || r.raw || r.ref) || {}).in || 0);
  let i = 0;
  while (i < runs.length) {
    const r = runs[i];
    if (r.id !== undefined) { ids.push({ id: r.id, o }); i++; continue; }
    if (r.pg !== undefined) { pages.push({ i: r.pg, o }); h += `<i class="pg" data-p="${r.pg}"></i>`; i++; continue; }
    if (r.br) {
      if (verse) { h += '</span>\n'; open = false; const n = runs.slice(i + 1).find(x => x.s !== undefined || x.raw || x.ref || x.br); line(n && !n.br ? n.in || 0 : 0); } else h += '\n<br>';
      o++; i++; continue;
    }
    if (r.ref !== undefined) { h += `<a class="nr" data-n="${escA(r.ref)}"></a>`; i++; continue; }
    if (r.img !== undefined) { h += `<img data-a="${escA(r.img)}" alt="${escA(r.alt || '')}"${r.w ? ` width="${r.w}" height="${r.h}"` : ''}>`; i++; continue; }
    if (r.gone !== undefined) { h += `<i class="lost" data-t="${escA(r.alt || 'picture')}"></i>`; i++; continue; }
    if (r.raw !== undefined) { h += r.raw; o += r.t.length; i++; continue; }
    let j = i, s = ''; const mix = x => x.s !== undefined && x.f === r.f && x.u === r.u && x.to === r.to && x.lang === r.lang;
    while (j < runs.length && mix(runs[j])) s += runs[j++].s;
    if (j === i) { s = r.s || ''; j++; }      // a run of an unknown kind must never hold up the rest
    i = j; if (!s) continue;
    const on = TAGS.filter(([f]) => r.f & f).map(([, t]) => t);
    let a = '', z = '';
    if (r.to) { a += `<a class="cr" data-to="${escA(r.to)}">`; z = '</a>' + z; } else if (r.u) { a += `<a href="${escA(r.u)}">`; z = '</a>' + z; }
    if (r.lang) { a += `<span lang="${escA(r.lang)}">`; z = '</span>' + z; }
    for (const t of on) { a += `<${t}>`; z = `</${t.split(' ')[0]}>` + z; }
    h += a + esc(s) + z; o += s.length;
  }
  if (open) h += '</span>';
  return { h, len: o, ids, pages };
}
