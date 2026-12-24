/* The sliver of JSZip's interface that docx-preview uses, on top of fflate. */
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
