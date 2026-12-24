/* The reading log. Time is counted only while the page is visible and the reader is active, one record per day, document
 * and device, so that two devices never overwrite each other. */
import { signal, computed } from '../../vendor/signals.js';
import { db, uid } from './db.js';
import { tell } from './bus.js';

export const sessions = signal([]);
const DEVICE = (() => { try { let d = localStorage.getItem('octavo.device'); if (!d) localStorage.setItem('octavo.device', d = uid().slice(0, 8)); return d; } catch { return 'here'; } })();
export const device = DEVICE;
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export async function loadSessions() { sessions.value = await db.all('sessions'); }
/** Adds reading time (seconds) and distance (words) to today's record. */
export async function logReading(doc, secs, words) {
  const day = dayOf(), id = `${day}|${doc}|${DEVICE}`, now = Date.now();
  const r = await db.change('sessions', id, o => ({ id, doc, day, first: now, secs: 0, words: 0, ...o, ...{ secs: (o ? o.secs : 0) + secs, words: (o ? o.words : 0) + Math.max(0, words), last: now, t: now } }));
  sessions.value = [...sessions.peek().filter(s => s.id !== id), r]; tell('sessions', id);
}
export const secondsOn = computed(() => { const m = new Map(); for (const s of sessions.value) m.set(s.day, (m.get(s.day) || 0) + s.secs); return m; });
export const secondsFor = computed(() => { const m = new Map(); for (const s of sessions.value) m.set(s.doc, (m.get(s.doc) || 0) + s.secs); return m; });
export const totals = computed(() => sessions.value.reduce((n, s) => ({ secs: n.secs + s.secs, words: n.words + s.words }), { secs: 0, words: 0 }));
/** Days in a row with at least a minute of reading, counting back from today or yesterday. */
export const streak = computed(() => { let n = 0; const on = d => (secondsOn.value.get(dayOf(d)) || 0) >= 60, day = 864e5; let t = Date.now(); if (!on(t)) t -= day; while (on(t)) { n++; t -= day; } return n; });
/** Words per minute, measured over the reader's own sessions; a common value until there is enough to go by. */
export const pace = computed(() => { const l = sessions.value.filter(s => s.secs > 120 && s.words > 200), secs = l.reduce((n, s) => n + s.secs, 0), words = l.reduce((n, s) => n + s.words, 0); return secs > 900 ? Math.max(90, Math.min(600, words / secs * 60)) : 230; });
