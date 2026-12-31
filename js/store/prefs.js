/* Settings. Each is a signal that saves itself; the ones needed for the first paint are also kept in localStorage. */
import { signal, computed, effect, untracked, batch } from '../../vendor/signals.js';
import { db, uid } from './db.js';
import { tell, listen } from './bus.js';

const QUICK = 'octavo.look';
const quick = (() => { try { return JSON.parse(localStorage.getItem(QUICK)) || {}; } catch { return {}; } })();
const all = new Map(), timers = new Map();

function keep(key, value, t) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => { timers.delete(key); db.put('kv', { k: key, v: value, t }).then(() => tell('kv', key), e => console.warn('Setting not saved', key, e)); }, 250));
}
/** Writes anything still waiting. Called when the page is hidden. */
export function flushPrefs() { const l = [...timers]; timers.clear(); return Promise.all(l.map(([k, timer]) => { clearTimeout(timer); const p = all.get(k); return p && db.put('kv', { k, v: p.s.peek(), t: p.t }).then(() => tell('kv', k), () => {}); })); }

/** A signal holding an object of settings. `set({ part })` merges, `reset()` returns to the defaults. */
export function setting(key, defaults, { early = false } = {}) {
  const q = early && quick[key], s = signal({ ...defaults, ...(q ? q.v : {}) }), rec = { s, t: q ? q.t : 0, defaults };
  all.set(key, rec);
  const store = (v, t = Date.now()) => { rec.t = t; s.value = v; if (early) { quick[key] = { v, t }; try { localStorage.setItem(QUICK, JSON.stringify(quick)); } catch { /* full or blocked */ } } };
  rec.take = (v, t) => { if (t >= rec.t) store({ ...defaults, ...v }, t); };
  return {
    signal: s, get value() { return s.value; }, peek: () => s.peek(), defaults,
    set(part) { const v = { ...s.peek(), ...part }; store(v); keep(key, v, rec.t); },
    replace(v) { store({ ...defaults, ...v }); keep(key, s.peek(), rec.t); },
    reset(...names) { const v = { ...s.peek() }; for (const n of names.length ? names : Object.keys(defaults)) v[n] = defaults[n]; store(v); keep(key, v, rec.t); },
  };
}

/** Named things the reader makes: collections, saved looks, saved typography. Stored one per record as "<kind>:<id>". */
const shelves = new Map();
export function shelf(kind) {
  if (shelves.has(kind)) return shelves.get(kind);
  const s = signal([]), sort = l => l.filter(x => !x.x).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.ct || 0) - (b.ct || 0));
  const api = {
    list: s, find: id => s.value.find(x => x.id === id),
    async put(item) { const now = Date.now(), v = { ct: now, ...item, id: item.id || uid() }; await db.put('kv', { k: `${kind}:${v.id}`, v, t: now }); s.value = sort([...s.peek().filter(x => x.id !== v.id), v]); tell('kv', `${kind}:${v.id}`); return v; },
    async remove(id) { const v = s.peek().find(x => x.id === id); await db.put('kv', { k: `${kind}:${id}`, v: { id, x: Date.now() }, t: Date.now() }); s.value = s.peek().filter(x => x.id !== id); tell('kv', `${kind}:${id}`); return v; },
    take(v) { s.value = sort([...s.peek().filter(x => x.id !== v.id), v]); },
  };
  shelves.set(kind, api); return api;
}
function spread(rec) {
  const p = all.get(rec.k); if (p) { p.take(rec.v, rec.t || 0); return; }
  const i = rec.k.indexOf(':'); if (i > 0 && shelves.has(rec.k.slice(0, i))) shelves.get(rec.k.slice(0, i)).take(rec.v);
}

export async function loadPrefs() { const rows = await db.all('kv'); batch(() => { for (const r of rows) spread(r); }); }
/** A record that arrived from another tab, a backup or the account. */
export const takeKv = rec => spread(rec);
export const settingKeys = () => [...all.keys()];
listen(async ({ store, key }, other) => { if (other && store === 'kv') { const r = await db.get('kv', key); if (r) spread(r); } });

export { signal, computed, effect, untracked, batch };
