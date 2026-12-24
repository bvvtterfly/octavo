/* The house around the books: walls, doors, and the way from one room to the next. */
import { html, cx, render, effect, useRef, useLayoutEffect, useEffect, useState, useErrorBoundary } from './h.js';
import { Icon, Emblem } from './icons.js';
import { IconBtn, Voices, Btn, toast } from './parts.js';
import { ui, route, go, room, dark, toggleLights } from './state.js';
import { Home } from './home.js';
import { Library } from './library.js';
import { Notebook } from './notebook.js';
import { Log } from './log.js';
import { Appearance } from './appearance.js';
import { Preferences } from './preferences.js';
import { Reader } from './reader.js';
import { DropZone, Jobs, pickFiles } from './importer.js';
import { wearFaces } from './faces.js';
import { startMirror, mirror } from '../store/sync.js';
import { db, openStorage, askToPersist } from '../store/db.js';
import { loadPrefs, flushPrefs } from '../store/prefs.js';
import { loadLibrary, docs } from '../store/library.js';
import { loadMarks } from '../store/marks.js';
import { loadSessions } from '../store/sessions.js';
import { faceOf, stack, mix, contrast, isDark } from '../reader/look.js';

/* ---------- the interface wears its room ---------- */
/** Moves a colour towards black or white until it can be read on the ground. */
export function readable(c, on, least = 4.5) { let k = c; const to = isDark(on) ? '#ffffff' : '#000000'; for (let i = 0; i < 20 && contrast(k, on) < least; i++) k = mix(k, to, .1); return k; }
const inkOn = c => contrast('#ffffff', c) >= contrast('#1a120c', c) ? '#ffffff' : '#1a120c';
const GROUND = { library: '#2b190f', journal: '#fffefb', renaissance: '#ebddba', study: '#f1f0ea', modern: '#fafaf6', midnight: '#1a1613' };
export function wall() { const t = ui.value.tint; return t && !dark.value ? t.bg : GROUND[room.value] || GROUND.library; }
function dressHouse() {
  const u = ui.value, r = room.value, e = document.documentElement, s = e.style, t = u.tint && !dark.value ? u.tint : null, bg = wall();
  Object.assign(e.dataset, { room: r, ornament: u.ornament === false ? 'off' : 'on', motion: u.motion === false ? 'off' : 'on', density: u.density || 'calm', tone: isDark(bg) ? 'dark' : 'light', own: t ? '1' : '0' });
  const put = (k, v) => v ? s.setProperty(k, v) : s.removeProperty(k), a = t && readable(t.accent, t.bg), b = t && readable(t.accent, t.sheet);
  put('--g-bg', t && t.bg); put('--g-fg', t && t.fg); put('--g-accent', a); put('--g-on', t && inkOn(a)); put('--s-bg', t && t.sheet); put('--s-fg', t && t.sfg); put('--s-accent', b); put('--s-on', t && inkOn(b)); put('--g-second', a); put('--s-second', b); const lift = c => isDark(c) ? mix(c, '#ffffff', .1) : '#ffffff'; put('--s-lift', t && lift(t.sheet)); put('--g-lift', t && lift(t.bg));
  const f = u.face && faceOf(u.face); put('--u-font', f && stack(f)); put('--u-size', f && `${(15.6 * Math.max(.9, Math.min(1.18, (.47 / f.xh) ** .7))).toFixed(1)}px`);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = bg;
}

/* ---------- the way around ---------- */
const NAV = [['home', 'Home', 'lamp'], ['library', 'Library', 'books'], ['notebook', 'Notebook', 'quill'], ['log', 'Log', 'glass']];
const PAGES = { home: Home, library: Library, shelf: Library, notebook: Notebook, log: Log, appearance: Appearance, preferences: Preferences };
const tops = new Map();
export const search = () => { go('library'); setTimeout(() => { const f = document.querySelector('.lib-tools input'); if (f) f.focus(); }, 60); };

function Shell({ r }) {
  const hall = useRef(), key = r.at + (r.id || ''), at = r.at === 'shelf' ? 'library' : r.at, Page = PAGES[r.at] || Home, [raised, setRaised] = useState(false);
  useLayoutEffect(() => { const t = tops.get(key) || 0; hall.current.scrollTop = t; setRaised(t > 8); }, [key]);
  useEffect(() => { const k = e => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !document.querySelector('dialog[open]') && !(e.target.closest && e.target.closest('input, textarea'))) { e.preventDefault(); search(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return html`<div class="house" data-at=${r.at}><header class=${cx('masthead', raised && 'raised')}><a class="wordmark" href="#home" onClick=${e => { e.preventDefault(); if (r.at === 'home') hall.current.scrollTo({ top: 0, behavior: 'smooth' }); else go('home'); }} aria-label="Octavo, home"><${Emblem} size="30" /><span>Octavo</span></a><nav class="doors" aria-label="Rooms">${NAV.map(([k, l]) => html`<button type="button" class=${at === k ? 'on' : ''} aria-current=${at === k ? 'page' : undefined} onClick=${() => go(k)}>${l}</button>`)}</nav><span class="grow"></span>
      <${IconBtn} icon="search" label="Search the library" cls="only-wide" onClick=${search} /><${IconBtn} icon="plus" label="Add documents" cls="only-wide" onClick=${() => pickFiles(r.at === 'shelf' ? { cols: [r.id] } : {})} /><${IconBtn} icon=${dark.value ? 'sun' : 'moon'} label=${dark.value ? 'Lights on' : 'Lights off'} onClick=${toggleLights} /><${IconBtn} icon="brush" label="Appearance" on=${r.at === 'appearance'} onClick=${() => go('appearance')} /><${IconBtn} icon="sliders" label="Preferences" on=${r.at === 'preferences'} onClick=${() => go('preferences')} /></header>
    <main class="hall scrolls" ref=${hall} tabindex="-1" onScroll=${e => { const t = e.currentTarget.scrollTop; tops.set(key, t); if ((t > 8) !== raised) setRaised(t > 8); }}><${Standing} />${html`<${Page} key=${key} shelf=${r.id} />`}</main>
    <nav class="tab-bar" aria-label="Rooms">${NAV.map(([k, l, i], n) => html`${n === 2 && html`<button type="button" class="tab add" onClick=${() => pickFiles(r.at === 'shelf' ? { cols: [r.id] } : {})}><span class="add-disc"><${Icon} name="plus" size="24" /></span><span>Add</span></button>`}<button type="button" class=${cx('tab', at === k && 'on')} aria-current=${at === k ? 'page' : undefined} onClick=${() => { if (at === k && r.at === k) hall.current.scrollTo({ top: 0, behavior: 'smooth' }); else go(k); }}><${Icon} name=${i} size="25" /><span>${l}</span></button>`)}</nav></div>`;
}
/** What must be known at all times: that nothing is being kept, or that space has run out. */
function Standing() { return db.volatile ? html`<div class="standing"><${Icon} name="warn" size="20" /><p><strong>Nothing can be kept in this window.</strong> The browser refuses storage here, as private windows do. You can read, but documents and notes will be gone when it closes. Save a backup under Preferences before you leave.</p></div>` : null; }

function Fallen({ error, again }) {
  return html`<div class="fallen"><div class="fallen-card leafy"><${Icon} name="warn" size="34" /><h1>This page stumbled</h1><p>Your documents and notes are safe; they are saved as you go. If it happens again, open Preferences and save a backup.</p><p class="hint">${String(error && error.message || error)}</p><div class="row center"><${Btn} kind="primary" onClick=${again}>Try again<//><${Btn} onClick=${() => { go('home'); again(); }}>Home<//></div></div></div>`;
}
function App() {
  const [error, reset] = useErrorBoundary(e => { console.error(e); }), r = route.value;
  useEffect(() => { const d = r.at === 'book' && docs.value.get(r.id); document.title = d ? `${d.title} – Octavo` : 'Octavo'; }, [r.at, r.id]);
  if (error) return html`<${Fallen} error=${error} again=${reset} /><${Voices} />`;
  return html`${r.at === 'book' ? html`<${Reader} key=${r.id} id=${r.id} />` : html`<${Shell} r=${r} />`}<${Jobs} /><${DropZone} /><${Voices} />`;
}

/* ---------- opening the door ---------- */
export async function boot(root) {
  effect(dressHouse); const kept = await openStorage(); await loadPrefs(); await Promise.all([loadLibrary(), loadMarks(), loadSessions(), wearFaces()]);
  root.textContent = ''; render(html`<${App} />`, root); if (kept) askToPersist(); startMirror().catch(e => console.warn('No account storage', e));
  const save = () => { if (document.hidden) { flushPrefs(); mirror.push(); } }; document.addEventListener('visibilitychange', save); addEventListener('pagehide', () => flushPrefs());
  addEventListener('unhandledrejection', e => { if (e.reason && e.reason.name === 'StorageError') toast(e.reason.message, { kind: 'bad', ms: 9000 }); });
}
