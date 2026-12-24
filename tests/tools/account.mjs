/* A stand-in for the reader's account, with the rules of the real document and file store (paths, sizes, types, merging
 * updates, frozen snapshots), kept in this process so that several browsers can share it.
 *   const acc = account(); await acc.attach(context); … acc.docs, acc.blobs, acc.fail = { code } */
const KINDS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/webm', 'application/pdf', 'font/woff2', 'font/woff', 'font/ttf', 'font/otf', 'text/csv', 'text/markdown', 'application/json', 'text/plain', 'text/css', 'text/javascript'];
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], v) : v; return o; };
export function account({ user = 'u_reader', editor = true, room = 1e9 } = {}) {
  const docs = new Map(), blobs = new Map(), pages = new Set(), A = { docs, blobs, writes: [], fail: null, room }; let n = 0;
  const no = (code, message = code) => ({ error: { code, message } }), mine = p => p.startsWith(`data/users/${user}/`), poke = path => { const c = path.slice(0, path.lastIndexOf('/')); for (const p of pages) p.evaluate(c => window.__poke && window.__poke(c), c).catch(() => pages.delete(p)); };
  const OPS = {
    list: c => ({ ok: [...docs].filter(([p]) => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/')).map(([p, d]) => [p.slice(c.length + 1), d]) }), get: p => ({ ok: docs.has(p) ? docs.get(p) : null }),
    put: ([p, d, how]) => { if (A.fail) return no(A.fail); if (!mine(p)) return no('invalid_argument', 'not yours'); if (how === 'update' && !docs.has(p)) return no('invalid_argument', 'no such document'); const v = how === 'update' ? merge(docs.get(p), d) : d; if (JSON.stringify(v).length > 262144) return no('invalid_argument', 'too large'); docs.set(p, v); A.writes.push([how, p]); poke(p); return { ok: 1 }; },
    drop: p => { docs.delete(p); poke(p); return { ok: 1 }; },
    upload: ([b64, type]) => { const b = Buffer.from(b64, 'base64'); if (!KINDS.includes(type)) return no('unsupported_type', `${type} is not accepted`); if (b.length > 33554432) return no('too_large'); if ([...blobs.values()].reduce((k, x) => k + x.b.length, 0) + b.length > A.room) return no('quota_or_state', 'the store is full'); const id = String(++n).padStart(32, 'a'); blobs.set(id, { b, type }); return { ok: { id, url: '/_blob/' + id, sizeBytes: b.length, contentType: type } }; },
    files: () => ({ ok: { assets: [...blobs].map(([id, x]) => ({ id, sizeBytes: x.b.length, contentType: x.type })), usage: { files: blobs.size, bytes: [...blobs.values()].reduce((k, x) => k + x.b.length, 0), maxFiles: 1000, maxBytes: A.room } } }), del: id => ({ ok: { deleted: blobs.delete(id) } }),
  };
  A.attach = async ctx => {
    await ctx.exposeBinding('__acc', ({ page }, op, a) => { pages.add(page); return JSON.stringify(OPS[op](JSON.parse(a))); });
    await ctx.route('**/_blob/*', r => { const x = blobs.get(r.request().url().split('/').pop()); return x ? r.fulfill({ status: 200, contentType: x.type, body: x.b }) : r.fulfill({ status: 404, body: '' }); });
    await ctx.addInitScript(([user, editor]) => {
      const call = async (op, a) => { const r = JSON.parse(await window.__acc(op, JSON.stringify(a))); if (r.error) throw r.error; return r.ok; }, freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; }, snap = (id, d) => ({ id, exists: d != null, data: () => d == null ? undefined : freeze(d), metadata: { fromCache: false, hasPendingWrites: false } });
      const ears = new Map(); window.__poke = c => { for (const f of ears.get(c) || []) f(); }; const parity = (p, even) => { if ((p.split('/').length % 2 === 0) !== even || !p.split('/').every(s => /^[\w\-.~:@+]+$/.test(s))) throw new TypeError('bad path ' + p); return p; };
      const docRef = p => (parity(p, true), { id: p.split('/').pop(), path: p, get: async () => snap(p.split('/').pop(), await call('get', p)), set: d => call('put', [p, d, 'set']), update: d => call('put', [p, d, 'update']), delete: () => call('drop', p) });
      const db = { doc: docRef, collection: c => (parity(c, false), { path: c, doc: id => docRef(`${c}/${id}`), onSnapshot(next) { let on = true, busy = false, more = false; const f = async () => { if (busy) { more = true; return; } busy = true; const l = await call('list', c); busy = false; if (on) next({ docs: l.map(([id, d]) => snap(id, d)), metadata: { fromCache: false } }); if (more) { more = false; f(); } }; ears.set(c, [...(ears.get(c) || []), f]); setTimeout(f, 40); return () => { on = false; ears.set(c, ears.get(c).filter(x => x !== f)); }; } }) };
      const b64 = async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
      const assets = { upload: async (b, o = {}) => call('upload', [await b64(b), o.type || b.type]), list: () => call('files', 0), delete: id => call('del', id) }, saved = []; window.__saved = saved;
      window.claude = { use: async name => ({ db, assets: editor ? assets : null, user: { id: async () => user }, downloads: { save: async ({ filename, data }) => { saved.push({ filename, data }); return { status: 'saved' }; } } })[name] || null };
    }, [user, editor]);
  }; return A;
}
