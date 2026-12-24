/* node shot.mjs <page under the project or an absolute file> <out.png> [width] [height] [scale]   A quick look at a page. */
import { browser } from './browser.mjs'; import { copyFileSync, unlinkSync } from 'node:fs'; import { isAbsolute } from 'node:path'; import { fileURLToPath } from 'node:url';
const [src, out, w = 1340, h = 900, k = 1] = process.argv.slice(2), root = fileURLToPath(new URL('../../', import.meta.url)); let path = src, temp = null;
if (isAbsolute(src)) { temp = root + 'tests/_look.html'; copyFileSync(src, temp); path = 'tests/_look.html'; }
const x = await browser({ viewport: { width: +w, height: +h }, deviceScaleFactor: +k });
try { await x.page.goto(x.site.url + path); await x.page.evaluate(() => document.fonts.ready); await x.page.waitForTimeout(400); await x.page.screenshot({ path: out, fullPage: process.env.FULL !== '0' }); if (x.log.length) console.log(x.log.slice(0, 8).join('\n')); } finally { await x.close(); if (temp) unlinkSync(temp); }
