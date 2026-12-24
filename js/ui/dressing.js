/* The interface puts on its room: colours, typeface, ornament. */
import { faceOf, stack, mix, contrast, isDark } from '../reader/look.js';
import { ui, room, dark } from './state.js';

/** Moves a colour towards black or white until it can be read on the ground. */
export function readable(c, on, least = 4.5) { let k = c; const to = isDark(on) ? '#ffffff' : '#000000'; for (let i = 0; i < 20 && contrast(k, on) < least; i++) k = mix(k, to, .1); return k; }
const inkOn = c => contrast('#ffffff', c) >= contrast('#1a120c', c) ? '#ffffff' : '#1a120c', lift = c => isDark(c) ? mix(c, '#ffffff', .1) : '#ffffff';

/** The colours each room brings along (the same as in rooms.css), as a starting point for the reader's own. */
export const HOUSE = {
  library: { bg: '#2b190f', fg: '#ecdcbc', sheet: '#f2e6cc', sfg: '#35251a', accent: '#b98f45' }, journal: { bg: '#fffefb', fg: '#161616', sheet: '#ffffff', sfg: '#161616', accent: '#c0151b' },
  renaissance: { bg: '#ebddba', fg: '#302418', sheet: '#f6edd6', sfg: '#302418', accent: '#9a2a1e' }, study: { bg: '#f1f0ea', fg: '#22262d', sheet: '#ffffff', sfg: '#22262d', accent: '#23467a' },
  modern: { bg: '#fafaf6', fg: '#1c1f1d', sheet: '#ffffff', sfg: '#1c1f1d', accent: '#2c5b4e' }, midnight: { bg: '#1a1613', fg: '#dccfb8', sheet: '#27211b', sfg: '#dfd2bc', accent: '#c5a262' },
};
/** The colour of the wall behind everything. */
export function wall() { const t = ui.value.tint; return t && !dark.value ? t.bg : (HOUSE[room.value] || HOUSE.library).bg; }

/** The reader's own colours as custom properties. Accents that could not be read are moved until they can. */
export function tintVars(t) {
  const a = readable(t.accent, t.bg), b = readable(t.accent, t.sheet);
  return { '--g-bg': t.bg, '--g-fg': t.fg, '--g-accent': a, '--g-on': inkOn(a), '--g-second': a, '--g-lift': lift(t.bg), '--s-bg': t.sheet, '--s-fg': t.sfg, '--s-accent': b, '--s-on': inkOn(b), '--s-second': b, '--s-lift': lift(t.sheet) };
}
const NAMES = Object.keys(tintVars(HOUSE.library));

export function dressHouse() {
  const u = ui.value, r = room.value, e = document.documentElement, s = e.style, t = u.tint && !dark.value ? u.tint : null, bg = wall(), v = t ? tintVars(t) : {};
  Object.assign(e.dataset, { room: r, ornament: u.ornament === false ? 'off' : 'on', motion: u.motion === false ? 'off' : 'on', density: u.density || 'calm', panels: isDark(t ? t.sheet : HOUSE[r].sheet) ? 'dark' : 'light', tone: isDark(bg) ? 'dark' : 'light', own: t ? '1' : '0' });
  for (const k of NAMES) if (v[k]) s.setProperty(k, v[k]); else s.removeProperty(k);
  const f = u.face && faceOf(u.face); if (f) { s.setProperty('--u-font', stack(f)); s.setProperty('--u-size', `${(15.6 * Math.max(.9, Math.min(1.18, (.47 / f.xh) ** .7))).toFixed(1)}px`); } else { s.removeProperty('--u-font'); s.removeProperty('--u-size'); }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = bg;
}
