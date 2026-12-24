/* The sliver of JSZip's interface that docx-preview uses, on top of fflate. */
import { unzipSync, gunzipSync, strFromU8 } from './fflate.js';
const TYPES = { svg: 'image/svg+xml', svgz: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
/** Pictures that a document holds only as SVG are named in an extension that docx-preview does not read. */
const mend = x => x.replace(/<a:blip>((?:(?!<\/a:blip>)[\s\S])*?<asvg:svgBlip[^>]*r:embed="([^"]+)")/g, '<a:blip r:embed="$2">$1');
class Entry {
  constructor(name, bytes) { this.name = name; this._b = bytes; this.dir = false; }
  async async(type) {
    const b = this._b;
    if (type === 'uint8array') return b;
    if (type === 'arraybuffer') return b.slice().buffer;
    if (type === 'blob') return new Blob([b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b], { type: TYPES[this.name.split('.').pop().toLowerCase()] || '' });
    if (type === 'base64') { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
    const t = strFromU8(b); return /^word\/[^/]+\.xml$/.test(this.name) ? mend(t) : t;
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
