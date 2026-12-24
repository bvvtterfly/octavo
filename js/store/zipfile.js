/* Zip files made of Blobs. Contents are referred to, not copied, so a library of several gigabytes never has to fit into
 * memory. Files are stored as they are: PDF, EPUB and DOCX are compressed already. */
import { inflateSync, deflateSync } from '../../vendor/fflate.js';

const TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
export const crc = (u8, c = 0) => { c = ~c; for (let i = 0; i < u8.length; i++) c = TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const STEP = 4 << 20, LIMIT = 4.2e9, utf8 = s => new TextEncoder().encode(s);
async function crcOf(blob, seen) { let c = 0; for (let i = 0; i < blob.size; i += STEP) { const u = new Uint8Array(await blob.slice(i, i + STEP).arrayBuffer()); c = crc(u, c); seen(u.length); } return c; }

/** entries: [{ name, blob } | { name, text }] -> Blob. progress(0…1) */
export async function makeZip(entries, { progress = () => {} } = {}) {
  const all = entries.reduce((n, e) => n + (e.blob ? e.blob.size : e.text.length), 0) || 1; if (all > LIMIT) throw new Error('The library is larger than 4 GB, more than one backup file can hold. Save a backup without the documents, and keep the documents themselves elsewhere.');
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate(), parts = [], central = []; let at = 0, done = 0;
  for (const e of entries) {
    let body, size, sum, method = 0; if (e.blob) { body = e.blob; size = body.size; sum = await crcOf(body, n => { done += n; progress(done / all); }); } else { const u = utf8(e.text); size = u.length; sum = crc(u); body = new Blob([deflateSync(u)]); method = 8; done += e.text.length; progress(Math.min(1, done / all)); }
    const name = utf8(e.name), head = new DataView(new ArrayBuffer(30)), dir = new DataView(new ArrayBuffer(46)), common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, method, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, body.size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, name.length, true); };
    head.setUint32(0, 0x04034b50, true); common(head, 4); parts.push(head.buffer, name, body); dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); common(dir, 6); dir.setUint32(42, at, true); central.push(dir.buffer, name); at += 30 + name.length + body.size;
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true); return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

/** Opens a zip without reading more than its table of contents. -> Map(name -> { size, blob(), text() }) or null if it is none. */
export async function openZip(file) {
  const view = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer()), tail = Math.max(0, file.size - 66000), t = await view(tail, file.size); let e = t.byteLength - 22; while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
  const n = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), from = t.getUint32(e + 16, true), c = await view(from, from + size), out = new Map(); let p = 0;
  for (let i = 0; i < n && p + 46 <= c.byteLength && c.getUint32(p, true) === 0x02014b50; i++) {
    const method = c.getUint16(p + 10, true), packed = c.getUint32(p + 20, true), full = c.getUint32(p + 24, true), nl = c.getUint16(p + 28, true), xl = c.getUint16(p + 30, true), cl = c.getUint16(p + 32, true), at = c.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(c.buffer, p + 46, nl)); p += 46 + nl + xl + cl; if (name.endsWith('/')) continue;
    const raw = async () => { const h = await view(at, at + 30); return file.slice(at + 30 + h.getUint16(26, true) + h.getUint16(28, true)).slice(0, packed); }, blob = async () => { const b = await raw(); if (!method) return b; if (method !== 8) throw new Error('This archive uses a compression that is not known here.'); return new Blob([inflateSync(new Uint8Array(await b.arrayBuffer()), { out: new Uint8Array(full) })]); };
    out.set(name, { size: full, blob, text: async () => (await blob()).text() });
  }
  return out;
}
