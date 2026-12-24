import { readAll } from './pdfnode.mjs';
import { analyse } from '../../js/import/pdf/index.js';
const [f, a, b] = process.argv.slice(2);
const trace = (f, zones, e, W, doc) => { if (f.p.i + 1 < +a || f.p.i + 1 > +(b || a)) return; console.log(`== p${f.p.i + 1} L${e.L.toFixed(0)} R${e.R.toFixed(0)} just ${e.just.toFixed(2)} W${W.toFixed(0)} ${e.borrowed ? 'borrowed' : ''} indent ${doc.byIndent} ${doc.indent} gap ${doc.gap.toFixed(1)}`); for (const z of zones) { if (z.fig) { console.log('  FIG', z.fig.fig.fig); continue; } console.log(`  zone loc=${(z.lines.loc || 0).toFixed(0)}`); for (const l of z.lines) console.log(`   in${l.in.toFixed(0).padStart(4)} out${l.out.toFixed(0).padStart(4)} z${l.z.toFixed(1)} gap${(l.gap || 0).toFixed(1)}/${l.pitch.toFixed(1)} ${l.brk ? 'B' : '-'}${l.free ? 'F' : '-'}${l.ctr ? 'C' : '-'}${l.turn ? 'T' : '-'} b${l.bold.toFixed(1)} i${l.ital.toFixed(1)} c${l.caps.toFixed(1)} | ${l.text.slice(0, 80)}`); } };
const { raws, fonts } = await readAll('tests/docs/' + f + '.pdf');
analyse(raws, fonts, { trace });
