/* The reading log. Time is counted only while the page is visible and the reader is active, one record per day, document
 * and device, so that two devices never overwrite each other. */
import { signal, computed } from '../../vendor/signals.js';
import { db, uid } from './db.js';
import { tell, listen } from './bus.js';

export const sessions = signal([]);
const DEVICE = (() => { try { let d = localStorage.getItem('octavo.device'); if (!d) localStorage.setItem('octavo.device', d = uid().slice(0, 8)); return d; } catch { return uid().slice(0, 8); } })();
export const device = DEVICE;
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

listen(async ({ store, key }, other) => { if (other && store === 'sessions') { const s = await db.get('sessions', key); if (s) sessions.value = [...sessions.peek().filter(x => x.id !== key), s]; } });
export async function loadSessions() { sessions.value = await db.all('sessions'); }
/** Adds reading time (seconds) and distance (words) to today's record. */
export async function logReading(doc, secs, words) {
  const day = dayOf(), id = `${day}|${doc}|${DEVICE}`, now = Date.now();
  const r = await db.change('sessions', id, o => ({ id, doc, day, first: now, secs: 0, words: 0, ...o, ...{ secs: (o ? o.secs : 0) + secs, words: (o ? o.words : 0) + Math.max(0, words), last: now, t: now } }));
  sessions.value = [...sessions.peek().filter(s => s.id !== id), r]; tell('sessions', id);
}
/** Days that arrive from other devices, or again from this one: a day only ever grows. */
export async function takeSessions(list) { const by = new Map(list.map(s => [s.id, s])), l = await db.changeAll('sessions', [...by.keys()], (mine, id) => { const s = by.get(id); return !mine || s.secs > mine.secs ? { ...mine, ...s } : null; }); if (l.length) { const m = new Map(sessions.peek().map(s => [s.id, s])); for (const s of l) m.set(s.id, s); sessions.value = [...m.values()]; } return l; }
/** Reading time follows a document whose record was joined with another. */
export async function moveSessions(from, to) { const l = await db.of('sessions', from); if (!l.length) return; await takeSessions(l.map(s => ({ ...s, id: s.id.replace(from, to), doc: to }))); await db.del('sessions', ...l.map(s => s.id)); sessions.value = sessions.peek().filter(s => s.doc !== from); tell('sessions', to); }
export const secondsOn = computed(() => { const m = new Map(); for (const s of sessions.value) m.set(s.day, (m.get(s.day) || 0) + s.secs); return m; });
export const secondsFor = computed(() => { const m = new Map(); for (const s of sessions.value) m.set(s.doc, (m.get(s.doc) || 0) + s.secs); return m; });
export const wordsFor = computed(() => { const m = new Map(); for (const s of sessions.value) m.set(s.doc, (m.get(s.doc) || 0) + s.words); return m; });
export const totals = computed(() => sessions.value.reduce((n, s) => ({ secs: n.secs + s.secs, words: n.words + s.words }), { secs: 0, words: 0 }));
/** Days in a row with at least a minute of reading, counting back from today or yesterday. */
export const streak = computed(() => { let n = 0; const on = d => (secondsOn.value.get(dayOf(d)) || 0) >= 60, day = 864e5; let t = Date.now(); if (!on(t)) t -= day; while (on(t)) { n++; t -= day; } return n; });
/** The longest such run there has been. */
export const longest = computed(() => { let best = 0, n = 0, last = 0; for (const t of [...secondsOn.value].filter(x => x[1] >= 60).map(x => Date.parse(x[0] + 'T12:00')).sort((a, b) => a - b)) { n = Math.round((t - last) / 864e5) === 1 ? n + 1 : 1; best = Math.max(best, n); last = t; } return best; });
/** Words per minute, measured over the reader's own sessions; a common value until there is enough to go by. */
export const pace = computed(() => { const l = sessions.value.filter(s => s.secs > 120 && s.words > 200), secs = l.reduce((n, s) => n + s.secs, 0), words = l.reduce((n, s) => n + s.words, 0); return secs > 900 ? Math.max(90, Math.min(600, words / secs * 60)) : 230; });
