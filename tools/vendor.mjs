#!/usr/bin/env node
/* Copies pinned third-party libraries into vendor/, rewriting bare imports to relative paths so the app needs no
 * bundler and no import map (import maps do not reach workers).
 *
 *   node tools/vendor.mjs [cache-dir]      cache-dir may already hold unpacked packages as x_<name>-<version>/package
 */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), V = path.join(ROOT, 'vendor');
const CACHE = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'octavo-vendor-')));
export const PACKAGES = {
  'preact': '10.29.8', '@preact/signals-core': '1.15.0', '@preact/signals': '2.12.0', 'htm': '3.1.1',
  'fflate': '0.8.4', 'dompurify': '3.5.2', 'pdfjs-dist': '6.5.438', 'docx-preview': '0.4.1',
};
const flat = n => n.replace('@', '').replace('/', '-');
function pkg(name) {
  const v = PACKAGES[name], dir = path.join(CACHE, `x_${flat(name)}-${v}`, 'package');
  if (!fs.existsSync(dir)) {
    execFileSync('npm', ['pack', `${name}@${v}`, '--silent'], { cwd: CACHE });
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    execFileSync('tar', ['-xzf', `${flat(name)}-${v}.tgz`, '-C', path.dirname(dir)], { cwd: CACHE });
  }
  return dir;
}
const BARE = { 'preact/hooks': './preact-hooks.js', 'preact': './preact.js', '@preact/signals-core': './signals-core.js', 'jszip': './jszip-shim.js' };
function put(name, file, out, edit = s => s) {
  let s = fs.readFileSync(path.join(pkg(name), file), 'utf8').replace(/\n?\/\/# sourceMappingURL=.*$/m, '');
  s = s.replace(/(from\s*|import\s*)(["'])([^"'./][^"']*)\2/g, (m, a, q, id) => BARE[id] ? `${a}${q}${BARE[id]}${q}` : m);
  fs.writeFileSync(path.join(V, out), `/* ${name} ${PACKAGES[name]} */\n` + edit(s));
}
fs.rmSync(V, { recursive: true, force: true }); fs.mkdirSync(path.join(V, 'pdfdata'), { recursive: true });
put('preact', 'dist/preact.mjs', 'preact.js');
put('preact', 'hooks/dist/hooks.mjs', 'preact-hooks.js');
put('@preact/signals-core', 'dist/signals-core.mjs', 'signals-core.js');
put('@preact/signals', 'dist/signals.mjs', 'signals.js');
put('htm', 'dist/htm.mjs', 'htm.js');
put('fflate', 'esm/browser.js', 'fflate.js');
put('dompurify', 'dist/purify.es.mjs', 'purify.js');
put('docx-preview', 'dist/docx-preview.min.mjs', 'docx-preview.js');
put('pdfjs-dist', 'legacy/build/pdf.min.mjs', 'pdf.mjs');
/* One addition to PDF.js: every text item also carries, for each of its letters, the gap before it in thousandths of the type size,
 * doubled, plus 1 if the file has a space character there. import/pdf/spacing.js needs that; PDF.js itself keeps it to itself. */
export const GAPS = [
  ['let y=0;function saveLastChar(e){', 'let y=0,gap$=0,told$=0;function saveLastChar(e){'],
  ['function compareWithLastPosition(e){const t=getCurrentTextTransform();', 'function compareWithLastPosition(e){gap$=0;const t=getCurrentTextTransform();'],
  ['c=Math.sign(j.width||j.totalWidth);if(l<c*j.negativeSpaceMax)', 'c=Math.sign(j.width||j.totalWidth);gap$=l/_.fontSize;if(l<c*j.negativeSpaceMax)'],
  ['saveLastChar(" ");continue}', 'saveLastChar(" ");told$=1;continue}'],
  ['u||m.str.push(d);', 'u||m.str.push(d);{const g=2*Math.round(1e3*Math.max(-4,Math.min(4,gap$||0)))+told$,n=d.normalize("NFKC").length;(m.gaps||=[]).push(g);for(let k=1;k<n;k++)m.gaps.push(-2e3);told$=0}'],
  ['fontName:e.fontName,hasEOL:e.hasEOL}}async function handleSetFont', 'fontName:e.fontName,hasEOL:e.hasEOL,gaps:e.gaps}}async function handleSetFont'],
  ['w.items.push(runBidiTransform(j));j.initialized=!1;', 'w.items.push(runBidiTransform(j));j.gaps=void 0;j.initialized=!1;'],
];
export const withGaps = s => GAPS.reduce((t, [a, b]) => { if (t.split(a).length !== 2) throw new Error('PDF.js has changed; look at GAPS: ' + a); return t.replace(a, () => b); }, s);
put('pdfjs-dist', 'legacy/build/pdf.worker.min.mjs', 'pdf.worker.mjs', withGaps);

// docx-preview only needs loadAsync and file(): a few lines over fflate instead of all of JSZip
fs.writeFileSync(path.join(V, 'jszip-shim.js'), `/* The sliver of JSZip's interface that docx-preview uses, on top of fflate. */
import { unzipSync, strFromU8 } from './fflate.js';
class Entry {
  constructor(name, bytes) { this.name = name; this._b = bytes; this.dir = false; }
  async async(type) {
    const b = this._b;
    if (type === 'uint8array') return b;
    if (type === 'arraybuffer') return b.slice().buffer;
    if (type === 'blob') return new Blob([b]);
    if (type === 'base64') { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
    return strFromU8(b);
  }
}
class Zip {
  constructor(files) { this.files = files; }
  file(name) { return this.files[name] || null; }
  static async loadAsync(input) {
    const buf = input instanceof Blob ? await input.arrayBuffer() : input;
    const raw = unzipSync(new Uint8Array(buf)), files = {};
    for (const n in raw) if (!n.endsWith('/')) files[n] = new Entry(n, raw[n]);
    return new Zip(files);
  }
}
export default Zip;
`);

// PDF.js data files whose types some hosts refuse (.bcmap, .pfb): packed as JSON, read by import/pdf/engine.js
const P = pkg('pdfjs-dist'), b64 = f => fs.readFileSync(f).toString('base64');
const SHARDS = 8, shard = n => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % SHARDS; };
const packs = Array.from({ length: SHARDS }, () => ({}));
for (const f of fs.readdirSync(path.join(P, 'cmaps'))) if (f.endsWith('.bcmap')) packs[shard(f)][f] = b64(path.join(P, 'cmaps', f));
packs.forEach((p, i) => fs.writeFileSync(path.join(V, 'pdfdata', `cmaps-${i}.json`), JSON.stringify(p)));
for (const f of fs.readdirSync(path.join(P, 'standard_fonts'))) if (/\.(pfb|ttf)$/.test(f)) fs.writeFileSync(path.join(V, 'pdfdata', `font-${f.replace(/\.\w+$/, '')}.json`), JSON.stringify({ [f]: b64(path.join(P, 'standard_fonts', f)) }));
for (const f of fs.readdirSync(path.join(P, 'wasm'))) if (/^(openjpeg|jbig2|qcms)/.test(f)) fs.copyFileSync(path.join(P, 'wasm', f), path.join(V, 'pdfdata', f));

// licences travel with the code
const lic = [];
for (const n in PACKAGES) { const d = pkg(n), f = fs.readdirSync(d).find(x => /^licen[cs]e/i.test(x)); lic.push(`${n} ${PACKAGES[n]} — ${JSON.parse(fs.readFileSync(path.join(d, 'package.json'))).license}\n\n${f ? fs.readFileSync(path.join(d, f), 'utf8').trim() : ''}`); }
for (const f of fs.readdirSync(path.join(P, 'wasm'))) if (/^LICENSE_(OPENJPEG|JBIG2|QCMS|PDFJS)/.test(f)) lic.push(`${f}\n\n${fs.readFileSync(path.join(P, 'wasm', f), 'utf8').trim()}`);
fs.writeFileSync(path.join(V, 'LICENSES.txt'), lic.join('\n\n' + '─'.repeat(80) + '\n\n') + '\n');
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log('vendor/', (size(V) / 1e6).toFixed(1), 'MB,', fs.readdirSync(V).length + fs.readdirSync(path.join(V, 'pdfdata')).length - 1, 'files');
