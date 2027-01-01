/* An installed page on an iPhone is told that the screen is shorter than it is, by the status bar: 848 of 896 points.
 * Everything must still reach the real foot of the screen. Chromium cannot show the phone itself; the sums are what is tested. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { browser } from '../tools/browser.mjs';
const foot = p => p.evaluate(() => [...document.querySelectorAll('html, body, #app, .house, .reader, .reader .foot, dialog[open].sheet, dialog[open].sheet .sheet-body')].filter(e => e.getBoundingClientRect().height > 20).map(e => [e.className || e.tagName, Math.round(e.getBoundingClientRect().bottom)]));
async function run(shape, work) {
  const { told, tall = 896, alone = true } = shape, x = await browser({ viewport: { width: 414, height: told }, screen: { width: 414, height: tall }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  try { await x.page.addInitScript(a => { Object.defineProperty(navigator, 'standalone', { get: () => a }); }, alone); await x.page.goto(x.site.url); await x.page.waitForSelector('.house'); await work(x.page); assert.deepEqual(x.log.filter(l => !/404/.test(l)), []); } finally { await x.close(); }
}
const openBook = async p => { await p.evaluate(async () => { const L = await import(new URL('js/store/library.js', document.baseURI).href); const [id] = await L.importFiles([new File(['A Title\n\n' + 'Some quiet words that fill a page. '.repeat(600)], 'a.txt')]); location.hash = 'book-' + id; }); await p.waitForSelector('.stage[data-ready="1"]'); };

test('the installed app fills the real screen', async () => run({ told: 848 }, async p => {
  let f = await foot(p); assert.ok(f.length >= 4); for (const [n, b] of f) assert.equal(b, 896, n);
  await openBook(p); f = await foot(p); assert.ok(f.some(([n]) => /reader/.test(n))); for (const [n, b] of f) assert.equal(b, 896, n);
  const stage = await p.evaluate(() => document.querySelector('.stage').getBoundingClientRect().bottom); assert.ok(stage > 848, 'the text uses the strip too: ' + stage);
  await p.evaluate(async () => { const m = await import(new URL('js/ui/parts.js', document.baseURI).href); m.toast('A word'); }); await p.waitForSelector('.toast'); await p.waitForTimeout(400);
  const [t, bar] = await p.evaluate(() => [document.querySelector('.toasts').getBoundingClientRect().bottom, document.querySelector('.reader .foot, .reader footer').getBoundingClientRect().top]); assert.ok(t <= bar && t > bar - 30, `message at ${t}, controls from ${bar}`);
}));
test('a screen told correctly, or a page in the browser, is left alone', async () => {
  await run({ told: 896 }, async p => { for (const [n, b] of await foot(p)) assert.equal(b, 896, n); });
  await run({ told: 848, alone: false }, async p => { for (const [n, b] of await foot(p)) assert.equal(b, 848, n); });
});
test('when the phone corrects itself later, nothing hangs over the edge', async () => run({ told: 848 }, async p => {
  await p.setViewportSize({ width: 414, height: 896 }); await p.waitForTimeout(300); for (const [n, b] of await foot(p)) assert.equal(b, 896, n); assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--below')), '0px');
}));
