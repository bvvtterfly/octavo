/* Puts together the copy that runs on a web server of one's own: the application as it is, with an install manifest, icons
 * and an offline copy. Needs Node and nothing else.
 *   node tools/standalone.mjs [folder] [--zip file.zip]        (dist/octavo unless told otherwise) */
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url'; import { zipSync } from '../vendor/fflate.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), zip = args.includes('--zip') ? args.splice(args.indexOf('--zip'), 2)[1] : null, OUT = path.resolve(args[0] || path.join(ROOT, 'dist/octavo'));
const HEAD = `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Octavo">
`;
const files = new Map(), walk = dir => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const p = dir + '/' + e.name; if (e.isDirectory()) walk(p); else if (!e.name.startsWith('.')) files.set(p, fs.readFileSync(path.join(ROOT, p))); } };
for (const d of ['css', 'js', 'vendor', 'fonts', 'assets', 'library']) walk(d);
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), mark = '<link rel="stylesheet" href="css/fonts.css">'; if (page.split(mark).length !== 2) throw new Error('index.html has changed: the place for the manifest is not found'); files.set('index.html', Buffer.from(page.replace(mark, HEAD + mark)));
files.set('manifest.webmanifest', fs.readFileSync(path.join(ROOT, 'standalone/manifest.webmanifest'))); for (const f of fs.readdirSync(path.join(ROOT, 'standalone')).filter(f => /^icon.*\.(png|svg)$/.test(f))) files.set('icons/' + f, fs.readFileSync(path.join(ROOT, 'standalone', f)));
const h = createHash('sha256'); for (const [p, b] of files) h.update(p).update(b); const list = [...files.keys()], core = p => /^(css|js)\/|^vendor\/[^/]+\.m?js$|^(index\.html|manifest)/.test(p), as = p => p === 'index.html' ? './' : p;
files.set('sw.js', Buffer.from(fs.readFileSync(path.join(ROOT, 'standalone/sw.js'), 'utf8').replace('%VERSION%', h.digest('hex').slice(0, 12)).replace('%CORE%', JSON.stringify(list.filter(core).map(as))).replace('%REST%', JSON.stringify(list.filter(p => !core(p)).map(as)))));
files.set('READ ME.txt', fs.readFileSync(path.join(ROOT, 'standalone/READ ME.txt')));
fs.rmSync(OUT, { recursive: true, force: true }); for (const [p, b] of files) { fs.mkdirSync(path.dirname(path.join(OUT, p)), { recursive: true }); fs.writeFileSync(path.join(OUT, p), b); }
if (zip) { fs.mkdirSync(path.dirname(path.resolve(zip)), { recursive: true }); fs.writeFileSync(zip, zipSync(Object.fromEntries([...files].map(([p, b]) => ['octavo/' + p, [new Uint8Array(b), { level: /\.(woff2|webp|png|wasm)$/.test(p) ? 0 : 9 }]])))); }
console.log(`${files.size} files, ${(([...files.values()].reduce((n, b) => n + b.length, 0)) / 1e6).toFixed(1)} MB → ${OUT}${zip ? ` and ${zip}, ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB` : ''}`);
