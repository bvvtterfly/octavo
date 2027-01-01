/* The library: documents, their files and extracted text, importing, and deletion that can be undone. */
import { signal, computed, batch } from '../../vendor/signals.js';
import { db, uid, fingerprint, StorageError } from './db.js';
import { tell, listen } from './bus.js';
import { identify, readDocument, ImportError, Cancelled, fromName, PARSER } from '../import/index.js';
import { thumbnail } from './thumbs.js';
import { textOf } from '../import/inline.js';
import { joinDocs, alike } from './merge.js';
import { moveMarks, reanchor } from './marks.js';
import { moveSessions } from './sessions.js';

export const docs = signal(new Map());
export const shelfDocs = computed(() => [...docs.value.values()].filter(d => !d.deletedAt));
export const removed = computed(() => [...docs.value.values()].filter(d => d.deletedAt && !d.purged).sort((a, b) => b.deletedAt - a.deletedAt));
export const jobs = signal([]);
export const KEEP_DAYS = 30;
const MIME = { pdf: 'application/pdf', epub: 'application/epub+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', html: 'text/html', txt: 'text/plain' };

const show = (...list) => { const m = new Map(docs.peek()); for (const d of list) m.set(d.id, d); docs.value = m; };
export const doc = id => docs.value.get(id);
export const statusOf = d => d.finishedAt ? 'finished' : d.openedAt ? 'reading' : 'new';
/** state: none (ready), 'importing', 'failed', or 'away' when the file itself is not on this device. */
export const usable = d => !d.state || d.state === 'away';
const paper = (id, name, format, bytes) => ({ id, name, type: MIME[format], size: bytes.length, data: new Blob([bytes], { type: MIME[format] }) });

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
    else if (d.state === 'importing' && !d.deletedAt) { if ((d.tries || 0) >= 2) await patch(d.id, { state: 'failed', trouble: 'Reading this file was interrupted twice, so it was stopped. The original is safe; you can try again.' }, { touch: false }); else enqueue({ id: uid(), name: d.name, docId: d.id }); }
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
/** Removes the file, the text and the notes for good. A bare marker stays, so that other devices remove theirs, and so does the time spent reading. */
export async function purge(id, theirs) {
  const [res, marks] = await Promise.all([db.keysOf('res', id), db.keysOf('marks', id)]), d = docs.peek().get(id); if (!d) return;
  const drop = [...(d.file && d.file.parts || []), ...Object.values(d.pics || {})], stub = theirs || { id, hash: d.hash, title: d.title, deletedAt: d.deletedAt || Date.now(), purged: true, t: Date.now(), ...(drop.length ? { drop } : {}) };       // drop: what the account may now throw away
  await db.write({ files: { del: [id] }, books: { del: [id] }, res: { del: res }, marks: { del: marks }, docs: [stub] });
  show(stub); tell('docs', id);
}

/* ---------- what other devices know ---------- */
/** Takes in records from the account. Returns those that changed something here. */
export async function adopt(list) {
  const by = new Map(list.map(d => [d.id, d])), gone = [], l = await db.changeAll('docs', [...by.keys()], (mine, id) => { const theirs = by.get(id); if (mine && theirs.purged && !mine.purged && (theirs.t || 0) >= (mine.t || 0)) { gone.push(theirs); return null; } if (!mine) return { ...joinDocs(null, theirs), ...(theirs.purged ? {} : { state: 'away' }) }; const n = joinDocs(mine, theirs); return alike(n, mine) ? null : n; });
  for (const d of gone) await purge(d.id, d); if (l.length) { show(...l); for (const d of l) tell('docs', d.id); }
  if (l.some(d => !d.purged)) await joinTwins(); return l;
}
/** Looks for one and the same file under two records. */
export async function joinTwins() { const seen = new Map(); for (const { id } of [...docs.peek().values()]) { const d = docs.peek().get(id); if (d.purged || !d.hash) continue; const twin = seen.get(d.hash); if (!twin) { seen.set(d.hash, id); continue; } const a = docs.peek().get(twin); await unite(a, d); seen.set(d.hash, docs.peek().get(twin).purged ? id : twin); } }
/** The same file was added on two devices before they knew of each other. The older record stays and takes over everything from the other. */
async function unite(a, b) {
  const [keep, drop] = (a.addedAt || 0) < (b.addedAt || 0) || (a.addedAt === b.addedAt && a.id < b.id) ? [a, b] : [b, a], [mine, theirs] = await Promise.all([db.get('files', keep.id), db.get('files', drop.id)]), place = (drop.posT || 0) > (keep.posT || 0) ? drop : keep;
  await moveMarks(drop.id, keep.id); await moveSessions(drop.id, keep.id); if (!mine && theirs) await db.put('files', { ...theirs, id: keep.id });
  await patch(keep.id, { cols: [...new Set([...(keep.cols || []), ...(drop.cols || [])])], tags: [...new Set([...(keep.tags || []), ...(drop.tags || [])])], fav: keep.fav || drop.fav, finishedAt: keep.finishedAt || drop.finishedAt, openedAt: Math.max(keep.openedAt || 0, drop.openedAt || 0) || undefined, pos: place.pos, at: place.at, frac: place.frac, posT: place.posT, ...(!mine && theirs ? { state: undefined } : {}), ...(!keep.file && drop.file ? { file: drop.file } : {}) });
  const kept = keep.file ? drop : { ...drop, file: undefined }; docs.value = new Map(docs.peek()).set(drop.id, kept); await purge(drop.id); await patch(drop.id, { into: keep.id });
}

/* ---------- reading the stored parts ---------- */
export async function original(id) { const f = await db.get('files', id); return f ? new Uint8Array(f.data instanceof Blob ? await f.data.arrayBuffer() : f.data) : null; }
export async function originalBlob(id) { const f = await db.get('files', id); return f ? (f.data instanceof Blob ? f.data : new Blob([f.data], { type: f.type })) : null; }
/** The extracted book. If it is missing or damaged it is read again from the original. */
export async function model(id, opts) {
  const m = await db.get('books', id).catch(() => null); if (m && Array.isArray(m.blocks)) return m;
  if (!(await db.get('files', id))) return null; await reread(id, opts); return db.get('books', id);
}
let fetchPicture = null; export const onNoPicture = f => { fetchPicture = f; };
/** A picture of the document. Covers that are not on this device are asked of the account. */
export async function picture(id, key) { const r = await db.get('res', `${id}/${key}`); if (r || !fetchPicture || !/^(front|own)$/.test(key)) return r; const d = docs.peek().get(id), blob = d && d.pics && d.pics[key] && await fetchPicture(d, key).catch(() => null); if (!blob) return undefined; await keepPicture(id, key, blob); return db.get('res', `${id}/${key}`); }
export const keepPicture = (id, key, blob, more = {}) => db.put('res', { k: `${id}/${key}`, doc: id, blob, type: blob.type, ...more });

/* ---------- files that are elsewhere ---------- */
let bring = null;
/** The account mirror supplies the way to fetch a file: bring(doc, progress) -> bytes, or null if it has none. */
export const onAbsent = f => { bring = f; };
/** Brings a document's file to this device and reads it. */
export async function fetchDocument(id, { progress = () => {} } = {}) {
  const d = docs.peek().get(id); let bytes = await original(id);
  if (!bytes) { bytes = bring ? await bring(d, p => progress(p, 'fetching')) : null; if (!bytes) throw new ImportError('absent', 'The file of this document is not on this device. Choose it once more, and your place, highlights and notes will be waiting in it.'); if (await fingerprint(bytes) !== d.hash) throw new ImportError('damaged', 'The file did not arrive whole. Please try again.'); await db.put('files', paper(id, d.name, d.format, bytes)); }
  await digest(id, bytes, d.name, { touch: false, progress: (p, stage) => progress(p, stage) });
}
/** Frees space: the file and its text leave this device and stay in the account. */
export async function sendAway(id) { const res = (await db.keysOf('res', id)).filter(k => !/\/(front|own)$/.test(k)); await db.write({ files: { del: [id] }, books: { del: [id] }, res: { del: res } }); await patch(id, { state: 'away', madeOf: undefined }, { touch: false }); }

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
  job.stop = new AbortController(); jobs.value = [...jobs.peek(), { id: job.id, name: job.name, stage: 'waiting', p: 0, stop: job.stop, again: job.again }];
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
    if (job.again) { await reread(id, { signal: job.stop.signal, quiet: job.again === true, progress: (p, stage) => say({ stage, p }) }); say({ stage: 'done', p: 1, doc: id }); return id; }
    say({ stage: 'opening' }); let bytes, name = job.name;
    if (id) { bytes = await original(id); if (!bytes) throw new ImportError('damaged', 'The original file is no longer on this device.'); await patch(id, d => ({ tries: (d.tries || 0) + 1 }), { touch: false }); }
    else {
      bytes = job.file.bytes instanceof Uint8Array ? job.file.bytes : new Uint8Array(await job.file.arrayBuffer());        // File has a method called bytes in newer browsers
      const kind = identify(bytes, name), hash = await fingerprint(kind.bytes); bytes = kind.bytes; name = kind.name;
      const twin = [...docs.peek().values()].find(d => d.hash === hash && !d.purged);
      if (twin) { if (twin.deletedAt) await restore(twin.id); if (job.cols) await patch(twin.id, d => ({ cols: [...new Set([...(d.cols || []), ...job.cols])] })); if (twin.state === 'away' || !(await db.get('files', twin.id))) { id = twin.id; await db.put('files', paper(id, twin.name, twin.format, bytes)); await digest(id, bytes, twin.name, { signal: job.stop.signal, progress: (p, stage) => say({ stage, p }), touch: false }); say({ stage: 'done', p: 1, doc: id }); return id; } say({ stage: 'known', p: 1, doc: twin.id }); return twin.id; }
      // the original is stored before anything is read from it, so that no failure can lose it
      id = uid(); const now = Date.now(), rec = { id, hash, format: kind.format, name, size: bytes.length, title: fromName(name), addedAt: now, t: now, state: 'importing', tries: 1, cols: job.cols || [] };
      await db.write({ files: [paper(id, name, kind.format, bytes)], docs: [rec] }); show(rec); tell('docs', id);
    }
    await digest(id, bytes, name, { signal: job.stop.signal, progress: (p, stage) => say({ stage, p }) });
    say({ stage: 'done', p: 1, doc: id }); return id;
  } catch (e) {
    if (job.again && (job.again === true || e instanceof Cancelled || e.name === 'Cancelled')) { if (!(e instanceof Cancelled)) console.warn('kept the old extraction', e); dismissJob(job.id); return null; }
    if (e instanceof Cancelled || e.name === 'Cancelled') { if (id && !job.docId) await purge(id); else if (id) await patch(id, { state: 'failed', trouble: 'Reading was cancelled.' }, { touch: false }); dismissJob(job.id); return null; }
    const known = e instanceof ImportError || e instanceof StorageError; if (!known) console.error(e); else if (e.cause) console.error(e.cause);
    const words = known ? e.message : 'Something went wrong while reading this file.';
    say({ stage: 'failed', error: words, code: e.code || (e.full ? 'full' : 'failed'), doc: id, file: job.file }); if (id && !job.again) await patch(id, { state: 'failed', trouble: words }, { touch: false }).catch(() => {}); return null;
  }
}

/** Extracts the text and stores it with its pictures. Also used to read a document again with a newer reader.
 * carry: sees the new text before it takes the place of the old one, and says what else changes in the record. quiet: nobody is asked for a password. */
async function digest(id, bytes, name, { signal, progress, touch = true, carry, quiet } = {}) {
  const d = docs.peek().get(id), pw = await db.get('kv', 'pw:' + id);
  const r = await readDocument({ format: d.format, bytes, name }, { signal, progress, password: pw ? pw.v : undefined, askPassword: quiet ? async () => null : wrong => askPassword(name, wrong) });
  const old = await db.keysOf('res', id); if (old.length) await db.del('res', ...old.filter(k => !/\/own$/.test(k)));
  let batchSize = 0, group = []; const flush = async () => { if (group.length) await db.put('res', ...group); group = []; batchSize = 0; };
  for (const a of r.assets.values()) { const b = a.bytes(); if (!b) continue; group.push({ k: `${id}/${a.id}`, doc: id, type: a.type, w: a.w, h: a.h, blob: new Blob([b], { type: a.type }) }); batchSize += b.length; if (batchSize > 8e6 || group.length > 24) await flush(); }
  await flush();

  let cover = d.cover && d.cover.kind !== 'auto' ? d.cover : null;
  const front = r.coverBlob || (r.cover && new Blob([r.assets.get(r.cover).bytes()], { type: r.assets.get(r.cover).type }));
  if (front) { const t = await thumbnail(front, 640).catch(() => null); if (t) { await keepPicture(id, 'front', t.blob, { w: t.w, h: t.h }); const first = r.blocks[0]; if (!cover && (r.cover || (first && first.k === 'fig' && first.t === 'page') || (first && first.k === 'fig' && first.c && first.c[0] === 0 && (first.c[3] - first.c[1]) * (first.c[4] - first.c[2]) > 0.55 * r.pages[0].w * r.pages[0].h))) cover = { kind: 'front' }; if (cover && cover.kind === 'front' && old.length) cover = { ...cover, v: Date.now() }; } }

  const { assets, coverBlob, password, meta, ...book } = r, more = carry ? await carry(book) : {}; await db.put('books', { id, made: Date.now(), ...book });
  if (password) await db.put('kv', { k: 'pw:' + id, v: password, t: Date.now(), local: true });
  // the first real paragraph, for the open book on the home page
  let lead = null; if (!d.peek || !d.pos) { const i = r.blocks.findIndex((b, k) => b.k === 'p' && textOf(b.h).length > 160 && k > 0) , l = []; for (let k = Math.max(0, i), m = 0; i >= 0 && k < Math.min(r.blocks.length, i + 8) && m < 1100; k++) if (['p', 'quote', 'verse'].includes(r.blocks[k].k)) { const t = textOf(r.blocks[k].h).slice(0, 1100 - m).trim(); if (t) { l.push([r.blocks[k].k, t]); m += t.length; } } if (l.length) lead = { l, c: '', from: 'start' }; }
  const n = r.report.pages || {}, doubtful = Object.keys(n).length, scans = Object.values(n).filter(f => f.includes('scan')).length, own = d.edited || {};
  await patch(id, {
    state: undefined, trouble: undefined, tries: undefined, format: r.format, parser: r.parser, words: r.words, chars: r.chars, lang: r.lang || meta.lang || '', rtl: r.rtl || undefined, pages: r.pages.length || undefined, notes: Object.keys(r.notes).length || undefined,
    doubtful: doubtful || undefined, scans: scans || undefined, series: meta.series || undefined, about: meta.about || undefined, publisher: meta.publisher || undefined, url: meta.url || undefined, cover: cover || undefined,
    ...(own.title ? {} : { title: meta.title || fromName(name) }), ...(own.author ? {} : { author: meta.author || undefined }), ...(own.year ? {} : { year: meta.year || undefined }),
    ...(d.tags ? {} : { tags: [] }), subjects: meta.subjects && meta.subjects.length ? meta.subjects : undefined, ...(lead ? { peek: lead } : {}), ...more,
  }, { touch });
}

const under = new Map();          // what is being read again at this moment: id -> { done, hear }
/** Reads a document again, for instance after the reader has improved. The text it has stays in use until the new one is complete;
 * then one goes on at the same words, and the notes find their passages by theirs. */
export function reread(id, { progress, signal, quiet } = {}) {
  let w = under.get(id); if (!w) { under.set(id, w = { hear: new Set() }); w.done = afresh(id, { signal, quiet, progress: (p, stage) => w.hear.forEach(f => f(p, stage)) }).finally(() => under.delete(id)); }
  if (progress) w.hear.add(progress); return w.done;
}
export const underway = id => under.has(id);
async function afresh(id, { progress, signal, quiet }) {
  const d = docs.peek().get(id), v = PARSER[d.format], bytes = await original(id); if (!bytes) return fetchDocument(id, { progress });
  const old = await db.get('books', id).catch(() => null), had = !!old && Array.isArray(old.blocks), whole = had && !d.state;
  await patch(id, x => whole ? { again: [v, x.again && x.again[0] === v ? x.again[1] + 1 : 1] } : { state: 'importing', tries: 1 }, { touch: false });
  try { await digest(id, bytes, d.name, { progress, signal, quiet, touch: false, carry: had ? now => carried(id, old, now).catch(e => { console.warn('The place is only roughly kept', e); return {}; }) : undefined }); }
  catch (e) { if (!whole) await patch(id, { state: 'failed', trouble: e.message }, { touch: false }); throw e; }
  const m = await db.get('books', id), { Book } = await import('../reader/book.js'), lost = await reanchor(id, new Book(m, docs.peek().get(id)));
  await patch(id, { again: undefined, ...(lost ? {} : { madeOf: m.made }) }, { touch: false });          // what was lost is reported when the book is opened
}
/** The place in a new version of the text: at the words where reading stopped. */
async function carried(id, old, now) {
  const d = docs.peek().get(id); if (!d.pos) return {}; const [{ Passage, twin }, { Book }, { peekAt }] = await Promise.all([import('../reader/letters.js'), import('../reader/book.js'), import('../reader/session.js')]);
  const was = new Book(old, d), book = new Book(now, d), A = new Passage(was, 0, was.blocks.length), Z = new Passage(book, 0, book.blocks.length), i = A.index(d.pos), near = i / Math.max(1, A.s.length) * Z.s.length, k = i && twin(A, i, Z, near);
  const p = (i && Z.place(k < 0 ? Math.round(near) : k)) || { b: 0, o: 0 }, at = book.abs(p); return { pos: p, at, frac: Math.min(1, at / Math.max(1, book.chars - 1)), peek: peekAt(book, p) };
}
/** Whether an older reader has read it. After four attempts that were cut short it keeps the text it has. */
export const outdated = d => !!d.parser && PARSER[d.format] > d.parser && !(d.again && d.again[0] === PARSER[d.format] && d.again[1] > 3);
/** Reads a document again because somebody asked for it. */
export const readAgain = id => enqueue({ id: uid(), name: docs.peek().get(id).title, docId: id, again: 'asked' });
/** After an update: what an older reader has read is read again while nobody is reading, the last books first. calm() says whether now is a good time. */
export async function renew(calm) {
  const last = d => Math.max(d.openedAt || 0, d.addedAt || 0), due = d => !!d && outdated(d) && !d.state && !d.deletedAt && !d.purged && !under.has(d.id);
  for (const { id } of [...docs.peek().values()].filter(due).sort((a, b) => last(b) - last(a)).slice(0, 8)) {
    while (running || !calm()) await new Promise(r => setTimeout(r, 1200));
    const d = docs.peek().get(id); if (!due(d) || !(await db.get('files', id))) continue;
    for (const j of jobs.peek()) if (j.again === true && j.stage === 'done') dismissJob(j.id); await enqueue({ id: uid(), name: d.title, docId: id, again: true });
  }
}
export { batch };
