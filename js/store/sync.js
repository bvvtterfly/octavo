/* The copy in the reader's account, when Octavo runs inside Claude. Every device works on its own storage and never waits
 * for the account; this module compares the two and carries over whatever is newer, in both directions.
 *
 *   lists/docs/<id>         { t, d, posT, p }   details and place of a document, each with its own time
 *   lists/marks/<dev>-<n>   { m: { id: … } }    highlights, notes, bookmarks: a page of them per device, changed one by one
 *   lists/log/<dev>-<month> { r }               reading time; every device writes only its own
 *   lists/kv/<key>          { t, v }            settings (for small and for large screens), presets, collections, fonts
 *
 * Contents travel as JSON text, so a field that was removed is really gone. The files themselves go to the file store. */
import { signal, computed, effect, untracked } from '../../vendor/signals.js';
import { db } from './db.js';
import { listen } from './bus.js';
import { facility, hosted } from './host.js';
import { docs, patch, adopt, joinTwins, onAbsent, onNoPicture } from './library.js';
import { marks, takeMarks } from './marks.js';
import { device, takeSessions } from './sessions.js';
import { takeKv, settingKeys } from './prefs.js';
import { joinDocs, halves, whole, stable } from './merge.js';

/** state: none, opening, on, late (cannot be reached at the moment), lost (refused for this visit), paused, full. */
export const account = signal({ state: 'none' });
const say = c => { account.value = { ...account.peek(), ...c }; };
/** What has not been sent yet. */ export const waiting = signal(0); /** The file on its way: { name, p, left } */ export const carrying = signal(null);
export const inAccount = d => !!(d.file && d.file.parts);
/** Documents whose file is on this device only. */
export const unkept = computed(() => [...docs.value.values()].filter(d => !d.purged && !d.deletedAt && d.state !== 'away' && d.state !== 'importing' && !inAccount(d)));

const SIZE = Math.min(screen.width, screen.height) < 600 ? 'small' : 'wide', SKIP = /^(~|pw:|pages:|up:|backup$|account$)/, OUT = ['revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'invalid_argument', 'transform_error'];
const settle = id => { const d = docs.peek().get(id); return d && d.into || id; }, pause = ms => new Promise(r => setTimeout(r, ms)), far = { docs: new Map(), marks: new Map(), log: new Map(), kv: new Map() }, home = new Map(), sure = new Set(), dirty = new Set(), due = new Map();
let D = null, F = null, root = '', on = false, offs = [], timer = 0, busy = false, patience = 0, refused = 0, sync = null, wantFiles = null;
const list = n => D.collection(root + n);

/* ---------- hearing ---------- */
const HEAR = {
  async docs(l) { const n = []; for (const s of l) { const v = s.data(), o = far.docs.get(s.id); far.docs.set(s.id, v); if (!o || o.d !== v.d || o.p !== v.p) try { n.push({ ...whole(v), id: s.id }); } catch { /* unreadable: ours will replace it */ } } if (n.length) await adopt(n); },
  async marks(l) { const n = []; for (const s of l) { const m = s.data().m || {}, o = far.marks.get(s.id) || {}; far.marks.set(s.id, m); for (const [id, v] of Object.entries(m)) if (o[id] !== v) { home.set(id, s.id); try { n.push(JSON.parse(v)); } catch { /* unreadable */ } } } if (n.length) await takeMarks(n); },
  async log(l) { const n = []; for (const s of l) { const r = s.data().r || '[]'; if (far.log.get(s.id) === r) continue; far.log.set(s.id, r); const dev = s.id.slice(0, s.id.lastIndexOf('-')); try { for (const [day, was, secs, words, first, last] of JSON.parse(r)) { const doc = settle(was); n.push({ id: `${day}|${doc}|${dev}`, doc, day, secs, words, first, last, t: last }); } } catch { /* unreadable */ } } if (n.length) await takeSessions(n); },
  async kv(l) {
    for (const s of l) { const v = s.data(), o = far.kv.get(s.id); far.kv.set(s.id, v); if (o && o.v === v.v) continue; const [key, size] = s.id.split('~'), guess = size && size !== SIZE;      // on a new device, the look of the other kind of screen serves as a first suggestion
      if (guess && (far.kv.has(`${key}~${SIZE}`) || l.some(x => x.id === `${key}~${SIZE}`))) continue; const mine = await db.get('kv', key); if (mine && (guess || (mine.t || 0) >= (v.t || 0))) continue; let val; try { val = JSON.parse(v.v); } catch { continue; } if (key === 'ui') val = { ...val, sync: true }; const rec = { k: key, v: val, t: guess ? 1 : v.t }; await db.put('kv', rec); takeKv(rec); if (/^face:/.test(key)) fonts(val); }
  },
};
let hearing = Promise.resolve();
function follow(name) {
  let off = () => {}, tries = 0, again = 0; const start = () => {
    off = list(name).onSnapshot(s => { tries = 0; const l = s.docs.filter(x => x.exists !== false && x.data()), real = !s.metadata.fromCache; hearing = hearing.then(() => HEAR[name](l)).catch(e => console.warn('account', name, e)).then(() => { if (real && !sure.has(name)) { sure.add(name); compare(name); } if (sure.size === 4) { patience = 0; if (['opening', 'late'].includes(account.peek().state)) say({ state: 'on' }); } }); },
      e => { if (fell(e, true)) again = setTimeout(start, Math.min(300e3, 8000 * 2 ** tries++)); });
  }; start(); offs.push(() => { clearTimeout(again); off(); });
}
/** What to do with a refusal. Returns after how many milliseconds it is worth trying again, or 0 for not at all. */
function fell(e, hearing) {
  const c = e && e.code; console.warn('account:', c || e, e && e.message || ''); if (c === 'quota_exceeded') { say({ state: 'full' }); return 600e3; }
  if (OUT.includes(c) && (hearing || c !== 'invalid_argument' || ++refused > 2)) { stop(); say({ state: 'lost' }); return 0; } if (c === 'invalid_argument') return 1;                                  // one entry that does not fit must not stop the others
  if (account.peek().state === 'on') say({ state: 'late' }); return Math.min(300e3, 5000 * 2 ** patience++);
}

/* ---------- telling ---------- */
/** Everything on this device that the account lacks or knows only in an older version. */
async function compare(name) {
  if (name === 'docs') { await joinTwins(); for (const d of docs.peek().values()) later('docs/' + d.id, 300); }
  if (name === 'marks') { for (const m of marks.peek().values()) note(m.id); }
  if (name === 'log') later('log', 2000);
  if (name === 'kv') for (const k of await db.keys('kv')) if (!SKIP.test(k)) later('kv/' + k, 600);
  if (name === 'docs') files();
}
const note = id => { const m = marks.peek().get(id), h = home.get(id); if (m && !(h && far.marks.get(h) && far.marks.get(h)[id] === text(m))) { dirty.add(id); later('marks', 900); } };
const text = m => stable(m.q && m.q.length > 12000 ? { ...m, q: m.q.slice(0, 12000), cut: 1 } : m);
let hurry = 0;
function later(key, ms) { if (!on) return; const at = Date.now() < hurry ? 0 : Date.now() + ms; if (!due.has(key) || due.get(key) > at) due.set(key, at); waiting.value = due.size; clearTimeout(timer); timer = setTimeout(run, Math.max(0, Math.min(...due.values()) - Date.now()) + 20); }
listen(({ store, key }, other) => {
  if (!on || other) return;                                          // the window in which something changed sends it
  if (store === 'marks') note(key); else if (store === 'sessions') later('log', 45e3); else if (store === 'kv') { if (!SKIP.test(key)) later('kv/' + key, 2500); }
  else if (store === 'docs') { const d = docs.peek().get(key), f = far.docs.get(key); if (!d || (d.state === 'importing' && !f)) return; later('docs/' + key, f && (d.t || 0) === (f.t || 0) && (d.posT || 0) !== (f.posT || 0) ? 20e3 : 1500); if (!d.state && !inAccount(d)) files(); }
});
async function run() {
  if (busy || !on) return; busy = true; clearTimeout(timer);
  try { for (;;) { const now = Date.now(), k = [...due].filter(x => x[1] <= now).sort((a, b) => a[1] - b[1])[0]; if (!k || !on) break; due.delete(k[0]); try { if (await send(k[0])) await pause(due.size > 20 ? 120 : 0); patience = refused = 0; if (['late', 'full'].includes(account.peek().state) && sure.size === 4) say({ state: 'on' }); } catch (e) { const ms = fell(e); if (!ms) break; if (ms === 1) continue; due.set(k[0], 0); for (const x of due.keys()) due.set(x, Math.max(due.get(x), Date.now() + ms)); break; } } }
  finally { busy = false; waiting.value = due.size; if (on && due.size) { clearTimeout(timer); timer = setTimeout(run, Math.max(30, Math.min(...due.values()) - Date.now() + 20)); } }
}
/** The account's version of one entry, asked for by name when the list has not been heard in full yet. */
async function theirs(name, id) { const m = far[name]; if (!m.has(id) && !sure.has(name)) { const s = await list(name).doc(id).get(); if (s.exists) await (hearing = hearing.then(() => HEAR[name]([s]))); else if (s.metadata.fromCache) throw { code: 'unavailable', message: 'not reached yet' }; } return m.get(id); }
const PUT = {
  async docs(id) {
    const f = await theirs('docs', id), mine = await db.get('docs', id); if (!mine || mine.state === 'importing') return false; const now = halves(f ? joinDocs(mine, { ...whole(f), id }) : mine); if (f && f.d === now.d && f.p === now.p) return clean(mine);
    const ref = list('docs').doc(id); if (!f) await ref.set(now); else await ref.update({ ...(f.d !== now.d ? { t: now.t, d: now.d } : {}), ...(f.p !== now.p ? { posT: now.posT, p: now.p } : {}) }); far.docs.set(id, now); await clean(mine); return true;
  },
  async marks() {
    const l = [...dirty].map(id => marks.peek().get(id)).filter(Boolean); if (!l.length) return false; const plan = new Map(); let n = 0; while (weight(`${device}-${n}`) > 170e3) n++;
    for (const m of l) { const h = home.get(m.id); let s = h && far.marks.has(h) && weight(h) < 235e3 ? h : null; if (!s) { s = `${device}-${n}`; const p = plan.get(s); if (p && p.size > 170e3) s = `${device}-${++n}`; } const p = plan.get(s) || { m: {}, size: weight(s) }, v = text(m); p.m[m.id] = v; p.size += v.length + 30; plan.set(s, p); }
    for (const [s, p] of plan) { const f = await theirs('marks', s), ref = list('marks').doc(s); if (f) await ref.update({ m: p.m }); else await ref.set({ m: p.m }); far.marks.set(s, { ...f, ...p.m }); for (const [id, v] of Object.entries(p.m)) { home.set(id, s); const now = marks.peek().get(id); if (now && text(now) === v) dirty.delete(id); } } if (dirty.size) later('marks', 1200); return true;
  },
  async log() {
    const by = new Map(); for (const s of await db.all('sessions')) if (s.id.endsWith('|' + device)) { const k = `${device}-${s.day.slice(0, 7).replace('-', '')}`; by.set(k, [...(by.get(k) || []), [s.day, s.doc, Math.round(s.secs), Math.round(s.words), s.first, s.last]]); }
    let sent = false; for (const [k, rows] of by) { const r = JSON.stringify(rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)); if (await theirs('log', k) === r) continue; await list('log').doc(k).set({ r }); far.log.set(k, r); sent = true; } return sent;
  },
  async kv(key) {
    const id = settingKeys().includes(key) ? `${key}~${SIZE}` : key, f = await theirs('kv', id), mine = await db.get('kv', key); if (!mine || mine.local || (mine.t || 0) <= 1) return false; if (/^face:/.test(key) && !mine.v.x) await fontFiles(mine.v); const rec = await db.get('kv', key), v = stable(rec.v); if (f && ((f.t || 0) > (rec.t || 0) || f.v === v)) return false; await list('kv').doc(id).set({ t: rec.t || 0, v }); far.kv.set(id, { t: rec.t || 0, v }); return true;
  },
};
const weight = s => { const m = far.marks.get(s); return m ? Object.values(m).reduce((n, v) => n + v.length + 30, 0) : 0; };
const send = key => { const i = key.indexOf('/'); return i < 0 ? PUT[key]() : PUT[key.slice(0, i)](key.slice(i + 1)); };
/** Files of documents that were removed for good leave the account too. */
async function clean(d) { if (!F || !d.purged || !d.drop) return false; for (const id of d.drop) await F.delete(id); await patch(d.id, { drop: undefined }, { touch: false }); return true; }

/* ---------- the files themselves ---------- */
const PART = 22 << 20, PDF_MAX = 31 << 20;
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }, bin = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
/** PDFs are stored as they are. The store takes no EPUB or Word files, so these, and anything very large, travel inside JSON. */
async function upload(blob, name, type, seen = () => {}, done = []) {
  if (type === 'application/pdf' && blob.size <= PDF_MAX) { const r = await F.upload(blob, { type }); return { parts: [r.id], size: blob.size }; }
  const n = Math.ceil(blob.size / PART), parts = [...done]; for (let i = parts.length; i < n; i++) { const u = new Uint8Array(await blob.slice(i * PART, (i + 1) * PART).arrayBuffer()), r = await F.upload(new Blob([JSON.stringify({ octavo: 1, name, part: i + 1, of: n, data: b64(u) })], { type: 'application/json' }), { type: 'application/json' }); parts.push(r.id); await seen(parts, (i + 1) / n); } return { parts, size: blob.size, json: 1 };
}
async function download(f, progress = () => {}) {
  const out = []; let got = 0; const all = f.size * (f.json ? 1.37 : 1); for (const id of f.parts) { const r = await fetch('/_blob/' + id); if (!r.ok) throw Object.assign(new Error(r.status === 404 ? 'The account no longer has this file. Choose it once more, and your place, highlights and notes will be waiting in it.' : 'The file could not be fetched from your account just now. Please try again in a moment.'), { code: r.status === 404 ? 'absent' : 'late' }); let u; if (r.body && r.body.getReader) { const rd = r.body.getReader(), l = []; for (;;) { const { done, value } = await rd.read(); if (done) break; l.push(value); got += value.length; progress(Math.min(.99, got / all)); } u = new Uint8Array(await new Blob(l).arrayBuffer()); } else u = new Uint8Array(await r.arrayBuffer()); out.push(f.json ? bin(JSON.parse(new TextDecoder().decode(u)).data) : u); }
  if (out.length === 1) return out[0]; const u = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of out) { u.set(x, o); o += x.length; } return u;
}
onAbsent(async (d, progress) => { if (!inAccount(d)) return null; try { return await download(d.file, progress); } catch (e) { if (e.code === 'absent') await patch(d.id, { file: { gone: Date.now() } }); throw e; } });
onNoPicture(async (d, key) => { const r = await fetch('/_blob/' + d.pics[key]); return r.ok ? r.blob() : null; });

let moving = false, stopFiles = false;
/** Carries files into the account, one after the other, the most recently used first. */
async function files() {
  if (moving || !F || !on || stopFiles || !wantFiles()) return; moving = true; const failed = new Set();
  try {
    for (;;) {
      if (!on || !wantFiles()) break; const l = unkept.peek().filter(d => !failed.has(d.id)).sort((a, b) => (b.openedAt || b.addedAt) - (a.openedAt || a.addedAt)), d = l[0]; if (!d) break; carrying.value = { name: d.title, p: 0, left: l.length };
      const rec = await db.get('files', d.id); if (!rec) { failed.add(d.id); continue; } const blob = rec.data instanceof Blob ? rec.data : new Blob([rec.data]), k = 'up:' + d.id, was = await db.get('kv', k);
      try { const f = await upload(blob, d.name, d.format === 'pdf' ? 'application/pdf' : 'application/json', async (parts, p) => { carrying.value = { name: d.title, p, left: l.length }; if (p < 1) await db.put('kv', { k, v: parts, local: true }); }, was ? was.v : []); const now = docs.peek().get(d.id); if (!now || now.purged) { for (const id of f.parts) await F.delete(id); continue; } await patch(d.id, { file: f }, { touch: !!(now.file && now.file.gone) }); if (was || f.parts.length > 1) await db.del('kv', k); await covers(docs.peek().get(d.id)); }
      catch (e) { failed.add(d.id); console.warn('file not carried', d.title, e.code, e.message); if (e.code === 'quota_or_state') { stopFiles = true; say({ files: 'full' }); break; } if (['unsupported_type', 'too_large', 'invalid_request'].includes(e.code)) { say({ files: 'refused', words: e.message }); continue; } if (['not_granted', 'capability_disabled', 'capability_removed', 'upstream_auth'].includes(e.code)) { stopFiles = true; say({ files: 'none' }); break; } setTimeout(files, 90e3); break; }
    }
    for (const d of docs.peek().values()) if (inAccount(d) && !d.deletedAt && !d.purged && d.state !== 'away') await covers(d).catch(() => {});
  } finally { moving = false; carrying.value = null; usage(); }
}
/** The small picture on the cover, so that a shelf looks the same on every device. */
async function covers(d) { const k = d && d.cover && ['front', 'own'].includes(d.cover.kind) ? d.cover.kind : null; if (!k || (d.pics && d.pics[k] && (k === 'front' || d.pics.v === undefined))) return; const r = await db.get('res', `${d.id}/${k}`); if (!r) return; const u = await F.upload(r.blob, { type: r.blob.type }); await patch(d.id, x => ({ pics: { ...x.pics, [k]: u.id } }), { touch: false }); }
async function fontFiles(e) { if (!F || !(e.files || []).some(f => !f.asset)) return; const l = []; for (const f of e.files) { if (f.asset) { l.push(f); continue; } const r = await db.get('res', `face/${e.id}/${f.k}`); if (!r) { l.push(f); continue; } const u = await F.upload(r.blob, { type: 'font/' + (['ttf', 'otf', 'woff', 'woff2'].includes(f.ext) ? f.ext : 'ttf') }); l.push({ ...f, asset: u.id }); } const rec = await db.get('kv', 'face:' + e.id); if (!rec || rec.v.x) return; const n = { ...rec, v: { ...rec.v, files: l } }; await db.put('kv', n); takeKv(n); }
let gotFonts = null; export const onFonts = f => { gotFonts = f; };
async function fonts(e) { if (e.x) { gotFonts && gotFonts(); return; } for (const f of e.files || []) { const k = `face/${e.id}/${f.k}`; if (!f.asset || await db.get('res', k)) continue; try { const r = await fetch('/_blob/' + f.asset); if (r.ok) await db.put('res', { k, doc: 'face:' + e.id, blob: await r.blob() }); } catch { /* next visit */ } } if (gotFonts) gotFonts(); }
export async function usage() { if (!F) return; try { const r = await F.list(); say({ usage: r.usage }); } catch { /* not important */ } }

/* ---------- on and off ---------- */
function stop() { on = false; for (const f of offs) f(); offs = []; clearTimeout(timer); due.clear(); waiting.value = 0; sure.clear(); for (const m of Object.values(far)) m.clear(); home.clear(); dirty.clear(); }
function go() { if (on || !D) return; on = true; stopFiles = false; say({ state: 'opening' }); for (const n of ['docs', 'marks', 'log', 'kv']) follow(n); setTimeout(() => { if (on && account.peek().state === 'opening') say({ state: 'late' }); }, 10e3); }
export const mirror = {
  /** Sends at once what is waiting, because the page may be about to close. */
  push() { if (!on) return; hurry = Date.now() + 2500; for (const k of due.keys()) due.set(k, 0); run(); }, again() { stop(); go(); }, files() { stopFiles = false; say({ files: undefined }); files(); },
};
/** wanted: a signal-like { value } saying whether the reader wants the account copy; keepFiles the same for the files. */
export async function startMirror({ wanted, keepFiles }) {
  if (!hosted()) return; wantFiles = () => keepFiles.peek ? keepFiles.peek() : true; say({ state: wanted.peek() ? 'opening' : 'paused' });
  const [d, u, f] = await Promise.all([facility('db', 75e3), facility('user', 75e3), facility('assets', 75e3)]); const me = d && u && await Promise.resolve(u.id()).catch(() => null); if (!d || !me) { say({ state: 'none', trouble: hosted() }); return; }
  D = d; F = f; root = `data/users/${me}/lists/`; if (!F) say({ files: 'none' });
  sync = effect(() => { const w = wanted.value; untracked(() => { if (w) go(); else { stop(); say({ state: 'paused' }); } }); }); effect(() => { if (keepFiles.value) untracked(() => { if (sure.has('docs')) files(); }); }); addEventListener('online', () => { for (const k of due.keys()) due.set(k, 0); run(); });
}
