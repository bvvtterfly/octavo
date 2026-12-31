/* Keeps the whole application on the device, so that it opens without a connection. A new version is fetched beside the
 * old one and takes over once the last page of the old one is closed: parts of two versions never meet. Documents and
 * notes are not kept here but in the browser's database, and no version of this file touches them. */
const VERSION = '%VERSION%', CORE = %CORE%, REST = %REST%;
const NAME = 'octavo-' + VERSION, BASE = new URL('./', location.href), full = p => new URL(p, BASE).href, KNOWN = new Set([...CORE, ...REST].map(full));
const fresh = p => new Request(full(p), { cache: 'reload' });

addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(CORE.map(fresh)))));
addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('octavo-') && k !== NAME) await caches.delete(k); await clients.claim(); })()));

/** Fetches what is not needed at once (typefaces, papers, the lending shelf) in the background. */
let filling = null;
const fill = () => filling ||= (async () => { const c = await caches.open(NAME); for (const p of REST) if (!await c.match(full(p))) await c.add(fresh(p)); })().catch(() => { filling = null; });

addEventListener('fetch', e => {
  const q = e.request, url = new URL(q.url); url.search = url.hash = ''; if (q.method !== 'GET' || !url.href.startsWith(BASE.href)) return; const page = q.mode === 'navigate', key = page ? BASE.href : url.href; if (!page && !KNOWN.has(key)) return;
  e.respondWith((async () => { const c = await caches.open(NAME), hit = await c.match(key); if (hit) return hit; const r = await fetch(q); if (r.ok && r.status === 200) await c.put(key, r.clone()); return r; })()); if (page) e.waitUntil(fill());
});
