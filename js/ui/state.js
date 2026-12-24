/* What the reader has chosen: the room, the page, the type, the layout. Every choice is a signal that saves itself. */
import { setting, shelf, signal, computed, batch } from '../store/prefs.js';
import { TYPE, LAYOUT, PAGE, ROOMS, roomById, roomPage, pageById } from '../data/looks.js';
import { isDark } from '../reader/look.js';

const first = ROOMS[0];
export const ui = setting('ui', {
  room: first.id, lights: 'on', motion: true, ornament: true, density: 'calm', tint: null, face: null,            // tint: the reader's own interface colours { bg, fg, sheet, sfg, accent }
  view: 'covers', sort: 'recent', group: 'none',                                     // the library
  awake: true, keys: true, strip: 0, ink: 'saffron', hints: {}, sync: true, goal: 0,      // habits
}, { early: true });
export const type = setting('type', { ...TYPE, ...first.type }, { early: true });
export const layout = setting('layout', LAYOUT, { early: true });
export const page = setting('page', { ...PAGE, ...roomPage(first) }, { early: true });
export const night = setting('night', { ...PAGE, ...pageById('night') }, { early: true });

export const presets = shelf('preset'), papers = shelf('paper'), themes = shelf('theme'), cols = shelf('col'), faces = shelf('face');

/* ---------- lights ---------- */
/** What the device asks for; a page that shows this one inside itself may say so with data-theme. */
const mq = matchMedia('(prefers-color-scheme: dark)'), wish = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || t === 'light' ? t === 'dark' : mq.matches; }, device = signal(wish());
mq.addEventListener('change', () => { device.value = wish(); }); new MutationObserver(() => { device.value = wish(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
export const dark = computed(() => ui.value.lights === 'off' || (ui.value.lights === 'device' && device.value));
export const room = computed(() => dark.value ? 'midnight' : ui.value.room);
/** With the lights off a light page gives way to the night page, which is kept and changed separately. */
export const pageStore = computed(() => dark.value && !isDark(page.value.paper) ? night : page);
export const pageNow = computed(() => pageStore.value.value);
export const toggleLights = () => ui.set({ lights: dark.peek() ? 'on' : 'off' });

/* ---------- identities ---------- */
/** Moves into a room. With `dress`, the reading page and its type change to match. */
export function enter(id, dress) { const r = roomById(id); batch(() => { ui.set({ room: r.id, tint: null, ...(ui.peek().lights === 'off' ? { lights: 'on' } : {}) }); if (dress) { page.replace(roomPage(r)); type.replace({ ...r.type, arab: type.peek().arab }); } }); }
/** Everything that makes up the present appearance, for saving and for bringing back. */
export const snapshot = () => { const { room, tint, density, ornament, face } = ui.peek(); return { room, tint, density, ornament, face, page: page.peek(), type: type.peek(), layout: layout.peek() }; };
export function wear(t) { batch(() => { ui.set({ room: t.room, tint: t.tint || null, density: t.density || 'calm', ...(t.ornament === undefined ? {} : { ornament: t.ornament }), ...(t.face === undefined ? {} : { face: t.face }), ...(ui.peek().lights === 'off' ? { lights: 'on' } : {}) }); page.replace(t.page); type.replace(t.type); if (t.layout) layout.replace(t.layout); }); }

/* ---------- where we are ---------- */
const read = () => { const h = location.hash.replace(/^#/, ''), m = /^(book|shelf)-([a-z0-9]+)$/i.exec(h); return m ? { at: m[1], id: m[2] } : { at: ['library', 'notebook', 'log', 'appearance', 'preferences'].includes(h) ? h : 'home', id: null }; };
export const route = signal(read()); export const before = signal('home');
addEventListener('hashchange', () => { const was = route.peek(), now = read(); if (was.at !== 'book') before.value = was.at + (was.id ? '-' + was.id : ''); route.value = now; });
export const go = to => { const h = to === 'home' ? '' : to; if (location.hash.replace(/^#/, '') === h) { route.value = read(); return; } if (h) location.hash = h; else { history.pushState(null, '', location.pathname + location.search); dispatchEvent(new HashChangeEvent('hashchange')); } };
/** Opens a document, at its last place or at the given one. */
let aim = null; export const openBook = (id, at) => { aim = at ? { id, at } : null; go('book-' + id); }; export const takeAim = id => { const a = aim && aim.id === id ? aim.at : null; aim = null; return a; };

/** Hints appear once. */
export const hinted = k => !!ui.value.hints[k]; export const hint = k => { if (!ui.peek().hints[k]) ui.set({ hints: { ...ui.peek().hints, [k]: 1 } }); };
