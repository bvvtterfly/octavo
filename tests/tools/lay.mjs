import { readAll } from './pdfnode.mjs';
import { segmentPage } from '../../js/import/pdf/lines.js';
import { findFurniture } from '../../js/import/pdf/furniture.js';
import { documentStats, layoutPages, findDisplays, edgesOf } from '../../js/import/pdf/layout.js';
const [f, a, b] = process.argv.slice(2);
const { raws, fonts } = await readAll(f);
const pages = raws.map(r => segmentPage(r, fonts)); findFurniture(pages, null);
const st = documentStats(pages, fonts), g = layoutPages(pages, st, fonts);
console.log(f.split('/').pop(), JSON.stringify(st), JSON.stringify(g), 'gutters', pages.map(p => p.flows.gutter ? Math.round(p.flows.gutter) : '·').join(' ').slice(0, 300));
for (const p of pages.slice(+(a || 1) - 1, +(b || a || 1))) {
  console.log(`== page ${p.i + 1} ${p.kind} small ${p.small}`);
  for (const fl of p.flows) { const e = edgesOf(fl.lines, st); findDisplays(fl, st, fonts, e);
    console.log(` -- flow ${fl.col ? 'col' : ''} L${e.L.toFixed(0)} R${e.R.toFixed(0)} just ${e.just.toFixed(2)}`);
    for (const l of fl.lines) console.log(l.fig ? `   [${l.fig.fig} ${l.b.map(Math.round)} "${l.fig.segs.map(s => s.text).join(' | ').slice(0, 90)}"]` : `   ${l.x0.toFixed(0).padStart(4)}-${l.x1.toFixed(0).padEnd(4)}y${l.y.toFixed(0)} z${l.z.toFixed(1)} ${l.segs.map(s => s.text).join(' ¦ ').slice(0, 84)}`); }
}
