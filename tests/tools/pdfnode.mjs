/* Runs the PDF pipeline in Node, with the same PDF.js the app ships. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPage } from '../../js/import/pdf/read.js';
import { respace } from '../../js/import/pdf/spacing.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const warn = console.warn; console.warn = () => {};
export const pdfjs = await import(path.join(ROOT, 'vendor/pdf.mjs'));
console.warn = warn;
pdfjs.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'vendor/pdf.worker.mjs');

const cache = new Map();
class Data {
  async fetch({ kind, filename }) {
    if (kind === 'cMapUrl') {
      let h = 0; for (const c of filename) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const f = `cmaps-${h % 8}.json`;
      if (!cache.has(f)) cache.set(f, JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor/pdfdata', f), 'utf8')));
      return new Uint8Array(Buffer.from(cache.get(f)[filename], 'base64'));
    }
    if (kind === 'standardFontDataUrl') {
      const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor/pdfdata', `font-${filename.replace(/\.\w+$/, '')}.json`), 'utf8'));
      return new Uint8Array(Buffer.from(typeof j === 'string' ? j : Object.values(j)[0], 'base64'));
    }
    return new Uint8Array(fs.readFileSync(path.join(ROOT, 'vendor/pdfdata', filename)));
  }
}
export async function open(file, password) {
  return pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), password, verbosity: 0, fontExtraProperties: true, BinaryDataFactory: Data, cMapUrl: 'x/', cMapPacked: true, standardFontDataUrl: 'x/', wasmUrl: 'x/', useWorkerFetch: false }).promise;
}
export async function readAll(file, from = 1, to = 1e9) {
  const doc = await open(file), ctx = { OPS: pdfjs.OPS, fonts: new Map(), tagged: !!(await doc.getMarkInfo()) };
  const raws = [];
  for (let n = Math.max(1, from); n <= Math.min(to, doc.numPages); n++) raws.push(await readPage(await doc.getPage(n), n - 1, ctx));
  respace(raws, ctx.fonts);
  return { doc, raws, fonts: ctx.fonts, ctx };
}
