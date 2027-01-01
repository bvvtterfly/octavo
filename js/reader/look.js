/* Settings -> CSS custom properties and attributes on a page element. All arithmetic of the page lives here. */
import { FACES } from '../data/fonts.js';

const face = id => FACES.find(f => f.id === id);
export const userFaces = new Map();       // faces the reader added: id -> { id, name, css, ...measurements }
export const faceOf = id => userFaces.get(id) || face(id) || (String(id).startsWith('device:') ? { id, name: id.slice(7), css: `"${id.slice(7).replace(/["\\]/g, '')}"`, asc: .95, desc: .25, cap: .67, xh: .46, avg: .43, w: [300, 800], kind: 'device' } : face('garamond'));
const css = f => f.css || `'O8 ${f.name}'`;
/** Text face first, then faces that fill its gaps: accents and Greek, then the other alphabets, then the device. */
export function stack(f, type = {}) {
  const l = [css(f)]; if (f.kind === 'arabic' || f.kind === 'hebrew') l.push(css(faceOf(type.face || 'garamond')));
  return [...new Set([...l, "'O8 Gentium Book'", css(faceOf(type.arab || 'amiri')), "'O8 Frank Ruhl Libre'"]), f.kind === 'sans' ? 'system-ui, sans-serif' : 'Georgia, serif'].join(', ');
}
/** The face that carries the text: an Arabic or Hebrew book is set in a face made for it. */
export const mainFace = (type, book) => book && book.script === 'arab' ? faceOf(type.arab) : book && book.script === 'hebr' ? faceOf('frankruhl') : faceOf(type.face);

/* ---------- colour ---------- */
export const rgb = h => { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(h || ''); if (!m) return [0, 0, 0]; const s = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16)); };
export const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
export const luminance = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const isDark = p => luminance(p) < 0.2;

const INKS = { saffron: ['#e8b32c', '#d9a62e'], verdigris: ['#58a68c', '#5cae93'], madder: ['#d9606c', '#d96a74'], lapis: ['#5b86cf', '#6a93d6'], heather: ['#a27cc0', '#a883c6'] };

/** Paints colours only. Works for the page and for its miniatures in the settings. */
export function dress(el, page) {
  const dark = isDark(page.paper), s = el.style, set = (k, v) => s.setProperty(k, v);
  set('--paper', page.paper); set('--ink', page.ink); set('--accent', page.accent);
  set('--ink-soft', mix(page.ink, page.paper, 0.34)); set('--ink-faint', mix(page.ink, page.paper, 0.58)); set('--hair', mix(page.paper, page.ink, dark ? 0.24 : 0.2)); set('--wash', mix(page.paper, page.ink, dark ? 0.07 : 0.045)); set('--paper-deep', mix(page.paper, dark ? '#000000' : page.ink, dark ? 0.25 : 0.07));
  set('--select', mix(page.paper, page.accent, dark ? 0.42 : 0.26)); for (const [k, v] of Object.entries(INKS)) { set('--' + k, v[dark ? 1 : 0]); set(`--${k}-wash`, mix(page.paper, v[dark ? 1 : 0], dark ? 0.4 : 0.36)); }
  set('--texture', page.texture === 'none' ? 'none' : `url("${new URL(`../../assets/paper-${page.texture}-${dark ? 'night' : 'day'}.webp`, import.meta.url).href}")`); set('--tex', String(page.tex ?? 0.7));
  el.dataset.tone = dark ? 'dark' : 'light'; for (const k of ['frame', 'opening', 'drop', 'divider', 'density']) el.dataset[k] = page[k]; el.dataset.lead = page.lead ? '1' : '0'; el.dataset.tint = page.tint ? '1' : '0';
}

/** Everything about the letters. book may be null for miniatures. env: { width } of the space available. Returns the measurements used. */
export function compose(el, { type, layout, page }, book, env) {
  const f = mainFace(type, book), arab = f.kind === 'arabic', h = type.heads === 'same' || f.kind === 'arabic' || f.kind === 'hebrew' ? f : faceOf(type.heads), s = el.style, set = (k, v) => s.setProperty(k, v);
  const even = arab ? (f.id === 'amiri' ? 1.16 : 1) : Math.max(0.86, Math.min(1.18, (0.462 / f.xh) ** 0.72)), fs = Math.round(type.size * even * 20) / 20, line = Math.round(fs * type.lh * (arab ? 1.14 : 1) * 4) / 4;        // equal numbers look equally large in every face
  const small = env.width < 560, mx = Math.max(10, Math.min(layout.mx, env.width * 0.16)), want = layout.width * (f.avg + type.ls / 100) * fs, room = env.width - 2 * mx, measure = Math.min(want, room), chars = measure / ((f.avg + type.ls / 100) * fs);
  const latin = !book || book.script === 'latn', justify = type.align === 'justify' ? chars > 26 : type.align === 'auto' ? chars > 44 && latin : false;
  set('--ff', stack(f, type)); set('--fh', stack(h, type)); set('--fs', fs + 'px'); set('--line', line + 'px'); set('--fw', type.weight); set('--ls', type.ls / 100 + 'em'); set('--ps', Math.round(type.ps * fs) + 'px'); set('--ind', type.ind + 'em');
  set('--hs', type.hscale * (small ? 0.88 : 1) * Math.max(0.88, Math.min(1.12, (0.462 / h.xh) ** 0.6)) / even); set('--measure', Math.round(measure) + 'px'); set('--mx', mx + 'px');
  set('--step', small ? '1.1em' : '1.5em'); set('--pt', (fs / (book && book.model.report && book.model.report.body ? Math.max(7, Math.min(14, book.model.report.body.z)) : 11)).toFixed(3) + 'px');
  // initials: tall enough to stand on the last of their lines and to reach the capitals of the first
  const lines = page.drop === 'foliate' ? (small ? 4 : 5) : 3, base = (line - (f.asc + f.desc) * fs) / 2 + f.asc * fs, tall = (lines - 1) * line + f.cap * fs, D = tall / f.cap, own = (lines * line - (f.asc + f.desc) * D) / 2 + f.asc * D;
  set('--drop-lines', lines); set('--drop-size', D.toFixed(2) + 'px'); set('--drop-up', (base + (lines - 1) * line - own).toFixed(2) + 'px'); set('--drop-box', tall.toFixed(2) + 'px'); set('--drop-top', (base - f.cap * fs).toFixed(2) + 'px'); set('--cap', f.cap);
  Object.assign(el.dataset, { align: justify ? 'justify' : type.align === 'center' ? 'center' : 'left', hyph: type.hyph && (justify || type.align !== 'center') ? '1' : '0', figs: type.figs, liga: type.liga ? '1' : '0', hstyle: type.hstyle, quote: type.quote, pageno: layout.pageno, small: small ? '1' : '0', kind: f.kind });
  if (book) { el.lang = book.lang || ''; el.dir = book.rtl ? 'rtl' : 'ltr'; el.dataset.prose = book.prose ? '1' : '0'; el.dataset.counted = book.counted ? '1' : '0'; }
  return { fs, line, measure, mx, chars: Math.round(chars), room, fits: want <= room };
}

/** Loads the faces a page needs, so that the first layout is already the right one. */
export async function fontsReady(type, sample = '', book = null, ms = 2500) {
  const f = mainFace(type, book), h = type.heads === 'same' ? f : faceOf(type.heads), text = ('aH1 ' + sample).slice(0, 400), jobs = [`${type.weight} 20px ${css(f)}`, `italic ${type.weight} 20px ${css(f)}`, `700 20px ${css(f)}`, `${type.weight} 20px ${css(h)}`];
  if (/[\u0600-\u06ff]/.test(sample)) jobs.push(`400 20px ${css(faceOf(type.arab))}`); if (/[\u0590-\u05ff]/.test(sample)) jobs.push("400 20px 'O8 Frank Ruhl Libre'");
  await Promise.race([Promise.allSettled([...jobs.map(j => document.fonts.load(j, text)), document.fonts.load("20px 'Octavo Ornaments'", '\ue003')]), new Promise(r => setTimeout(r, ms))]);
}
