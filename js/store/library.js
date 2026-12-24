/* The library: documents, their files and extracted text, importing, and deletion that can be undone. */
import { signal, computed, batch } from '../../vendor/signals.js';
import { db, uid, fingerprint, StorageError } from './db.js';
import { tell, listen } from './bus.js';
import { identify, readDocument, ImportError, Cancelled, fromName, PARSER } from '../import/index.js';
import { thumbnail } from './thumbs.js';
import { textOf } from '../import/inline.js';

export const docs = signal(new Map());
export const shelfDocs = computed(() => [...docs.value.values()].filter(d => !d.deletedAt));
export const removed = computed(() => [...docs.value.values()].filter(d => d.deletedAt && !d.purged).sort((a, b) => b.deletedAt - a.deletedAt));
export const jobs = signal([]);
export const KEEP_DAYS = 30;
const MIME = { pdf: 'application/pdf', epub: 'application/epub+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', html: 'text/html', txt: 'text/plain' };

const show = (...list) => { const m = new Map(docs.peek()); for (const d of list) m.set(d.id, d); docs.value = m; };
export const doc = id => docs.value.get(id);
export const statusOf = d => d.finishedAt ? 'finished' : d.openedAt ? 'reading' : 'new';

/* ---------- loading ---------- */
const JOURNAL = 'octavo.place';
export async function loadLibrary() {
  const list = await db.all('docs'); docs.value = new Map(list.map(d => [d.id, d]));
  // the last place is also journalled synchronously, because a phone may close the page without warning
  try { const j = JSON.parse(localStorage.getItem(JOURNAL)); const d = j && docs.peek().get(j.id); if (d && (!d.posT || j.t > d.posT)) await setPlace(j.id, j.place, { at: j.t }); } catch { /* nothing to recover */ }
  sweep().catch(e => console.warn(e));
}
listen(async ({ store, key }, other) => { if (other && store === 'docs') { const d = await db.get('docs', key); if (d) show(d); } });

/** Imports that were cut off are taken up again; what was deleted long ago is really removed. */
async function sweep() {
  const now = Date.now();
  for (const d of [...docs.peek().values()]) {
    if (d.deletedAt && !d.purged && now - d.deletedAt > KEEP_DAYS * 864e5) await purge(d.id);
    else if (d.state === 'importing' && !d.deletedAt) { if ((d.tries || 0) >= 2) await patch(d.id, { state: 'failed', trouble: 'Reading this file was interrupted twice, so it was stopped. The original is safe; you can try again.' }); else enqueue({ id: uid(), name: d.name, docId: d.id }); }
  }
}

/* ---------- changing records ---------- */
/** Changes a document's details. `t` marks the newest version when devices disagree. */
export async function patch(id, change, { touch = true } = {}) {
  let out; const next = await db.change('docs', id, d => { if (!d) return null; out = { ...d, ...(typeof change === 'function' ? change(d) : change) }; if (touch) out.t = Date.now(); for (const k in out) if (out[k] === undefined) delete out[k]; return out; });
  if (next) { show(next); tell('docs', id); } return next;
}
/** Remembers where the reader is. place: { b, o, at, frac }. */
export async function setPlace(id, place, { at = Date.now() } = {}) {
  return patch(id, d => ({ pos: { b: place.b, o: place.o }, at: place.at, frac: place.frac, posT: at, ...(place.frac > 0.995 && !d.finishedAt && place.done ? { finishedAt: at, t: at } : {}) }), { touch: false });
}
export function journalPlace(id, place) { try { localStorage.setItem(JOURNAL, JSON.stringify({ id, place, t: Date.now() })); } catch { /* blocked */ } }

export const remove = id => patch(id, { deletedAt: Date.now() });
export const restore = id => patch(id, { deletedAt: undefined });
/** Removes the file, the text and the notes for good. A bare marker stays, so that other devices remove theirs. */
export async function purge(id) {
  const [res, marks, ses] = await Promise.all([db.keysOf('res', id), db.keysOf('marks', id), db.keysOf('sessions', id)]), d = docs.peek().get(id); if (!d) return;
  const stub = { id, hash: d.hash, title: d.title, deletedAt: d.deletedAt || Date.now(), purged: true, t: Date.now() };
  await db.write({ files: { del: [id] }, books: { del: [id] }, res: { del: res }, marks: { del: marks }, sessions: { del: ses }, docs: [stub] });
  show(stub); tell('docs', id);
}

/* ---------- reading the stored parts ---------- */
export async function original(id) { const f = await db.get('files', id); return f ? new Uint8Array(f.data instanceof Blob ? await f.data.arrayBuffer() : f.data) : null; }
export async function originalBlob(id) { const f = await db.get('files', id); return f ? (f.data instanceof Blob ? f.data : new Blob([f.data], { type: f.type })) : null; }
/** The extracted book. If it is missing or damaged it is read again from the original. */
export async function model(id, opts) {
  const m = await db.get('books', id).catch(() => null); if (m && Array.isArray(m.blocks)) return m;
  if (!(await db.get('files', id))) return null; await reread(id, opts); return db.get('books', id);
}
export const picture = (id, key) => db.get('res', `${id}/${key}`);
export const keepPicture = (id, key, blob, more = {}) => db.put('res', { k: `${id}/${key}`, doc: id, blob, type: blob.type, ...more });

/* ---------- importing ---------- */
let running = null, askPassword = async () => null;
const queue = [];
/** The interface supplies the way to ask for a PDF's password: ask(name, wrongBefore) -> string or null. */
export const onPassword = f => { askPassword = f; };
const step = (id, change) => { jobs.value = jobs.peek().map(j => j.id === id ? { ...j, ...change } : j); };
export const dismissJob = id => { const j = jobs.peek().find(x => x.id === id); if (j && j.stop) j.stop.abort(); jobs.value = jobs.peek().filter(x => x.id !== id); };

/** files: File objects, or { name, bytes }. Returns the ids of the documents that ended up in the library. */
export function importFiles(files, { cols } = {}) { return Promise.all([...files].map(f => enqueue({ id: uid(), name: f.name || 'Document', file: f, cols }))).then(l => l.filter(Boolean)); }

function enqueue(job) {
  job.stop = new AbortController(); jobs.value = [...jobs.peek(), { id: job.id, name: job.name, stage: 'waiting', p: 0, stop: job.stop }];
  return new Promise(ok => { queue.push({ job, ok }); pump(); });
}
async function pump() {
  if (running) return; const next = queue.shift(); if (!next) return; running = next.job.id;
  try { next.ok(await run(next.job)); } catch (e) { console.error(e); next.ok(null); } finally { running = null; pump(); }
}

async function run(job) {
  const say = c => step(job.id, c); let id = job.docId || null;
  try {
    if (job.stop.signal.aborted) throw new Cancelled();
    say({ stage: 'opening' }); let bytes, name = job.name;
    if (id) { bytes = await original(id); if (!bytes) throw new ImportError('damaged', 'The original file is no longer on this device.'); await patch(id, d => ({ tries: (d.tries || 0) + 1 }), { touch: false }); }
    else {
      bytes = job.file.bytes instanceof Uint8Array ? job.file.bytes : new Uint8Array(await job.file.arrayBuffer());        // File has a method called bytes in newer browsers
      const kind = identify(bytes, name), hash = await fingerprint(kind.bytes); bytes = kind.bytes; name = kind.name;
      const twin = [...docs.peek().values()].find(d => d.hash === hash && !d.purged);
      if (twin) { if (twin.deletedAt) await restore(twin.id); if (job.cols) await patch(twin.id, d => ({ cols: [...new Set([...(d.cols || []), ...job.cols])] })); say({ stage: 'known', p: 1, doc: twin.id }); return twin.id; }
      // the original is stored before anything is read from it, so that no failure can lose it
      id = uid(); const now = Date.now(), rec = { id, hash, format: kind.format, name, size: bytes.length, title: fromName(name), addedAt: now, t: now, state: 'importing', tries: 1, cols: job.cols || [] };
      await db.write({ files: [{ id, name, type: MIME[kind.format], size: bytes.length, data: new Blob([bytes], { type: MIME[kind.format] }) }], docs: [rec] }); show(rec); tell('docs', id);
    }
    await digest(id, bytes, name, { signal: job.stop.signal, progress: (p, stage) => say({ stage, p }) });
    say({ stage: 'done', p: 1, doc: id }); return id;
  } catch (e) {
    if (e instanceof Cancelled || e.name === 'Cancelled') { if (id && !job.docId) await purge(id); else if (id) await patch(id, { state: 'failed', trouble: 'Reading was cancelled.' }); dismissJob(job.id); return null; }
    const known = e instanceof ImportError || e instanceof StorageError; if (!known) console.error(e); else if (e.cause) console.error(e.cause);
    const words = known ? e.message : 'Something went wrong while reading this file.';
    say({ stage: 'failed', error: words, code: e.code || (e.full ? 'full' : 'failed'), doc: id, file: job.file }); if (id) await patch(id, { state: 'failed', trouble: words }).catch(() => {}); return null;
  }
}

/** Extracts the text and stores it with its pictures. Also used to read a document again with a newer reader. */
async function digest(id, bytes, name, { signal, progress } = {}) {
  const d = docs.peek().get(id), pw = await db.get('kv', 'pw:' + id);
  const r = await readDocument({ format: d.format, bytes, name }, { signal, progress, password: pw ? pw.v : undefined, askPassword: wrong => askPassword(name, wrong) });
  const old = await db.keysOf('res', id); if (old.length) await db.del('res', ...old.filter(k => !/\/own$/.test(k)));
  let batchSize = 0, group = []; const flush = async () => { if (group.length) await db.put('res', ...group); group = []; batchSize = 0; };
  for (const a of r.assets.values()) { const b = a.bytes(); if (!b) continue; group.push({ k: `${id}/${a.id}`, doc: id, type: a.type, w: a.w, h: a.h, blob: new Blob([b], { type: a.type }) }); batchSize += b.length; if (batchSize > 8e6 || group.length > 24) await flush(); }
  await flush();

  let cover = d.cover && d.cover.kind !== 'auto' ? d.cover : null;
  const front = r.coverBlob || (r.cover && new Blob([r.assets.get(r.cover).bytes()], { type: r.assets.get(r.cover).type }));
  if (front) { const t = await thumbnail(front, 640).catch(() => null); if (t) { await keepPicture(id, 'front', t.blob, { w: t.w, h: t.h }); const first = r.blocks[0]; if (!cover && (r.cover || (first && first.k === 'fig' && first.t === 'page') || (first && first.k === 'fig' && first.c && first.c[0] === 0 && (first.c[3] - first.c[1]) * (first.c[4] - first.c[2]) > 0.55 * r.pages[0].w * r.pages[0].h))) cover = { kind: 'front' }; } }

  const { assets, coverBlob, password, meta, ...book } = r; await db.put('books', { id, made: Date.now(), ...book });
  if (password) await db.put('kv', { k: 'pw:' + id, v: password, t: Date.now(), local: true });
  // the first real paragraph, for the open book on the home page
  let lead = null; if (!d.peek) { const i = r.blocks.findIndex((b, k) => b.k === 'p' && textOf(b.h).length > 160 && k > 0) , l = []; for (let k = Math.max(0, i), m = 0; i >= 0 && k < Math.min(r.blocks.length, i + 8) && m < 1100; k++) if (['p', 'quote', 'verse'].includes(r.blocks[k].k)) { const t = textOf(r.blocks[k].h).slice(0, 1100 - m).trim(); if (t) { l.push([r.blocks[k].k, t]); m += t.length; } } if (l.length) lead = { l, c: '', from: 'start' }; }
  const n = r.report.pages || {}, doubtful = Object.keys(n).length, scans = Object.values(n).filter(f => f.includes('scan')).length, own = d.edited || {};
  await patch(id, {
    state: undefined, trouble: undefined, tries: undefined, format: r.format, parser: r.parser, words: r.words, chars: r.chars, lang: r.lang || meta.lang || '', rtl: r.rtl || undefined, pages: r.pages.length || undefined, notes: Object.keys(r.notes).length || undefined,
    doubtful: doubtful || undefined, scans: scans || undefined, series: meta.series || undefined, about: meta.about || undefined, publisher: meta.publisher || undefined, url: meta.url || undefined, cover: cover || undefined,
    ...(own.title ? {} : { title: meta.title || fromName(name) }), ...(own.author ? {} : { author: meta.author || undefined }), ...(own.year ? {} : { year: meta.year || undefined }),
    ...(d.tags ? {} : { tags: [] }), subjects: meta.subjects && meta.subjects.length ? meta.subjects : undefined, ...(lead ? { peek: lead } : {}),
  });
}

/** Reads the original again, for instance after the reader has improved. Notes find their passages by their words. */
export async function reread(id, { progress } = {}) {
  const d = docs.peek().get(id), bytes = await original(id); if (!bytes) throw new ImportError('damaged', 'The original file is no longer on this device.');
  await patch(id, { state: 'importing', tries: 1 }, { touch: false });
  try { await digest(id, bytes, d.name, { progress }); } catch (e) { await patch(id, { state: 'failed', trouble: e.message }, { touch: false }); throw e; }
}
export const outdated = d => d.parser && PARSER[d.format] > d.parser;
export { batch };
