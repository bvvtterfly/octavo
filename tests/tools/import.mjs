/* node import.mjs <corpus-dir> <file> [from] [to]   Runs an importer in a browser and prints the blocks. env: NOTES TOC W */
import { browser } from './browser.mjs';
const [corpus, file, from = 0, to = 60] = process.argv.slice(2), W = +process.env.W || 130;
const x = await browser({ corpus }); await x.page.goto(x.site.url + 'tests/blank.html');
const r = await x.page.evaluate(async f => {
  const b = new Uint8Array(await (await fetch('/corpus/' + f)).arrayBuffer()), t0 = performance.now();
  const { readDocument } = await import('/js/import/index.js'); let m; try { m = await readDocument({ bytes: b, name: f.split('/').pop() }, { askPassword: async () => null }); } catch (e) { throw new Error(e.message + ' | ' + (e.cause && (e.cause.stack || e.cause))); }
  return { ...m, coverBlob: m.coverBlob ? m.coverBlob.size : 0, assets: [...(m.assets || new Map()).values()].map(({ bytes, ...a }) => a), ms: Math.round(performance.now() - t0) };
}, file).catch(e => ({ error: String(e.stack || e) }));
if (r.error) { console.log(r.error); } else {
  const cut = s => s.replace(/\n/g, ' ⏎ ').slice(0, W);
  console.log(r.format, JSON.stringify(r.meta).slice(0, 500), r.words, 'words'); console.log(`${r.ms} ms; ${r.blocks.length} blocks; ${r.toc.length} contents; ${Object.keys(r.notes).length} notes; ${r.pages.length} pages; ${r.assets.length} pictures; cover ${r.cover}; rtl ${r.rtl}`); console.log(JSON.stringify(r.report));
  const kinds = {}; r.blocks.forEach(b => { kinds[b.k] = (kinds[b.k] || 0) + 1; }); console.log(JSON.stringify(kinds));
  r.blocks.slice(+from, +to).forEach((b, i) => console.log(`${+from + i} [${b.k}${b.l ?? ''}${b.t ? ':' + b.t : ''}${b.m !== undefined ? ' «' + b.m + '»' : ''}${b.a && b.k !== 'fig' ? ' ' + b.a : ''}${b.num ? ' num' : ''}${b.sub ? ' sub' : ''}${b.sym ? ' ' + b.sym : ''}${b.note ? ' note=' + b.note : ''}] ${cut(b.h || b.alt || '')}`));
  if (process.env.NOTES) for (const k of Object.keys(r.notes).slice(0, +process.env.NOTES)) console.log(k, JSON.stringify(r.notes[k]).slice(0, W));
  if (process.env.TOC) r.toc.slice(0, +process.env.TOC).forEach(t => console.log('  '.repeat(t.l) + t.t + ' → ' + t.b));
  if (r.aside && r.aside.length) console.log('aside', r.aside.length, JSON.stringify(r.aside.slice(0, 4)).slice(0, 400));
}
if (x.log.length) console.log(x.log.slice(0, 6).join('\n')); await x.close();
