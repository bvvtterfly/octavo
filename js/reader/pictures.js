/* Pictures of a book: those that came with the file, and cut-outs of the printed page, which are drawn when first needed
 * and then kept. */
import { picture, keepPicture, original, doc } from '../store/library.js';
import { db } from '../store/db.js';
import { drawPage, openPdf, closePdf, toBlob } from '../import/pdf/engine.js';

export class Pictures {
  #urls = new Map(); #pdf = null; #line = Promise.resolve(); closed = false;
  constructor(book) { this.book = book; }

  /** The opened original, shared by cut-outs, the original view and the comparison. */
  pdf() {
    return this.#pdf ??= (async () => { const bytes = await original(this.book.id); if (!bytes) throw new Error('The original file is not on this device.'); const pw = await db.get('kv', 'pw:' + this.book.id); return (await openPdf(bytes, { password: pw ? pw.v : undefined, askPassword: async () => null })).doc; })().catch(e => { this.#pdf = null; throw e; });
  }
  #keep(key, make) { let p = this.#urls.get(key); if (!p) { p = make().then(b => { const u = URL.createObjectURL(b); if (this.closed) URL.revokeObjectURL(u); return u; }); this.#urls.set(key, p); p.catch(() => this.#urls.delete(key)); } return p; }

  asset(id) { return this.#keep('a' + id, async () => { const r = await picture(this.book.id, id); if (!r) throw new Error('missing picture ' + id); return r.blob; }); }
  /** A cut-out belonging to block i, at least `width` device pixels wide. */
  crop(i, width) {
    const b = this.book.blocks[i], [p, x0, y0, x1, y1] = b.c, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), scale = Math.max(1.5, Math.min(4, Math.ceil(width / w * 2) / 2, 3600 / Math.max(w, h))), name = `crop${i}`;
    return this.#keep(`${name}@${scale}`, async () => {
      const old = await picture(this.book.id, name); if (old && old.scale >= scale) return old.blob;
      const blob = await (this.#line = this.#line.catch(() => {}).then(async () => { if (this.closed) throw new Error('closed'); const c = await drawPage(await this.pdf(), p, { scale, rect: [x0, y0, x1, y1], bare: !!b.bare }), out = await toBlob(c, 'image/webp', b.t === 'pic' || b.t === 'page' ? .86 : .94); c.width = c.height = 0; return out; }));
      keepPicture(this.book.id, name, blob, { scale }).catch(e => console.warn('cut-out not kept', e)); return blob;
    });
  }
  async fill(img) { try { await this.#fill(img); } catch (e) { if (!this.closed) throw e; } }
  async #fill(img) {
    const wide = (img.clientWidth || 300) * Math.min(3, devicePixelRatio || 1), url = img.dataset.crop !== undefined ? await this.crop(+img.dataset.crop, wide) : await this.asset(img.dataset.a);
    if (img.src !== url) { img.src = url; await img.decode().catch(() => { if (!img.naturalWidth) throw new Error('not decodable'); }); }
  }
  async close() { this.closed = true; for (const p of this.#urls.values()) p.then(u => URL.revokeObjectURL(u), () => {}); this.#urls.clear(); const d = this.#pdf; this.#pdf = null; if (d) await d.then(closePdf, () => {}); }
}
