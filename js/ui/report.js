/* What happened while a document was read, in plain words. Nothing is left out silently: whatever could not be turned
 * into text, or was put aside on purpose, is listed here with the place it came from. */
import { plural } from './h.js';

const runs = l => { const s = [...new Set(l)].sort((a, b) => a - b), out = []; for (const n of s) { const r = out.at(-1); if (r && r[1] === n - 1) r[1] = n; else out.push([n, n]); } return out; };
const FLAGS = {
  scan: [3, n => `${plural(n, 'page is a scan', 'pages are scans')} without any text behind the picture. ${n === 1 ? 'It is' : 'They are'} shown as ${n === 1 ? 'a picture' : 'pictures'}: they can be read and enlarged, but not reflowed or searched.`],
  garbled: [3, n => `The letters on ${plural(n, 'page')} carry no usable codes in the file, so the text would come out as nonsense. ${n === 1 ? 'The page is' : 'These pages are'} shown as printed instead.`],
  'part-garbled': [2, n => `Some lines on ${plural(n, 'page')} have no usable codes. Those lines are shown as pictures in their place.`],
  ocr: [2, n => `The text of ${plural(n, 'page')} was recognised by a scanner before you received the file. It may contain misread letters; compare with the original where it matters.`],
  complex: [1, n => `${plural(n, 'page has', 'pages have')} many separate pieces of text. Their order was worked out from the layout and may not always be the intended one.`],
  graphics: [1, n => `Some drawings on ${plural(n, 'page')} could not be examined, so a figure may be missing from the text.`],
};
/** [{ level 1..3, text, pages: [[from, to] indexes] }], most serious first. */
export function troubles(model) {
  const out = [], r = model.report || {}, by = new Map();
  for (const [p, flags] of Object.entries(r.pages || {})) for (const f of flags) if (FLAGS[f]) by.set(f, [...(by.get(f) || []), +p]);
  for (const [f, l] of by) out.push({ kind: f, level: FLAGS[f][0], text: FLAGS[f][1](l.length), pages: runs(l) });
  const c = r.count || {};
  if (c.missing > 0) out.push({ kind: 'missing', level: 3, text: `${plural(c.missing, 'character')} of the file could not be placed in the text. Compare with the original if something seems to be missing.` });
  if (c.unmapped > 0) out.push({ kind: 'unmapped', level: 1, text: `${plural(c.unmapped, 'sign has', 'signs have')} no meaning in the file itself and ${c.unmapped === 1 ? 'appears' : 'appear'} as “\ufffd”. The original shows what was meant.` });
  if (r.gone) out.push({ kind: 'gone', level: 2, text: `${plural(r.gone, 'picture is', 'pictures are')} not contained in the file. ${r.gone === 1 ? 'Its place is' : 'Their places are'} marked in the text.` });
  if (r.media) out.push({ kind: 'media', level: 1, text: model.format === 'docx' ? `${plural(r.media, 'chart or drawing', 'charts or drawings')} made in Word cannot be shown here. The original view may show ${r.media === 1 ? 'it' : 'them'}.` : `${plural(r.media, 'recording or embedded page', 'recordings or embedded pages')} cannot be shown in a text.` });
  if (r.fixed) out.push({ kind: 'fixed', level: 1, text: 'This book has a fixed layout made for pictures. Its text is shown in reading order; the original view keeps the design.' });
  if (r.guessed) out.push({ kind: 'guessed', level: 1, text: `The file does not say how its letters are encoded. ${String(r.encoding || '').toUpperCase()} was assumed from the text itself.` });
  if (r.deletions) out.push({ kind: 'deletions', level: 1, text: `${plural(r.deletions, 'passage')} marked as deleted in Word ${r.deletions === 1 ? 'was' : 'were'} left out of the text. ${r.deletions === 1 ? 'It is' : 'They are'} listed below.` });
  return out.sort((a, b) => b.level - a.level);
}
const WHY = { folio: 'Page numbers', head: 'Running heads and feet', margin: 'Marginal notes of the printer', stamp: 'Stamps', maker: 'Notes by whoever made the file', rotated: 'Text set sideways', 'line number': 'Line numbers in the margin', 'page furniture': 'Menus, buttons and other furniture of the web page', navigation: 'Navigation of the web page', footer: 'Foot of the web page', slug: 'Printer’s marks', repeat: 'Repeated on many pages', watermark: 'Watermarks', licence: 'Licence of the edition', 'file header': 'Header of the file', 'outside the article': 'Parts of the web page around the article', 'tracked deletion': 'Deleted in Word', hidden: 'Hidden text', comment: 'Comments', 'embedded file': 'Embedded files' };
/** Text that was put aside on purpose, grouped by reason: [{ title, items: [{ p, s }], n }] */
export function asides(model) {
  const g = new Map(); for (const a of model.aside || []) { const k = WHY[a.why] || (a.why ? a.why[0].toUpperCase() + a.why.slice(1) : 'Other'); if (!g.has(k)) g.set(k, []); g.get(k).push(a); }
  return [...g].map(([title, items]) => ({ title, items, n: items.length })).sort((a, b) => (/number|heads/.test(a.title) ? 1 : 0) - (/number|heads/.test(b.title) ? 1 : 0));
}
/** One sentence for the first opening, or null when all is well. */
export function headline(model) {
  const l = troubles(model).filter(t => t.level >= 2); if (!l.length) return null; const pages = new Set(); for (const t of l) for (const [a, z] of t.pages || []) for (let i = a; i <= z; i++) pages.add(i);
  if (l[0].kind === 'scan' && model.pages.length && pages.size >= model.pages.length * .9) return 'This document is a scan without text. Its pages are shown as pictures; they cannot be reflowed.';
  if (l[0].kind === 'ocr' && l.length === 1) return 'The text of this scan was recognised by machine and may contain misread letters.';
  return pages.size ? `${plural(pages.size, 'page')} of ${model.pages.length} could not be read with certainty.` : l[0].text;
}
