/* A plain static server for development and tests: node tests/tools/serve.mjs [port] [extra-dir served at /corpus/] */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json' };
export function serve(port = 0, extra = null, root = ROOT) {
  const s = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = extra && p.startsWith('/corpus/') ? path.join(extra, p.slice(8)) : path.join(root, p);
    if (!path.resolve(f).startsWith(extra && p.startsWith('/corpus/') ? path.resolve(extra) : path.resolve(root))) { r.writeHead(403).end(); return; }
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404).end('not found'); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(b); });
  });
  return new Promise(ok => s.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await serve(+process.argv[2] || 8080, process.argv[3]); console.log(s.url); }
