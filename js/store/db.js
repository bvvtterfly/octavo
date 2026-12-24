/* A small promise layer over IndexedDB. Every write resolves only after its transaction has really been committed.
 *
 * If the browser refuses storage (some private windows do), the same interface runs in memory and `volatile` is true,
 * so the application can say plainly that nothing will be kept. */

const NAME = 'octavo', VERSION = 1;
const STORES = {
  docs: { keyPath: 'id' },                                  // one record per document: title, place, tags, look
  files: { keyPath: 'id' },                                 // the original file, untouched
  books: { keyPath: 'id' },                                 // the extracted model
  res: { keyPath: 'k', indexes: ['doc'] },                  // pictures and page crops
  marks: { keyPath: 'id', indexes: ['doc'] },               // highlights, notes, bookmarks
  sessions: { keyPath: 'id', indexes: ['doc'] },            // reading time, one record per day, document and device
  kv: { keyPath: 'k' },                                     // settings, presets, themes, collections
};

export class StorageError extends Error {
  constructor(cause) {
    const full = cause && (cause.name === 'QuotaExceededError' || /quota|disk|space/i.test(cause.message || ''));
    super(full ? 'This device has no room left for Octavo. Free some space, or remove documents you no longer need.' : 'The library on this device could not be written to.');
    this.name = 'StorageError'; this.full = !!full; this.cause = cause;
  }
}

const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

class Idb {
  volatile = false;
  #db = null; #opening = null;

  open() {
    if (this.#db) return Promise.resolve(this.#db);
    this.#opening ||= new Promise((ok, no) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        for (const [n, o] of Object.entries(STORES)) {
          if (r.result.objectStoreNames.contains(n)) continue;
          const s = r.result.createObjectStore(n, { keyPath: o.keyPath }); for (const i of o.indexes || []) s.createIndex(i, i);
        }
      };
      r.onsuccess = () => {
        const db = this.#db = r.result;
        db.onversionchange = () => { db.close(); this.#db = null; };
        db.onclose = () => { this.#db = null; };
        ok(db);
      };
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('blocked'));
    }).finally(() => { this.#opening = null; });
    return this.#opening;
  }

  /** Runs fn(stores) in one transaction. Phones drop the connection in the background; one silent retry covers that. */
  async tx(names, mode, fn, retry = true) {
    let db, t;
    try { db = await this.open(); t = db.transaction(names, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); }
    catch (e) { this.#db = null; if (retry) return this.tx(names, mode, fn, false); throw new StorageError(e); }
    const finished = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = () => no(t.error || new Error('aborted')); t.onerror = e => { e.preventDefault?.(); }; });
    let out;
    try { out = await fn(n => t.objectStore(n || [].concat(names)[0])); }
    catch (e) { try { t.abort(); } catch { /* already over */ } finished.catch(() => {}); if (retry && /lost|closing|InvalidState/i.test(String(e && (e.name + e.message)))) { this.#db = null; return this.tx(names, mode, fn, false); } throw e instanceof StorageError ? e : new StorageError(e); }
    try { await finished; } catch (e) { throw new StorageError(e); }
    return out;
  }

  get(store, key) { return this.tx(store, 'readonly', s => done(s().get(key))); }
  all(store) { return this.tx(store, 'readonly', s => done(s().getAll())); }
  keys(store) { return this.tx(store, 'readonly', s => done(s().getAllKeys())); }
  of(store, doc) { return this.tx(store, 'readonly', s => done(s().index('doc').getAll(doc))); }
  keysOf(store, doc) { return this.tx(store, 'readonly', s => done(s().index('doc').getAllKeys(doc))); }
  put(store, ...values) { return this.tx(store, 'readwrite', s => { for (const v of values) s().put(v); }); }
  del(store, ...keys) { return this.tx(store, 'readwrite', s => { for (const k of keys) s().delete(k); }); }
  /** Several stores at once, all or nothing: { store: [values] }, deletions as { store: { del: [keys] } }. */
  write(plan) { return this.tx(Object.keys(plan), 'readwrite', s => { for (const [n, v] of Object.entries(plan)) { if (Array.isArray(v)) for (const x of v) s(n).put(x); else for (const k of v.del || []) s(n).delete(k); } }); }
  /** Reads a record, lets fn change it, writes it back, without another tab slipping in between. */
  change(store, key, fn) { return this.tx(store, 'readwrite', async s => { const v = await done(s().get(key)); const n = fn(v); if (n) s().put(n); return n; }); }
  /** The same for several records in one go. fn(record, key) returns the new record, or nothing to leave it. Returns the new ones. */
  changeAll(store, keys, fn) { return this.tx(store, 'readwrite', async s => { const out = []; for (const k of keys) { const n = fn(await done(s().get(k)), k); if (n) { s().put(n); out.push(n); } } return out; }); }
}

class Memory {
  volatile = true;
  #m = new Map(Object.keys(STORES).map(n => [n, new Map()]));
  async open() {}
  #copy(v) { return v === undefined ? v : structuredClone(v); }
  async get(s, k) { return this.#copy(this.#m.get(s).get(k)); }
  async all(s) { return [...this.#m.get(s).values()].map(v => this.#copy(v)); }
  async keys(s) { return [...this.#m.get(s).keys()]; }
  async of(s, d) { return (await this.all(s)).filter(v => v.doc === d); }
  async keysOf(s, d) { return [...this.#m.get(s)].filter(([, v]) => v.doc === d).map(([k]) => k); }
  async put(s, ...vs) { for (const v of vs) this.#m.get(s).set(v[STORES[s].keyPath], this.#copy(v)); }
  async del(s, ...ks) { for (const k of ks) this.#m.get(s).delete(k); }
  async write(plan) { for (const [n, v] of Object.entries(plan)) { if (Array.isArray(v)) await this.put(n, ...v); else await this.del(n, ...(v.del || [])); } }
  async change(s, k, fn) { const n = fn(this.#copy(this.#m.get(s).get(k))); if (n) await this.put(s, n); return n; }
  async changeAll(s, keys, fn) { const out = []; for (const k of keys) { const n = await this.change(s, k, v => fn(v, k)); if (n) out.push(n); } return out; }
}

export let db = new Idb();

/** Call once at start. Resolves to true if storage is durable, false if this session runs in memory. */
export async function openStorage() {
  try { await db.open(); const probe = { k: '~probe', v: 1 }; await db.put('kv', probe); await db.del('kv', '~probe'); return true; }
  catch (e) { console.warn('Storage unavailable, running in memory:', e); db = new Memory(); return false; }
}

/** Asks the browser not to evict the library. Browsers decide silently; the answer is shown in Settings. */
export async function askToPersist() { try { return (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch { return false; } }
export async function usage() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; } }

export const uid = () => { const a = crypto.getRandomValues(new Uint8Array(12)); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join(''); };

/** A fingerprint of the file, to recognise it when it is imported twice or on another device. */
export async function fingerprint(bytes) {
  if (globalThis.crypto && crypto.subtle) { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); return Array.from(d.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join(''); }
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 2654435761); b = Math.imul(b ^ bytes[i], 1597334677); }      // plain http has no crypto.subtle
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 'x' + (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0') + bytes.length.toString(16);
}
