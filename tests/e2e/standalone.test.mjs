/* The copy for a server of one's own: installable, and complete without a connection. */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module'; import { serve } from '../tools/serve.mjs'; import { DEVICES } from '../tools/app.mjs';
const { chromium } = createRequire('/opt/node-tools/')('playwright'), ROOT = fileURLToPath(new URL('../..', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));

test('without a connection', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'octavo-alone-')), dir = path.join(tmp, 'site'); execFileSync('node', [ROOT + '/tools/standalone.mjs', dir, '--zip', path.join(tmp, 'octavo.zip')]);
  let site = await serve(0, null, dir); const b = await chromium.launch(), ctx = await b.newContext(DEVICES.phone), page = await ctx.newPage(), log = []; page.on('pageerror', e => log.push(String(e.stack || e))); page.on('console', m => { if (m.type() === 'error') log.push(m.text()); });
  try {
    await t.test('everything is kept after the first visit', async () => {
      await page.goto(site.url); await page.waitForSelector('.house'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('.house'); const all = [...fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').matchAll(/"([^"]+)"/g)].length;
      const end = Date.now() + 25000; let n = 0; while (Date.now() < end) { n = await page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n; }); if (n >= all) break; await wait(200); } assert.equal(n, all, 'files kept');
    });
    await t.test('it opens, imports a PDF and reads it while the server is gone', async () => {
      site.close(); await ctx.setOffline(true); await page.reload(); await page.waitForSelector('.house'); const id = await page.evaluate(async b64 => { const L = await import(new URL('js/store/library.js', document.baseURI).href), s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const [id] = await L.importFiles([new File([u], 'golestan.pdf')]); return id; }, fs.readFileSync(ROOT + '/tests/docs/golestan.pdf').toString('base64'));
      await page.evaluate(id => { location.hash = 'book-' + id; }, id); await page.waitForSelector('.stage[data-ready="1"]'); await page.evaluate(() => document.fonts.ready); assert.equal(await page.evaluate(() => [...document.fonts].some(f => /Amiri|Vazirmatn/.test(f.family) && f.status === 'loaded')), true, 'the Persian face is there too'); await page.keyboard.press('o'); await page.waitForFunction(() => { const c = document.querySelector('.org-scroll canvas'); return c && c.width > 100; }); await page.reload(); await page.waitForSelector('.stage[data-ready="1"]');
    });
    await t.test('a file that is on the lending shelf can be borrowed', async () => { await page.evaluate(() => { location.hash = 'home'; }); await wait(300); const ok = await page.evaluate(async () => (await fetch(new URL('library/woolf-jacob.html', document.baseURI))).text().then(t => t.length)); assert.ok(ok > 5000); });
    await t.test('the zip holds the same files', () => { const l = execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(len(z.namelist()))', path.join(tmp, 'octavo.zip')]).toString().trim(); let n = 0; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : n++; }; walk(dir); assert.equal(+l, n); });
    assert.deepEqual(log.filter(l => !/ERR_INTERNET_DISCONNECTED|ERR_CONNECTION/.test(l)), []);
  } finally { await b.close(); try { site.close(); } catch { /* already closed */ } fs.rmSync(tmp, { recursive: true, force: true }); }
});
