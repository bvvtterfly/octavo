/* Covers. Documents without a cover of their own are bound by the house: each design is drawn from the title, the author
 * and a number derived from the document, so a book always looks the same and no two shelves look alike. */
import { html, cx, useState, useEffect } from './h.js';
import { picture } from '../store/library.js';

const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Each design: name, colour sets [ground, figure, ink, second], and how many patterns or ornaments it has. */
export const DESIGNS = {
  paper: { name: 'Paper wrapper', sets: [['#f4ecd8', '#b3282d', '#211c18'], ['#f3efe6', '#1f3f6b', '#1c1c1c'], ['#efe6cf', '#3f5a3a', '#211c18'], ['#f6e3cf', '#8a2f24', '#2b1a12'], ['#e9e6dc', '#141414', '#141414'], ['#dfe5e2', '#24474a', '#18292b']], kinds: ['Double frame', 'Single frame', 'Rules'] },
  boards: { name: 'Patterned boards', sets: [['#7f3327', '#e6c58c', '#2a1712', '#f3e9d2'], ['#24454c', '#d8c18d', '#16282b', '#f3ecd9'], ['#8f6a2c', '#f2dfb2', '#2c2110', '#f7efdc'], ['#3d4f34', '#d9d1a4', '#20291b', '#f3efdd'], ['#5b3a55', '#dcbfae', '#2b1b28', '#f5ebe2'], ['#b6502f', '#f5dcae', '#351509', '#f8eedb'], ['#2c3550', '#b9c0cf', '#1a2032', '#f1eee4']], kinds: ['Lozenges', 'Florets', 'Leaves', 'Stars', 'Lattice', 'Stripes'] },
  cloth: { name: 'Cloth and gilt', sets: [['#5a1d1c', '#d8b468', '#d8b468'], ['#1f3a30', '#d4b56c', '#d4b56c'], ['#1d2c47', '#d3b877', '#d3b877'], ['#2a2622', '#c9a55c', '#c9a55c'], ['#6d4a24', '#ecd29a', '#ecd29a'], ['#4a2b43', '#d9b87b', '#d9b87b'], ['#7b2d20', '#efd7a0', '#efd7a0']], kinds: ['Leaf', 'Rosette', 'Sun', 'Palm', 'Moon', 'Plain'] },
  marbled: { name: 'Marbled', sets: [['nonpareil', '#4a1f1a', '#e4c784', '#f3e9d2'], ['stone', '#1f2f2a', '#dcc48a', '#f3e9d2'], ['peacock', '#3b2314', '#dcb970', '#f3ecd8'], ['gelgit', '#221a20', '#d8bd86', '#f5ebe0'], ['spanish', '#5a2219', '#e2c88e', '#f2eee2'], ['ochre', '#3a1c14', '#e3c27a', '#f6eeda']], kinds: ['Leather spine', 'Leather corners'] },
  vellum: { name: 'Limp vellum', sets: [['#e9dcbd', '#7c2a1f', '#3a2a1c'], ['#e3d3ae', '#2c4569', '#34271b'], ['#ece2c8', '#4b4a2b', '#33291d']], kinds: ['Written title', 'Written with initial'] },
  monograph: { name: 'Monograph', sets: [['#1f2f4a', '#c9b27a', '#f3efe4'], ['#6b1f26', '#e3d6b8', '#f6efe2'], ['#31473a', '#d8cfa8', '#f3f0e2'], ['#3b3a3c', '#c8a45c', '#f2efe8'], ['#a8762a', '#2a1d10', '#fbf3e0'], ['#4b5d6b', '#e6dcc4', '#f5f2ea']], kinds: ['Band', 'Half', 'Plain'] },
  quarterly: { name: 'Quarterly', sets: [['#ffffff', '#c3161c', '#111111'], ['#f7f4ec', '#1f3f6b', '#111111'], ['#141414', '#e0b34c', '#f5f2ea'], ['#e8e2d2', '#c3161c', '#111111'], ['#d8472b', '#141414', '#fff6e6']], kinds: ['Great letter', 'Columns'] },
  modern: { name: 'Modern', sets: [['#e9e4d6', '#c4472d', '#1d1d1b', '#1f4e5f'], ['#d9e0d8', '#2f5d50', '#1b211e', '#d9a441'], ['#f0d9b5', '#1c3144', '#1a1a1a', '#a22c29'], ['#24303a', '#e6b450', '#f3efe4', '#c8553d'], ['#f2efe9', '#30343b', '#1b1b1b', '#b98b4e']], kinds: ['Circle', 'Arches', 'Waves', 'Steps'] },
};
const ORDER = ['paper', 'boards', 'cloth', 'marbled', 'monograph', 'boards', 'cloth', 'paper', 'marbled', 'quarterly', 'vellum', 'modern'];

/** The design that belongs to a document, with every choice filled in. */
export function coverOf(d) {
  const c = d.cover || {}, h = hash(d.hash || d.id); if (c.kind === 'own' || c.kind === 'front') return { kind: c.kind, v: c.v || 0 };
  const kind = DESIGNS[c.kind] ? c.kind : d.format === 'pdf' && (d.pages || 99) < 45 ? ['quarterly', 'monograph', 'paper'][h % 3] : ORDER[h % ORDER.length], D = DESIGNS[kind];
  return { kind, set: (c.set ?? (h >>> 5)) % D.sets.length, form: (c.form ?? (h >>> 11)) % D.kinds.length };
}
export const spineColours = d => { const c = coverOf(d); if (c.kind === 'own' || c.kind === 'front') { const h = hash(d.hash || d.id), l = [['#5a1d1c', '#ecd29a'], ['#1f3a30', '#ecd9a4'], ['#1d2c47', '#e6d3a3'], ['#efe6cf', '#3a2a1c'], ['#6d4a24', '#f3e0b4'], ['#2a2622', '#dcc08a'], ['#e9dcbd', '#5a1d1c'], ['#8f3a2a', '#f6e6c4']]; return l[h % l.length]; } const s = DESIGNS[c.kind].sets[c.set]; return c.kind === 'marbled' ? [s[1], s[2]] : c.kind === 'boards' ? [s[0], s[3]] : [s[0], s[2]]; };

/* ---------- pictures ---------- */
const urls = new Map();
export function usePicture(id, key, stamp) {
  const k = `${id}/${key}/${stamp || 0}`, [u, set] = useState(() => urls.get(k) || null);
  useEffect(() => { let on = true; if (!key) { set(null); return; } if (urls.has(k)) { set(urls.get(k)); return; } picture(id, key).then(r => { const v = r ? URL.createObjectURL(r.blob) : ''; urls.set(k, v); if (on) set(v); }, () => on && set('')); return () => { on = false; }; }, [k]); return u;
}

const ORN = { Leaf: '\ue004', Rosette: '\ue030', Sun: '\ue032', Palm: '\ue00b', Moon: '\ue031', Plain: '' }, TILE = { Lozenges: '\ue006', Florets: '\ue028', Leaves: '\ue003', Stars: '\ue02a', Lattice: '\ue020' };
const fit = (t, small) => { const w = Math.max(1, ...t.split(/[\s–—/-]+/).map(x => [...x].length)), n = [...t].length, a = n < 14 ? 13.5 : n < 26 ? 11.6 : n < 44 ? 9.8 : n < 70 ? 8.2 : n < 110 ? 7 : 6; return Math.min(a, 86 / (w * .56)) * (small || 1); };
const short = s => { s = (s || '').replace(/\s+/g, ' ').trim(); const m = /^(.{12,}?)(?:\s*[:;]\s|\s+[–—]\s+|\.\s+(?=\S))/.exec(s); return s.length > 60 && m ? m[1] : s.length > 120 ? s.slice(0, 116).replace(/\s+\S*$/, '') + ' …' : s; };
/** The surname, or all of a short name. */
export const nameOnSpine = a => { const f = (a || '').split(/\s*(?:,|;| and | & )\s*/)[0].trim(), w = f.split(' '); return w.length > 2 || f.length > 16 ? w.at(-1) : f; };

/** <Cover d={document} /> fills the width it is given; every measure inside follows that width. */
export function Cover({ d, spec, cls, ribbon }) {
  const c = spec || coverOf(d), pic = usePicture(d.id, c.kind === 'own' || c.kind === 'front' ? c.kind : null, c.v), title = short(d.title), author = (d.author || '').split(/\s*;\s*/).slice(0, 2).join(' · '), gone = pic === '' && (c.kind === 'own' || c.kind === 'front');
  const alt = `${d.title}${d.author ? ', ' + d.author : ''}`, silk = ribbon && d.frac > .004 && !d.finishedAt && html`<i class="silk-mark" style=${`--f:${d.frac}`}></i>`;
  if ((c.kind === 'own' || c.kind === 'front') && !gone) return html`<div class=${cx('cover pictured', cls)} role="img" aria-label=${alt}>${pic && html`<img src=${pic} alt="" draggable="false" />`}${silk}</div>`;
  const e = gone ? coverOf({ ...d, cover: null }) : c, D = DESIGNS[e.kind], s = D.sets[e.set], form = D.kinds[e.form], z = fit(title), rtl = /[\u0590-\u08ff]/.test(title) ? 'rtl' : null, T = html`<b class="ct" style=${`--z:${z}`} dir=${rtl}>${title}</b>`, A = author && html`<span class="ca" dir="auto">${author.length > 60 ? author.slice(0, 58) + '…' : author}</span>`;
  const vars = e.kind === 'marbled' ? `--p:url(${new URL(`../../assets/marble-${s[0]}.webp`, import.meta.url).href});--b:${s[1]};--c:${s[2]};--d:${s[3]}` : `--a:${s[0]};--b:${s[1]};--c:${s[2]};--d:${s[3] || s[1]}`;
  let in_ = null;
  switch (e.kind) {
    case 'paper': in_ = html`<div class="frame-a"></div>${form === 'Double frame' && html`<div class="frame-b"></div>`}${A}${T}<i class="co">${form === 'Rules' ? '\ue006' : '\ue003'}</i><small>Octavo</small>`; break;
    case 'boards': in_ = html`${form === 'Stripes' ? html`<div class="stripes"></div>` : html`<div class="tiles" aria-hidden="true">${(TILE[form] + '\u200b').repeat(150)}</div>`}<div class="label">${A}${T}</div>`; break;
    case 'cloth': in_ = html`<div class="weave"></div><div class="blind"></div>${T}${ORN[form] && html`<i class="co">${ORN[form]}</i>`}${A}`; break;
    case 'marbled': in_ = html`<div class="marble"></div><div class="leather"></div>${form === 'Leather corners' && html`<div class="corners"></div>`}<div class="label">${A}${T}</div>`; break;
    case 'vellum': in_ = html`<div class="skin"></div>${form === 'Written with initial' && !rtl && /^[A-Z]/.test(title) && html`<i class="great">${title[0]}</i>`}${T}${A}<div class="ties"></div>`; break;
    case 'monograph': in_ = html`${form !== 'Plain' && html`<div class="block"></div>`}${A}${T}<small>${d.year || ''}</small>`; break;
    case 'quarterly': in_ = html`<div class="mast"><span>${d.format === 'pdf' ? 'Papers' : 'Review'}</span><span>${d.year || ''}</span></div>${form === 'Great letter' ? html`<i class="great">${(title.match(/\p{L}/u) || ['O'])[0].toUpperCase()}</i>` : html`<div class="lines"></div>`}${T}${A}`; break;
    case 'modern': in_ = html`<div class="shape"></div>${T}${A}`; break;
  }
  return html`<div class=${cx('cover', 'c-' + e.kind, cls)} data-form=${e.form} style=${vars} role="img" aria-label=${alt}><div class="cover-in" aria-hidden="true">${in_}</div>${silk}</div>`;
}
/** Seen from the side, on a shelf. */
export function Spine({ d }) {
  const [bg, fg] = spineColours(d), h = hash(d.hash || d.id), thick = Math.round(Math.max(20, Math.min(62, 15 + Math.sqrt((d.words || 20000) / 1000) * 3.1))), tall = 78 + (h % 5) * 5, t = short(d.title), a = nameOnSpine(d.author), style = (h >>> 7) % 4;
  return html`<span class=${`spine s${style}`} style=${`--bg:${bg};--fg:${fg};--w:${thick}px;--h:${tall}%`}><span class="spine-title" style=${`--n:${Math.min(1, 26 / Math.max(12, t.length))}`} dir="auto">${t}</span>${a && thick > 22 && html`<span class="spine-name" dir="auto">${a}</span>`}</span>`;
}
