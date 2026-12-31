/* The whole application in a headless browser with a library that stays between runs.
 *   import { app } from './tests/tools/app.mjs'; const a = await app({ device: 'phone', profile: '/tmp/x' });
 *   await a.add(['/path/book.epub']); await a.go('library'); await a.shot('/tmp/x.png'); await a.close(); */
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/opt/node-tools/')('playwright');
export const DEVICES = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, small: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }, sideways: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }, tablet: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1360, height: 860 } } };
export async function app({ device = 'phone', profile, port = 0, scale = 1, base, bars, ...more } = {}) {
  const site = base ? { url: base, close() {} } : await serve(port), opts = { ...DEVICES[device], deviceScaleFactor: scale, ...more }, log = []; let b = null, ctx;
  if (profile) ctx = await chromium.launchPersistentContext(profile, { headless: true, ...opts }); else { b = await chromium.launch(bars ? { ignoreDefaultArgs: ['--hide-scrollbars'] } : {}); ctx = await b.newContext(opts); }
  const page = ctx.pages()[0] || await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) || process.env.LOG) log.push(`${m.type()}: ${m.text()}`.slice(0, 600)); }); page.on('pageerror', e => log.push('uncaught: ' + String(e.stack || e).slice(0, 900)));
  const a = { page, ctx, site, log,
    async open(hash = '') { await page.goto(site.url + (hash ? '#' + hash : '')); await page.waitForFunction(() => document.querySelector('.house, .reader, .recovery, .fallen')); await page.evaluate(() => document.fonts.ready); },
    async go(hash) { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(260); await page.evaluate(() => document.fonts.ready); },
    async look(part) { await page.evaluate(async p => { const s = await import(new URL('js/ui/state.js', document.baseURI).href); for (const [k, v] of Object.entries(p)) { if (k === 'enter') s.enter(v, true); else s[k].set(v); } }, part); await page.waitForTimeout(120); },
    /** Brings files in through the real importer. Resolves to { name: id }. */
    async add(files, wait = 60000) { await page.evaluate(async () => { const i = await import(new URL('js/ui/importer.js', document.baseURI).href); const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') c.call(this); }; i.pickFiles(); HTMLInputElement.prototype.click = c; }); await page.setInputFiles('input.file-input', files); const names = files.map(f => typeof f === 'string' ? path.basename(f) : f.name);
      const end = Date.now() + wait; for (;;) { const ok = await page.evaluate(async n => { const l = await import(new URL('js/store/library.js', document.baseURI).href), d = [...l.docs.peek().values()]; return n.every(x => d.some(y => y.name === x && y.state !== 'importing')); }, names); if (ok) break; if (Date.now() > end) throw new Error('import takes too long'); await page.waitForTimeout(150); } return a.ids(); },
    ids: () => page.evaluate(async () => { const l = await import(new URL('js/store/library.js', document.baseURI).href); return Object.fromEntries([...l.docs.peek().values()].filter(d => !d.deletedAt).map(d => [d.name, d.id])); }),
    async read(name, at) { const id = (await a.ids())[name]; if (!id) throw new Error('not in the library: ' + name); await a.go('book-' + id); await page.waitForSelector('.stage[data-ready="1"]'); if (at) await page.evaluate(async ([i, p]) => { const s = await import(new URL('js/ui/state.js', document.baseURI).href); s.go('home'); await new Promise(r => setTimeout(r, 50)); s.openBook(i, p); }, [id, at]); await page.waitForTimeout(400); return id; },
    async shot(file, o = {}) { await page.screenshot({ path: file, ...o }); return file; }, async close() { await ctx.close(); if (b) await b.close(); site.close(); } };
  return a;
}
