import { readAll } from './pdfnode.mjs';
import { segmentPage } from '../../js/import/pdf/lines.js';
const [f, a, b] = process.argv.slice(2);
const { raws, fonts } = await readAll(f, +a, +(b || a));
for (const r of raws) {
  const p = segmentPage(r, fonts);
  console.log(`-- page ${p.i + 1} ${p.w.toFixed(0)}x${p.h.toFixed(0)} turn ${p.turn} segs ${p.segs.length} rot ${p.rotated.length} rules ${p.rules.length} boxes ${p.boxes.length} dup ${p.dup} ocr ${p.ocr} hid ${p.hidden}/${p.shown}`);
  for (const g of p.segs.sort((x, y) => x.y - y.y || x.x0 - y.x0)) console.log(`${g.x0.toFixed(0).padStart(4)}-${g.x1.toFixed(0).padEnd(4)} y${g.y.toFixed(1).padStart(6)} z${g.z.toFixed(1)} ${g.d ? 'R' : ''}${g.parts.some(p => p.k) ? '^' : ''} ${g.text.slice(0, 110)}`);
}
