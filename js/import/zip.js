/* Reads single files out of a zip on demand, so a book full of pictures is never unpacked all at once. */
import { unzipSync, gunzipSync } from '../../vendor/fflate.js';

export class Zip {
  constructor(u8) {
    this.u8 = u8; this.names = new Map();
    unzipSync(u8, { filter: f => { if (!f.name.endsWith('/')) { this.names.set(f.name, f.name); this.names.set(f.name.toLowerCase(), f.name); } return false; } });
  }
  list() { return [...new Set(this.names.values())]; }
  find(n) {
    if (!n) return null; const p = n.replace(/^\/+/, ''); let d = p; try { d = decodeURIComponent(p); } catch { /* literal percent sign */ }
    return this.names.get(p) || this.names.get(d) || this.names.get(d.toLowerCase()) || this.names.get(d.normalize('NFC')) || this.names.get(d.normalize('NFD')) || null;
  }
  /** A file of the archive; drawings that are packed once more (.svgz) come unpacked. */
  bytes(n) { const r = this.find(n), b = r ? unzipSync(this.u8, { filter: f => f.name === r })[r] : null; return b && b[0] === 0x1f && b[1] === 0x8b && /\.svgz$/i.test(r) ? gunzipSync(b) : b; }
  text(n) { const b = this.bytes(n); return b ? decodeXml(b) : null; }
}

export function decodeXml(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  const head = new TextDecoder('latin1').decode(b.subarray(0, 1200)), m = /<\?xml[^>]*encoding=["']([\w-]+)/i.exec(head) || /<meta[^>]*charset=["']?\s*([\w-]+)/i.exec(head);
  try { return new TextDecoder(m && !/^utf-?8$/i.test(m[1]) ? m[1] : 'utf-8', { fatal: true }).decode(b); }
  catch { return new TextDecoder(m && !/^utf-?8$/i.test(m[1]) && !/^utf-16/i.test(m[1]) ? m[1] : 'windows-1252').decode(b); }
}

/** Resolves a relative path inside the archive. */
export function resolvePath(base, rel) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(rel)) return null;
  const parts = rel.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const p of rel.replace(/^\/+/, '').split('/')) { if (p === '..') parts.pop(); else if (p !== '.' && p !== '') parts.push(p); }
  return parts.join('/');
}
