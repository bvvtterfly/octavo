/* node surface.mjs <corpus-dir> <file> <out.png> [room] [scroll|pages] [width] [height] [block]   The reading page alone. env: K scale, PAGE, PRESET, TURNS, EACH, WAIT, CSS, JS */
import { browser } from './browser.mjs';
const [corpus, file, out, room = 'library', flow = 'scroll', w = 390, h = 844, at = 0] = process.argv.slice(2), E = process.env;
const x = await browser({ corpus, viewport: { width: +w, height: +h }, deviceScaleFactor: +E.K || 1, hasTouch: +w < 900 }), { page } = x;
await page.goto(x.site.url + 'tests/blank.html');
export const info = await page.evaluate(async ({ file, room, flow, at, pageId, preset, css }) => {
  if (css) { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }
  for (const c of ['fonts', 'page', 'surface']) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/css/${c}.css`; document.head.append(l); await new Promise(r => { l.onload = r; }); }
  const [{ openStorage }, lib, { Book }, { prepare }, { Flow }, { Pager }, { Pictures }, looks, { fontsReady }] = await Promise.all(['store/db', 'store/library', 'reader/book', 'reader/blocks', 'reader/flow', 'reader/pager', 'reader/pictures', 'data/looks', 'reader/look'].map(m => import(`/js/${m}.js`)));
  await openStorage(); await lib.loadLibrary(); const f = await (await fetch('/corpus/' + file)).blob(), [id] = await lib.importFiles([new File([f], file.split('/').pop())]); if (!id) return { failed: lib.jobs.value.at(-1).error };
  const book = new Book(await lib.model(id), lib.doc(id)); prepare(book); const pics = new Pictures(book); document.body.style.cssText = 'margin:0;height:100vh;position:relative;overflow:hidden'; const stage = document.createElement('div'); stage.className = 'stage'; document.body.append(stage);
  const R = looks.roomById(room), P = looks.PRESETS.find(p => p.id === preset), look = { type: P ? P.type : R.type, layout: { ...looks.LAYOUT, ...(P ? P.layout : {}), flow }, page: pageId ? looks.pageById(pageId) : looks.roomPage(R) };
  await fontsReady(look.type, book.sample, book); const log = [], S = new (flow === 'pages' ? Pager : Flow)(stage, book, { spans: () => [], picture: i => pics.fill(i), moved: p => { window.at = p; }, settled() {}, tap() {}, act: (k, d) => log.push([k, d.b ?? d.id]), edge: d => log.push(['edge', d]), counted: n => log.push(['counted', n]) });
  const t0 = performance.now(); S.layout(look); S.goTo({ b: +at, o: 0 }); Object.assign(window, { S, book, look, lib, pics, L: log, looks }); return { ms: Math.round(performance.now() - t0), m: S.m, chunks: book.chunks.length, segs: book.segments.length, parts: book.parts.length, chars: book.chars };
}, { file, room, flow, at, pageId: E.PAGE, preset: E.PRESET, css: E.CSS }).catch(e => String(e.stack || e));
console.log(JSON.stringify(info)); await page.waitForTimeout(+E.WAIT || 900);
if (E.JS) console.log(JSON.stringify(await page.evaluate(E.JS).catch(e => String(e.stack || e))));
for (let i = 0; i < (+E.TURNS || 0); i++) { await page.evaluate(() => S.next()); await page.waitForTimeout(700); if (E.EACH) await page.screenshot({ path: out.replace('.png', `-${i + 1}.png`) }); }
await page.waitForTimeout(300); await page.screenshot({ path: out }); console.log(JSON.stringify(await page.evaluate(() => ({ at: window.at, log: L })))); if (x.log.length) console.log(x.log.slice(0, 8).join('\n')); await x.close();
