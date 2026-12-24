/* Backups. A backup is an ordinary zip: the original files, untouched and readable by anything, and octavo.json with all
 * that the reader has added to them. Bringing one back never takes anything away: what is missing is added, and where
 * both sides know a thing, the newer version stays. */
import { db } from './db.js';
import { makeZip, openZip } from './zipfile.js';
import { shared, joinDocs } from './merge.js';
import { saveFile } from './host.js';

const VERSION = 1, SKIP = /^(backup|account)$/, EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' }, two = n => String(n).padStart(2, '0');
const plain = s => (s || 'Document').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Document';

/** Gathers everything. files: with the documents themselves. Reads the database directly, so it also works when the application does not start. */
export async function makeBackup({ files = true, progress = () => {} } = {}) {
  const [docs, marks, sessions, kv] = await Promise.all(['docs', 'marks', 'sessions', 'kv'].map(s => db.all(s))), live = docs.filter(d => !d.purged), ids = new Set(live.map(d => d.id)), entries = [], where = {}, missing = [];
  const J = { octavo: VERSION, made: new Date().toISOString(), complete: files, docs: live.map(shared), marks: marks.filter(m => !m.x && ids.has(m.doc)), sessions, kv: kv.filter(r => !r.local && !SKIP.test(r.k) && !(r.v && r.v.x)), files: where };
  for (const d of live) {
    const w = where[d.id] = {}; if (files) { const f = await db.get('files', d.id); if (f) { w.file = `documents/${plain(d.title)} (${d.id.slice(0, 5)}).${d.format}`; entries.push({ name: w.file, blob: f.data instanceof Blob ? f.data : new Blob([f.data]) }); } else missing.push(d.title); }
    for (const k of ['own', 'front']) { const p = await db.get('res', `${d.id}/${k}`); if (p) { w[k] = { path: `covers/${d.id}-${k}.${EXT[p.blob.type] || 'webp'}`, w: p.w, h: p.h }; entries.push({ name: w[k].path, blob: p.blob }); } }
  }
  for (const r of J.kv) if (/^face:/.test(r.k) && r.v.files) for (const [i, f] of r.v.files.entries()) { const b = await db.get('res', `face/${r.v.id}/${f.k}`); if (b) { const path = `fonts/${plain(r.v.name)} ${i + 1}.${f.ext || 'ttf'}`; (where['face:' + r.v.id] ||= []).push({ k: f.k, path }); entries.push({ name: path, blob: b.blob }); } }
  const blob = await makeZip([{ name: 'octavo.json', text: JSON.stringify(J) }, ...entries], { progress }), d = new Date(); return { blob, name: `Octavo ${files ? 'library' : 'notes'} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.zip`, docs: live.length, notes: J.marks.length, missing };
}
/** Makes a backup and hands it over for saving. Returns null if the reader declined. */
export async function saveBackup(o) { const b = await makeBackup(o); if (await saveFile(b.name, b.blob) !== 'saved') return null; await db.put('kv', { k: 'backup', v: { t: Date.now(), docs: b.docs, notes: b.notes, files: !(o && o.files === false) }, t: Date.now(), local: true }); return b; }
export const lastBackup = async () => { const r = await db.get('kv', 'backup'); return r ? r.v : null; };

/* ---------- bringing one back ---------- */
/** Looks into a file. Null if it is no backup. */
export async function openBackup(file) {
  if (!file || !file.slice || file.size < 60) return null; const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer()); if (magic[0] !== 80 || magic[1] !== 75) return null;
  const zip = await openZip(file).catch(() => null), main = zip && ([...zip.keys()].find(n => n === 'octavo.json') || [...zip.keys()].find(n => /^[^/]+\/octavo\.json$/.test(n))); if (!main) return null;           // unpacked and packed again, it may sit in a folder
  let J; try { J = JSON.parse(await zip.get(main).text()); } catch { throw new Error('This backup is damaged: its index cannot be read.'); } if (!J.octavo || !Array.isArray(J.docs)) throw new Error('This backup is damaged: its index is incomplete.'); if (J.octavo > VERSION) throw new Error('This backup was made by a newer version of Octavo.');
  const base = main.slice(0, -'octavo.json'.length); return { J, get: p => zip.get(base + p) || null, made: new Date(J.made), docs: J.docs.filter(d => !d.deletedAt).length, notes: J.marks.length, files: Object.values(J.files || {}).filter(w => w.file).length };
}
/** Adds a backup to the library. Returns { added, back, notes, without } for the report. */
export async function restoreBackup({ J, get }, { progress = () => {} } = {}) {
  const now = Date.now(), here = new Map((await db.all('docs')).map(d => [d.id, d])), byHash = new Map([...here.values()].filter(d => !d.purged && d.hash).map(d => [d.hash, d])), as = new Map(), out = { added: 0, back: 0, notes: 0, without: 0 }; let n = 0;
  for (const theirs of J.docs) {
    const mine = here.get(theirs.id) || byHash.get(theirs.hash), id = mine ? mine.id : theirs.id, w = (J.files || {})[theirs.id] || {}, gone = mine && (mine.deletedAt || mine.purged) && !theirs.deletedAt; as.set(theirs.id, id);
    let d = mine && !mine.purged ? joinDocs(mine, { ...theirs, id }) : { ...theirs, id }; if (gone) { d = { ...d, t: now }; delete d.deletedAt; delete d.purged; out.back++; } else if (!mine && !d.deletedAt) out.added++;
    const has = await db.get('files', id), f = !has && w.file && get(w.file), plan = {}; if (f) plan.files = [{ id, name: d.name, type: '', size: f.size, data: await f.blob() }];
    if (!mine || mine.purged) { delete d.file; delete d.pics; delete d.into; } if (has || f) { if (d.state === 'away') delete d.state; } else { d.state = 'away'; if (!d.deletedAt) out.without++; }
    const res = []; for (const k of ['own', 'front']) if (w[k] && get(w[k].path) && !(await db.get('res', `${id}/${k}`))) { const b = await get(w[k].path).blob(), type = /png$/.test(w[k].path) ? 'image/png' : /jpg$/.test(w[k].path) ? 'image/jpeg' : /gif$/.test(w[k].path) ? 'image/gif' : 'image/webp'; res.push({ k: `${id}/${k}`, doc: id, type, w: w[k].w, h: w[k].h, blob: new Blob([b], { type }) }); }
    if (res.length) plan.res = res; await db.write({ ...plan, docs: [d] }); progress(++n / (J.docs.length + 1));
  }
  const marks = new Map((await db.all('marks')).map(m => [m.id, m])), keep = []; for (const m of J.marks) { const doc = as.get(m.doc); if (!doc) continue; const own = marks.get(m.id); if (own && !own.x && (own.t || 0) >= (m.t || 0)) continue; if (!own || own.x) out.notes++; keep.push({ ...m, doc, ...(own && own.x ? { t: now } : {}) }); } if (keep.length) await db.put('marks', ...keep);
  const log = new Map((await db.all('sessions')).map(s => [s.id, s])), days = (J.sessions || []).map(s => ({ ...s, doc: as.get(s.doc) || s.doc })).filter(s => { const o = log.get(s.id); return !o || o.secs < s.secs; }); if (days.length) await db.put('sessions', ...days);
  const kv = new Map((await db.all('kv')).map(r => [r.k, r])), rows = [], fonts = []; for (const r of J.kv || []) { if (r.local || SKIP.test(r.k)) continue; const o = kv.get(r.k); if (o && !(o.v && o.v.x) && (o.t || 0) >= (r.t || 0)) continue; rows.push(o && o.v && o.v.x ? { ...r, t: now } : r); }
  for (const [k, l] of Object.entries(J.files || {})) if (/^face:/.test(k)) for (const f of l) { const key = `face/${k.slice(5)}/${f.k}`; if (get(f.path) && !(await db.get('res', key))) fonts.push({ k: key, doc: k, blob: await get(f.path).blob() }); } if (fonts.length) await db.put('res', ...fonts); if (rows.length) await db.put('kv', ...rows); progress(1); return out;
}
