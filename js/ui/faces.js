/* The reader's own typefaces. Font files are kept with the library and measured once, so that every setting works with
 * them as it does with the faces of the house. Fonts installed on the device can be used by their name. */
import { faces } from './state.js';
import { db, uid } from '../store/db.js';
import { userFaces } from '../reader/look.js';
import { unzlibSync } from '../../vendor/fflate.js';

/* ---------- reading a font file ---------- */
const tag = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)), viewOf = u => new DataView(u.buffer, u.byteOffset, u.byteLength);
/** The tables of a TrueType, OpenType or WOFF file; null for WOFF2, whose compression cannot be undone here. */
function tables(u8) {
  const v = viewOf(u8), sig = tag(v, 0), out = {}; if (sig === 'wOF2') return null;
  if (sig === 'wOFF') { for (let i = 0, n = v.getUint16(12); i < n; i++) { const o = 44 + i * 20, at = v.getUint32(o + 4), c = v.getUint32(o + 8), f = v.getUint32(o + 12), d = u8.subarray(at, at + c); out[tag(v, o)] = c < f ? unzlibSync(d) : d; } return out; }
  if (sig === 'ttcf') throw new Error('is a collection of several fonts (.ttc), which browsers cannot use. Look for a .ttf or .otf file.');
  if (sig !== 'OTTO' && sig !== 'true' && v.getUint32(0) !== 0x00010000) throw new Error('is not a font file.');
  for (let i = 0, n = v.getUint16(4); i < n; i++) { const o = 12 + i * 16, at = v.getUint32(o + 8); out[tag(v, o)] = u8.subarray(at, at + v.getUint32(o + 12)); } return out;
}
function names(u8) { const v = viewOf(u8), n = v.getUint16(2), base = v.getUint16(4), out = {}; for (let i = 0; i < n; i++) { const o = 6 + i * 12, p = v.getUint16(o), lang = v.getUint16(o + 4), id = v.getUint16(o + 6), len = v.getUint16(o + 8), at = base + v.getUint16(o + 10), raw = u8.subarray(at, at + len), s = p === 1 ? new TextDecoder('latin1').decode(raw) : new TextDecoder('utf-16be').decode(raw), rank = p === 3 && lang === 0x409 ? 3 : p === 3 || p === 0 ? 2 : 1; if (s && (!out[id] || out[id][1] < rank)) out[id] = [s, rank]; } return id => out[id] && out[id][0].trim(); }
/** Whether the font has a letter: looks it up in the character map. */
function covers(u8, code) {
  const v = viewOf(u8), n = v.getUint16(2); for (let i = 0; i < n; i++) { const at = v.getUint32(4 + i * 8 + 4), f = v.getUint16(at);
    if (f === 4) { const s = v.getUint16(at + 6) / 2; for (let k = 0; k < s; k++) if (v.getUint16(at + 14 + k * 2) >= code) { if (v.getUint16(at + 16 + s * 2 + k * 2) <= code) return true; break; } }
    else if (f === 12) { const g = v.getUint32(at + 12); for (let k = 0; k < g; k++) { const o = at + 16 + k * 12; if (v.getUint32(o) <= code && v.getUint32(o + 4) >= code) return true; } } } return false;
}
const WEIGHT = [[/thin|hairline/i, 100], [/(extra|ultra)[-\s]?light/i, 200], [/light/i, 300], [/medium/i, 500], [/(semi|demi)[-\s]?bold/i, 600], [/(extra|ultra)[-\s]?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]];
function inspect(u8, file) {
  const t = tables(u8), stem = file.replace(/\.\w+$/, ''), out = { name: stem.replace(/[-_ ]*(regular|roman|book|italic|oblique|thin|hairline|(extra|ultra|semi|demi)?[-_ ]?(light|bold)|medium|black|heavy|variable\w*|\[.*\]|webfont)+$/gi, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim() || stem, w: (WEIGHT.find(x => x[0].test(stem)) || [0, 400])[1], italic: /italic|oblique/i.test(stem), kind: 'serif' };
  if (!t) return out; if (t.name) { const n = names(t.name); out.name = n(16) || n(1) || out.name; }
  if (t['OS/2']) { const v = viewOf(t['OS/2']), sel = v.getUint16(62), cls = v.getInt16(30) >> 8, pan = v.getUint8(32), ser = v.getUint8(33); out.w = Math.max(100, Math.min(900, v.getUint16(4))); out.italic = !!(sel & 1 || sel & 512); if (cls === 8 || (pan === 2 && ser >= 11 && ser <= 15)) out.kind = 'sans'; }
  if (t.fvar) { const v = viewOf(t.fvar), at = v.getUint16(4), n = v.getUint16(8), step = v.getUint16(10); for (let i = 0; i < n; i++) { const o = at + i * step; if (tag(v, o) === 'wght') out.range = [Math.max(1, Math.round(v.getInt32(o + 4) / 65536)), Math.min(1000, Math.round(v.getInt32(o + 12) / 65536))]; } }
  if (t.cmap && covers(t.cmap, 0x627) && covers(t.cmap, 0x6cc)) out.kind = 'arabic'; return out;
}

/* ---------- measuring ---------- */
const LETTERS = { ' ': 18, e: 12.7, t: 9.1, a: 8.2, o: 7.5, i: 7, n: 6.7, s: 6.3, h: 6.1, r: 6, d: 4.3, l: 4, c: 2.8, u: 2.8, m: 2.4, w: 2.4, f: 2.2, g: 2, y: 2, p: 1.9, b: 1.5, v: 1, k: .8, ',': 1.2, '.': 1.1 }, ARAB = 'این کتاب را بخوان و در آن بیندیش که خواندن دیدار است';
/** Ascent, descent, height of capitals and small letters, and the mean width of a letter in running text, in units of the size. */
function measure(css, arab) {
  const c = document.createElement('canvas').getContext('2d'); c.font = `400 1000px ${css}`; const m = t => c.measureText(t), x = m('x'), H = m('H'), r = n => +(n / 1000).toFixed(4); let sum = 0, all = 0; for (const [k, w] of Object.entries(LETTERS)) { sum += m(k).width * w; all += w; }
  const xh = r(x.actualBoundingBoxAscent) || .46, cap = r(H.actualBoundingBoxAscent) || .67; return { asc: r(x.fontBoundingBoxAscent || 950), desc: r(x.fontBoundingBoxDescent || 250), cap: Math.max(.3, Math.min(1.2, cap)), xh: Math.max(.2, Math.min(.9, xh)), avg: +(arab ? m(ARAB).width / [...ARAB].length / 1000 : sum / all / 1000).toFixed(4) };
}

/* ---------- wearing them ---------- */
const worn = new Map(), family = e => e.device ? `"${e.device.replace(/["\\]/g, '')}"` : `'Own ${e.id}'`;
const present = e => userFaces.set(e.id, { ...e, css: family(e), note: e.device ? 'Installed on this device.' : 'Your own font.' });
async function load(e) {
  for (const f of e.files || []) { const k = `face/${e.id}/${f.k}`; if (worn.has(k)) continue; const r = await db.get('res', k); if (!r) continue; const ff = new FontFace(`Own ${e.id}`, await r.blob.arrayBuffer(), { weight: f.range ? f.range.join(' ') : String(f.w), style: f.italic ? 'italic' : 'normal', display: 'swap' }); document.fonts.add(ff); worn.set(k, ff); await ff.load().catch(err => console.warn('Font not usable', e.name, err)); }
}
/** Makes the reader's fonts known to the browser. Called at the start and whenever new ones have arrived. */
export async function wearFaces() {
  const l = faces.list.peek(); for (const id of [...userFaces.keys()]) if (!l.some(e => e.id === id)) userFaces.delete(id); for (const e of l) present(e);
  for (const [k, ff] of worn) if (!l.some(e => (e.files || []).some(f => `face/${e.id}/${f.k}` === k))) { document.fonts.delete(ff); worn.delete(k); }
  await Promise.race([Promise.allSettled(l.map(load)), new Promise(r => setTimeout(r, 2500))]);
}

/* ---------- adding and removing ---------- */
export const FONT_FILES = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2';
/** Several files of one family become one face. Returns { added: [entries], failed: [messages] }. */
export async function addFaces(files) {
  const failed = [], fresh = new Map();
  for (const f of files) {
    try {
      const u8 = new Uint8Array(await f.arrayBuffer()), i = inspect(u8, f.name); await new FontFace('probe', u8.buffer.slice(0)).load();
      let e = fresh.get(i.name); if (!e) { const old = faces.list.peek().find(x => x.name === i.name && !x.device); e = old ? { ...old, files: [...old.files] } : { id: uid(), name: i.name, kind: i.kind, files: [] }; fresh.set(i.name, e); }
      const k = uid().slice(0, 6), one = { k, ext: (/\.(\w+)$/.exec(f.name) || [, 'ttf'])[1].toLowerCase(), w: i.w, italic: i.italic, ...(i.range ? { range: i.range } : {}) }, twin = e.files.findIndex(x => x.italic === one.italic && String(x.range || x.w) === String(one.range || one.w)); if (twin >= 0) { const [was] = e.files.splice(twin, 1); await db.del('res', `face/${e.id}/${was.k}`); } e.files.push(one);
      await db.put('res', { k: `face/${e.id}/${k}`, doc: 'face:' + e.id, blob: new Blob([u8]) }); if (i.kind === 'arabic') e.kind = 'arabic';
    } catch (err) { failed.push(`“${f.name}” ${/^(is|cannot) /.test(err.message) ? err.message : 'cannot be used as a font.'}`); }
  }
  const added = []; for (const e of fresh.values()) { present(e); await load(e); const all = e.files.flatMap(x => x.range || [x.w]); Object.assign(e, measure(family(e), e.kind === 'arabic'), { w: [Math.max(200, Math.min(...all)), Math.max(Math.min(...all), Math.min(900, Math.max(...all)))], italic: e.files.some(x => x.italic), ...(e.files.some(x => x.range) ? {} : { fixed: [...new Set(all)].sort((a, b) => a - b) }) }); const s = await faces.put(e); present(s); added.push(s); }
  return { added, failed };
}
/** A font the device has. The browser does not list them, so a name is tried against three others. */
export function onDevice(name) { const c = document.createElement('canvas').getContext('2d'), t = 'mmmMMWilliam 0123 Qg', w = f => { c.font = `72px ${f}`; return c.measureText(t).width; }; return ['monospace', 'serif', 'sans-serif'].some(g => w(`"${name.replace(/["\\]/g, '')}", ${g}`) !== w(g)); }
export async function addDeviceFace(name) { const css = `"${name.replace(/["\\]/g, '')}"`, e = { id: uid(), name, device: name, kind: /sans|grotesk|gothic|helvet|arial|verdana|avenir|segoe|roboto|futura|gill|optima|seravek|calibri|trebuchet|tahoma/i.test(name) ? 'sans' : 'serif', w: [400, 700], italic: true, ...measure(css) }; const s = await faces.put(e); present(s); return s; }
export const USUAL = ['Iowan Old Style', 'Charter', 'Palatino', 'Palatino Linotype', 'Georgia', 'Hoefler Text', 'Baskerville', 'Athelas', 'Cambria', 'Constantia', 'Book Antiqua', 'Garamond', 'Times New Roman', 'Seravek', 'Avenir Next', 'Optima', 'Gill Sans', 'Segoe UI', 'Verdana', 'Helvetica Neue'];
/** Removes a face; the returned function brings it back. */
export async function dropFace(e) { const kept = await Promise.all((e.files || []).map(f => db.get('res', `face/${e.id}/${f.k}`))); userFaces.delete(e.id); await faces.remove(e.id); await db.del('res', ...(e.files || []).map(f => `face/${e.id}/${f.k}`)); await wearFaces(); return async () => { await db.put('res', ...kept.filter(Boolean)); present(e); await faces.put(e); await wearFaces(); }; }
